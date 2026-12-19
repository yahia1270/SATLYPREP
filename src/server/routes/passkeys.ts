import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { db } from '../../db/index.ts';
import { adminPasskeys, users } from '../../db/schema.ts';
import { AuthRequest, requireAdmin, requireAuth } from '../../middleware/auth.ts';
import { clearRateLimit, createRateLimiter, getClientIp, getRateLimitClientIp } from '../middleware/rateLimit.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import {
  currentFirebaseAuthTime,
  generateCsrfToken,
  rotateDbSession,
  setCsrfCookie,
  setSessionCookie,
} from '../helpers/sessions.ts';
import {
  MAX_PASSKEYS_PER_ADMIN,
  WEBAUTHN_CHALLENGE_TTL_MS,
  consumeWebAuthnChallenge,
  countAdminPasskeys,
  defaultPasskeyName,
  fromBase64Url,
  resolveWebAuthnRp,
  sanitizePasskeyName,
  saveWebAuthnChallenge,
  toBase64Url,
  webauthnUserHandle,
} from '../helpers/passkeys.ts';

// Administrator passkeys (WebAuthn), mounted at /api/auth/passkeys.
// - Managing passkeys needs a fully unlocked admin session (2FA verified + access code).
// - A passkey can then stand in for the 6-digit authenticator code at the 2FA step of sign-in.
const router = Router();

const passkeyVerifyLimiter = createRateLimiter({
  bucket: 'auth-passkey-verify',
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => `${getRateLimitClientIp(req)}:${(req as AuthRequest).dbUser?.id ?? 'anon'}`,
  message: 'Too many passkey attempts. Please wait 15 minutes and try again.',
});

const passkeyAccountLimiter = createRateLimiter({
  bucket: 'auth-passkey-verify-account',
  maxAttempts: 20,
  windowMs: 60 * 60 * 1000,
  keyFn: (req) => `user:${(req as AuthRequest).dbUser?.id ?? 'anon'}`,
  message: 'Too many passkey attempts on this account. Please wait an hour and try again.',
});

const passkeyManageLimiter = createRateLimiter({
  bucket: 'auth-passkey-manage',
  maxAttempts: 20,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => `user:${(req as AuthRequest).dbUser?.id ?? 'anon'}`,
  message: 'Too many passkey changes. Please wait 15 minutes and try again.',
});

const RP_UNAVAILABLE = {
  error: 'Passkeys are not available on this address. Ask the site operator to set WEBAUTHN_RP_ID.',
  code: 'PASSKEY_RP_UNAVAILABLE',
};

function publicPasskey(row: typeof adminPasskeys.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

// ---------------------------------------------------------------------------
// Management (fully unlocked admin session)
// ---------------------------------------------------------------------------

router.get('/', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(adminPasskeys)
      .where(eq(adminPasskeys.userId, req.dbUser!.id))
      .orderBy(adminPasskeys.createdAt);
    res.json({ passkeys: rows.map(publicPasskey) });
  } catch (error) {
    console.error('Error in GET /api/auth/passkeys:', error);
    res.status(500).json({ error: 'Failed to load passkeys.' });
  }
});

router.post(
  '/register/options',
  requireAuth,
  requireAdmin,
  passkeyManageLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const rp = resolveWebAuthnRp(req);
      if (!rp) return res.status(400).json(RP_UNAVAILABLE);

      const existing = await db
        .select({ credentialId: adminPasskeys.credentialId, transportsJson: adminPasskeys.transportsJson })
        .from(adminPasskeys)
        .where(eq(adminPasskeys.userId, user.id));
      if (existing.length >= MAX_PASSKEYS_PER_ADMIN) {
        return res.status(400).json({
          error: `You can register up to ${MAX_PASSKEYS_PER_ADMIN} passkeys. Remove one first.`,
          code: 'PASSKEY_LIMIT',
        });
      }

      const options = await generateRegistrationOptions({
        rpName: 'SatlyPrep',
        rpID: rp.rpID,
        userID: webauthnUserHandle(user.id),
        userName: user.email,
        userDisplayName: user.displayName || user.email,
        timeout: WEBAUTHN_CHALLENGE_TTL_MS,
        attestationType: 'none',
        excludeCredentials: existing.map((c) => ({
          id: c.credentialId,
          transports: Array.isArray(c.transportsJson) ? c.transportsJson : undefined,
        })),
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
      });

      await saveWebAuthnChallenge({
        sessionId: req.dbSession!.id,
        userId: user.id,
        purpose: 'register',
        challenge: options.challenge,
      });

      res.json({ options });
    } catch (error) {
      console.error('Error in POST /api/auth/passkeys/register/options:', error);
      res.status(500).json({ error: 'Failed to start passkey setup.' });
    }
  }
);

const registerVerifySchema = z.object({
  response: z.object({ id: z.string().min(1).max(1024) }).passthrough(),
  name: z.string().max(200).optional(),
});

router.post(
  '/register/verify',
  requireAuth,
  requireAdmin,
  passkeyManageLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const parsed = registerVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid passkey response.' });
      }
      const rp = resolveWebAuthnRp(req);
      if (!rp) return res.status(400).json(RP_UNAVAILABLE);

      const expectedChallenge = await consumeWebAuthnChallenge({
        sessionId: req.dbSession!.id,
        userId: user.id,
        purpose: 'register',
      });
      if (!expectedChallenge) {
        return res.status(400).json({
          error: 'Passkey setup expired. Please try again.',
          code: 'PASSKEY_CHALLENGE_EXPIRED',
        });
      }

      let verification;
      try {
        verification = await verifyRegistrationResponse({
          response: parsed.data.response as unknown as RegistrationResponseJSON,
          expectedChallenge,
          expectedOrigin: rp.origins,
          expectedRPID: rp.rpID,
          requireUserVerification: true,
        });
      } catch {
        return res.status(400).json({ error: 'The passkey could not be verified. Please try again.' });
      }
      if (!verification.verified) {
        return res.status(400).json({ error: 'The passkey could not be verified. Please try again.' });
      }

      if ((await countAdminPasskeys(user.id)) >= MAX_PASSKEYS_PER_ADMIN) {
        return res.status(400).json({
          error: `You can register up to ${MAX_PASSKEYS_PER_ADMIN} passkeys. Remove one first.`,
          code: 'PASSKEY_LIMIT',
        });
      }

      const info = verification.registrationInfo;
      const name = sanitizePasskeyName(
        parsed.data.name,
        defaultPasskeyName(String(req.headers['user-agent'] || ''))
      );
      const inserted = await db
        .insert(adminPasskeys)
        .values({
          userId: user.id,
          credentialId: info.credential.id,
          publicKey: toBase64Url(info.credential.publicKey),
          counter: info.credential.counter,
          transportsJson: info.credential.transports ?? [],
          deviceType: info.credentialDeviceType,
          backedUp: info.credentialBackedUp,
          name,
        })
        .onConflictDoNothing({ target: adminPasskeys.credentialId })
        .returning();
      if (!inserted[0]) {
        return res.status(409).json({ error: 'This passkey is already registered.', code: 'PASSKEY_EXISTS' });
      }

      void logSecurityEvent({
        eventType: 'ADMIN_PASSKEY_ADDED',
        severity: 'alert',
        req,
        endpoint: 'POST /api/auth/passkeys/register/verify',
        details: { passkeyId: inserted[0].id, deviceType: info.credentialDeviceType },
      });

      res.json({ passkey: publicPasskey(inserted[0]) });
    } catch (error) {
      console.error('Error in POST /api/auth/passkeys/register/verify:', error);
      res.status(500).json({ error: 'Failed to save passkey.' });
    }
  }
);

router.delete('/:id', requireAuth, requireAdmin, passkeyManageLimiter, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid passkey id.' });
    }
    const deleted = await db
      .delete(adminPasskeys)
      .where(and(eq(adminPasskeys.id, id), eq(adminPasskeys.userId, req.dbUser!.id)))
      .returning({ id: adminPasskeys.id });
    if (!deleted[0]) return res.status(404).json({ error: 'Passkey not found.' });

    void logSecurityEvent({
      eventType: 'ADMIN_PASSKEY_REMOVED',
      severity: 'alert',
      req,
      endpoint: 'DELETE /api/auth/passkeys/:id',
      details: { passkeyId: id },
    });
    res.json({ removed: true });
  } catch (error) {
    console.error('Error in DELETE /api/auth/passkeys/:id:', error);
    res.status(500).json({ error: 'Failed to remove passkey.' });
  }
});

// ---------------------------------------------------------------------------
// 2FA step of sign-in: a passkey instead of the 6-digit authenticator code
// ---------------------------------------------------------------------------

function twoFactorPrecheck(req: AuthRequest): { status: number; body: Record<string, string> } | null {
  const user = req.dbUser!;
  if (user.role !== 'admin' || !user.twoFactorEnabled || !user.twoFactorSecretEnc) {
    return { status: 400, body: { error: 'Two-factor authentication is not enabled on this account.' } };
  }
  if (!req.dbSession) {
    return {
      status: 401,
      body: { error: 'Active sign-in session not found. Please sign in again.', code: 'SESSION_REQUIRED' },
    };
  }
  return null;
}

router.post(
  '/authenticate/options',
  requireAuth,
  passkeyVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      const blocked = twoFactorPrecheck(req);
      if (blocked) return res.status(blocked.status).json(blocked.body);
      const user = req.dbUser!;
      const rp = resolveWebAuthnRp(req);
      if (!rp) return res.status(400).json(RP_UNAVAILABLE);

      const creds = await db
        .select({ credentialId: adminPasskeys.credentialId, transportsJson: adminPasskeys.transportsJson })
        .from(adminPasskeys)
        .where(eq(adminPasskeys.userId, user.id));
      if (creds.length === 0) {
        return res.status(400).json({
          error: 'No passkey is registered on this account. Use your authenticator code.',
          code: 'NO_PASSKEYS',
        });
      }

      const options = await generateAuthenticationOptions({
        rpID: rp.rpID,
        timeout: WEBAUTHN_CHALLENGE_TTL_MS,
        userVerification: 'required',
        allowCredentials: creds.map((c) => ({
          id: c.credentialId,
          transports: Array.isArray(c.transportsJson) ? c.transportsJson : undefined,
        })),
      });

      await saveWebAuthnChallenge({
        sessionId: req.dbSession!.id,
        userId: user.id,
        purpose: 'authenticate',
        challenge: options.challenge,
      });

      res.json({ options });
    } catch (error) {
      console.error('Error in POST /api/auth/passkeys/authenticate/options:', error);
      res.status(500).json({ error: 'Failed to start passkey verification.' });
    }
  }
);

const authenticateVerifySchema = z.object({
  response: z.object({ id: z.string().min(1).max(1024) }).passthrough(),
});

router.post(
  '/authenticate/verify',
  requireAuth,
  passkeyVerifyLimiter,
  passkeyAccountLimiter,
  async (req: AuthRequest, res) => {
    try {
      const blocked = twoFactorPrecheck(req);
      if (blocked) return res.status(blocked.status).json(blocked.body);
      const user = req.dbUser!;
      const session = req.dbSession!;

      const parsed = authenticateVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid passkey response.' });
      }
      const rp = resolveWebAuthnRp(req);
      if (!rp) return res.status(400).json(RP_UNAVAILABLE);

      const expectedChallenge = await consumeWebAuthnChallenge({
        sessionId: session.id,
        userId: user.id,
        purpose: 'authenticate',
      });
      if (!expectedChallenge) {
        return res.status(400).json({
          error: 'Passkey verification expired. Please try again.',
          code: 'PASSKEY_CHALLENGE_EXPIRED',
        });
      }

      const response = parsed.data.response as unknown as AuthenticationResponseJSON;
      const [passkey] = await db
        .select()
        .from(adminPasskeys)
        .where(and(eq(adminPasskeys.credentialId, response.id), eq(adminPasskeys.userId, user.id)))
        .limit(1);

      const fail = () => {
        void logSecurityEvent({
          eventType: 'ADMIN_PASSKEY_VERIFY_FAILED',
          severity: 'warning',
          req,
          endpoint: 'POST /api/auth/passkeys/authenticate/verify',
        });
        return res.status(400).json({ error: 'Passkey verification failed.' });
      };
      if (!passkey) return fail();

      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge,
          expectedOrigin: rp.origins,
          expectedRPID: rp.rpID,
          requireUserVerification: true,
          credential: {
            id: passkey.credentialId,
            publicKey: fromBase64Url(passkey.publicKey),
            counter: passkey.counter,
            transports: passkey.transportsJson,
          },
        });
      } catch {
        return fail();
      }
      if (!verification.verified) return fail();

      // Re-read the user so a 2FA reset that raced this request cannot be bypassed.
      const [fresh] = await db
        .select({ twoFactorEnabled: users.twoFactorEnabled, role: users.role })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);
      if (!fresh || fresh.role !== 'admin' || !fresh.twoFactorEnabled) return fail();

      await db
        .update(adminPasskeys)
        .set({
          counter: verification.authenticationInfo.newCounter,
          backedUp: verification.authenticationInfo.credentialBackedUp,
          lastUsedAt: new Date(),
        })
        .where(eq(adminPasskeys.id, passkey.id));

      await Promise.all([
        clearRateLimit('auth-passkey-verify', `${getRateLimitClientIp(req)}:${user.id}`),
        clearRateLimit('auth-passkey-verify-account', `user:${user.id}`),
      ]);

      // Same elevation as POST /api/auth/2fa/verify: rotate THIS sign-in's session.
      const rotated = await rotateDbSession({
        oldSessionId: session.id,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: true,
        emailLoginVerified: session.emailLoginVerified,
        adminGateVerified: false,
        firebaseAuthTime: currentFirebaseAuthTime(req),
      });
      setSessionCookie(res, req, rotated.rawToken);
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);

      void logSecurityEvent({
        eventType: 'ADMIN_2FA_PASSKEY_VERIFIED',
        severity: 'info',
        req,
        endpoint: 'POST /api/auth/passkeys/authenticate/verify',
        details: { passkeyId: passkey.id },
      });

      res.json({ verified: true, csrfToken });
    } catch (error) {
      console.error('Error in POST /api/auth/passkeys/authenticate/verify:', error);
      res.status(500).json({ error: 'Failed to verify passkey.' });
    }
  }
);

export default router;
