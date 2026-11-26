import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { and, eq, isNull, ne } from 'drizzle-orm';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  adminGateSettings,
  userSessions,
  users,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { BannedAccountError, getOrCreateUser, getUserWithSubscription } from '../../db/users.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { validateStrongPassword } from '../../lib/passwordPolicy.ts';
import {
  AuthRequest,
  requireAdmin,
  requireAuth,
  requireAuthAllowUnverified,
} from '../../middleware/auth.ts';
import {
  clearRateLimit,
  consumeRateLimit,
  createRateLimiter,
  getClientIp,
} from '../middleware/rateLimit.ts';
import { logAuditedAlert, logSecurityEvent } from '../helpers/securityAudit.ts';
import {
  ADMIN_GATE_LOCKOUT_MS,
  ADMIN_GATE_MAX_FAILURES,
  getAdminGateLockout,
  requireAdmin2faForSensitive,
} from '../helpers/adminSecurity.ts';
import {
  SATLY_CSRF_COOKIE,
  SATLY_SESSION_COOKIE,
  clearCsrfCookie,
  clearSessionCookie,
  createDbSession,
  findActiveDbSessionByRawToken,
  generateCsrfToken,
  isAdminGateFresh,
  isAdminSessionBindingValid,
  listActiveUserSessions,
  parseCookies,
  revokeAllUserSessions,
  revokeSingleSession,
  rotateDbSession,
  setCsrfCookie,
  setSessionCookie,
} from '../helpers/sessions.ts';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  verifyAndConsumeBackupCode,
  verifyTotpCode,
} from '../helpers/totp.ts';

const router = Router();

export function sanitizeAccountUser<T extends Record<string, unknown>>(
  user: T
): Omit<
  T,
  'twoFactorSecretEnc' | 'twoFactorPendingSecretEnc' | 'twoFactorBackupHashesJson'
> {
  const {
    twoFactorSecretEnc: _sec,
    twoFactorPendingSecretEnc: _pend,
    twoFactorBackupHashesJson: _bkp,
    ...safe
  } = user;
  return safe;
}

const sessionMintLimiter = createRateLimiter({
  bucket: 'auth-session',
  maxAttempts: 25,
  windowMs: 15 * 60 * 1000,
  message: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
  onLimitReached: (req, status) => {
    logAuditedAlert(`auth-rl:session:${getClientIp(req)}`, 60_000, {
      eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      endpoint: '/api/auth/session',
      details: { bucket: 'auth-session', limit: status.limit, retryAfterSeconds: status.retryAfterSeconds },
    });
  },
});

const logoutAllLimiter = createRateLimiter({
  bucket: 'auth-logout-all',
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return `${getClientIp(req)}:${authReq.dbUser?.id ?? 'anon'}`;
  },
  message: 'Too many logout-all requests. Please wait a moment before retrying.',
});

const twoFactorVerifyLimiter = createRateLimiter({
  bucket: 'auth-2fa-verify',
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return `${getClientIp(req)}:${authReq.dbUser?.id ?? 'anon'}`;
  },
  message: 'Too many two-factor verification attempts. Please wait 15 minutes and try again.',
});

const adminGateVerifyLimiter = createRateLimiter({
  bucket: 'auth-admin-gate-verify',
  // Request-volume guard (per user, any IP). Wrong-code lockout is enforced separately via
  // getAdminGateLockout() so successful unlocks don't consume it.
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return authReq.dbUser?.id ? `user:${authReq.dbUser.id}` : `ip:${getClientIp(req)}`;
  },
  message: 'Too many administrator access code attempts. Please wait 15 minutes and try again.',
});

// 0. Issue or return double-submit CSRF token cookie
router.get('/csrf', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  let csrfToken = String(cookies[SATLY_CSRF_COOKIE] || '').trim();
  if (!csrfToken) {
    csrfToken = generateCsrfToken();
    setCsrfCookie(res, req, csrfToken);
  }
  res.json({ csrfToken });
});

// 1. Password strength policy pre-validation (OWASP checks)
router.post('/password-policy', (req, res) => {
  const schema = z.object({
    password: z.string().max(256),
    email: z.string().max(200).optional(),
    displayName: z.string().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid password validation payload.' });
  }
  const result = validateStrongPassword(parsed.data.password, {
    email: parsed.data.email,
    displayName: parsed.data.displayName,
  });
  res.json(result);
});

// 2. Rate-limited login guard (tracks repeated failed sign-in attempts per IP + email)
router.post('/login-attempt', (req, res) => {
  const schema = z.object({
    email: z.string().trim().email().max(200),
    action: z.enum(['check', 'failure', 'success']).default('check'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const ip = getClientIp(req);
  const normEmail = parsed.data.email.toLowerCase();
  const attemptKey = `${ip}:${normEmail}`;

  // Enforce overall login endpoint throughput per IP
  const ipBudget = consumeRateLimit({
    bucket: 'login-ip',
    key: ip,
    maxAttempts: 30,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipBudget.allowed) {
    logAuditedAlert(`auth-rl:login-ip:${ip}`, 60_000, {
      eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      userEmail: normEmail,
      endpoint: '/api/auth/login-attempt',
      details: { bucket: 'login-ip', limit: ipBudget.limit, retryAfterSeconds: ipBudget.retryAfterSeconds },
    });
    res.setHeader('Retry-After', String(ipBudget.retryAfterSeconds));
    res.setHeader('RateLimit-Limit', String(ipBudget.limit));
    res.setHeader('RateLimit-Remaining', '0');
    return res.status(429).json({
      error: `Too many login attempts from this network. Try again in ${ipBudget.retryAfterSeconds}s.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: ipBudget.retryAfterSeconds,
    });
  }

  if (parsed.data.action === 'success') {
    clearRateLimit('login-fail', attemptKey);
    clearRateLimit('login-check', attemptKey);
    return res.json({ allowed: true });
  }

  if (parsed.data.action === 'failure') {
    const failBudget = consumeRateLimit({
      bucket: 'login-fail',
      key: attemptKey,
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
    });
    res.setHeader('RateLimit-Limit', String(failBudget.limit));
    res.setHeader('RateLimit-Remaining', String(failBudget.remaining));
    if (!failBudget.allowed) {
      logAuditedAlert(`auth-rl:login-fail:${attemptKey}`, 60_000, {
        eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
        severity: 'alert',
        req,
        userEmail: normEmail,
        endpoint: '/api/auth/login-attempt',
        details: { bucket: 'login-fail', limit: failBudget.limit, retryAfterSeconds: failBudget.retryAfterSeconds },
      });
      res.setHeader('Retry-After', String(failBudget.retryAfterSeconds));
      return res.status(429).json({
        error: `Too many failed sign-in attempts. Account login is temporarily rate-limited for ${Math.ceil(
          failBudget.retryAfterSeconds / 60
        )} minute(s).`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: failBudget.retryAfterSeconds,
      });
    }
    return res.json({
      allowed: true,
      remainingAttempts: failBudget.remaining,
    });
  }

  // action === 'check' — check both prior failure lockout (without incrementing) and check frequency
  const failPeek = consumeRateLimit({
    bucket: 'login-fail',
    key: attemptKey,
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    increment: false,
  });
  if (!failPeek.allowed) {
    res.setHeader('Retry-After', String(failPeek.retryAfterSeconds));
    res.setHeader('RateLimit-Limit', String(failPeek.limit));
    res.setHeader('RateLimit-Remaining', '0');
    return res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${Math.ceil(
        failPeek.retryAfterSeconds / 60
      )} minute(s) before trying again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: failPeek.retryAfterSeconds,
    });
  }

  const checkBudget = consumeRateLimit({
    bucket: 'login-check',
    key: attemptKey,
    maxAttempts: 15,
    windowMs: 15 * 60 * 1000,
  });
  res.setHeader('RateLimit-Limit', String(checkBudget.limit));
  res.setHeader('RateLimit-Remaining', String(checkBudget.remaining));
  if (!checkBudget.allowed) {
    res.setHeader('Retry-After', String(checkBudget.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many sign-in attempts. Please wait ${Math.ceil(
        checkBudget.retryAfterSeconds / 60
      )} minute(s) and try again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: checkBudget.retryAfterSeconds,
    });
  }

  res.json({ allowed: true });
});

// 3. Strictly rate-limited password-reset guard (max 3 per 15 min per IP + email)
router.post('/password-reset', (req, res) => {
  const schema = z.object({
    email: z.string().trim().email().max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const ip = getClientIp(req);
  const normEmail = parsed.data.email.toLowerCase();

  const perTarget = consumeRateLimit({
    bucket: 'password-reset',
    key: `${ip}:${normEmail}`,
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
  });
  const perIp = consumeRateLimit({
    bucket: 'password-reset-ip',
    key: ip,
    maxAttempts: 6,
    windowMs: 15 * 60 * 1000,
  });

  const blocked = !perTarget.allowed ? perTarget : !perIp.allowed ? perIp : null;
  res.setHeader('RateLimit-Limit', '3');
  res.setHeader('RateLimit-Remaining', String(perTarget.remaining));

  if (blocked) {
    logAuditedAlert(`auth-rl:pw-reset:${ip}:${normEmail}`, 60_000, {
      eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      userEmail: normEmail,
      endpoint: '/api/auth/password-reset',
      details: { bucket: 'password-reset', limit: blocked.limit, retryAfterSeconds: blocked.retryAfterSeconds },
    });
    res.setHeader('Retry-After', String(blocked.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many password reset requests. Please wait ${Math.ceil(
        blocked.retryAfterSeconds / 60
      )} minute(s) before requesting another reset link.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: blocked.retryAfterSeconds,
    });
  }

  res.json({
    allowed: true,
    remaining: perTarget.remaining,
    message: 'Password reset request permitted.',
  });
});

// 4. Rate-limited email verification resend guard
router.post('/verification-resend', (req, res) => {
  const ip = getClientIp(req);
  const emailHint =
    typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase().slice(0, 200)
      : 'unknown';
  const result = consumeRateLimit({
    bucket: 'verification-resend',
    key: `${ip}:${emailHint}`,
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
  });
  res.setHeader('RateLimit-Limit', String(result.limit));
  res.setHeader('RateLimit-Remaining', String(result.remaining));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    return res.status(429).json({
      error: `Please wait ${result.retryAfterSeconds}s before requesting another verification email.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
  res.json({ allowed: true, remaining: result.remaining });
});

// 5. Mint HttpOnly / Secure / SameSite server session cookie from verified Firebase ID token
const SESSION_MINT_DEDUPE_MS = 30_000;
const recentSessionMints = new Map<
  string,
  { at: number; promise: ReturnType<typeof createDbSession> }
>();
function pruneRecentSessionMints() {
  const now = Date.now();
  for (const [k, v] of recentSessionMints) {
    if (now - v.at > SESSION_MINT_DEDUPE_MS) recentSessionMints.delete(k);
  }
}

router.post('/session', sessionMintLimiter, async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization Bearer token is required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@users.satly.app`,
      emailVerified: decoded.email_verified === true,
      displayName: decoded.name || null,
      photoUrl: decoded.picture || null,
    });

    const dbUser = await getUserWithSubscription(decoded.uid);
    if (!dbUser) {
      return res.status(401).json({ error: 'Unable to initialize user account.' });
    }
    if (dbUser.isBanned) {
      const err = new BannedAccountError(dbUser.banReason);
      return res.status(403).json({
        error: err.message,
        code: 'ACCOUNT_BANNED',
        reason: err.reason,
      });
    }

    if (dbUser.sessionInvalidatedBefore) {
      const invalidatedMs = new Date(dbUser.sessionInvalidatedBefore).getTime();
      const authTimeMs = (decoded.auth_time || 0) * 1000;
      if (authTimeMs > 0 && authTimeMs < invalidatedMs - 1000) {
        clearSessionCookie(res, req);
        return res.status(401).json({
          error: 'Your session was signed out from all devices. Please sign in again.',
          code: 'SESSION_REVOKED',
        });
      }
    }

    // Check if an existing active HttpOnly session cookie already exists for this user
    const cookies = parseCookies(req.headers.cookie);
    const cookieSessionToken = String(cookies[SATLY_SESSION_COOKIE] || '').trim();
    let session: Awaited<ReturnType<typeof findActiveDbSessionByRawToken>> = null;
    if (cookieSessionToken) {
      const candidateSession = await findActiveDbSessionByRawToken(cookieSessionToken);
      if (
        candidateSession &&
        candidateSession.userId === dbUser.id &&
        !(
          dbUser.sessionInvalidatedBefore &&
          new Date(candidateSession.createdAt).getTime() <
            new Date(dbUser.sessionInvalidatedBefore).getTime()
        ) &&
        (dbUser.role !== 'admin' || isAdminSessionBindingValid(candidateSession, req))
      ) {
        session = candidateSession;
      }
    }

    const forceNew = Boolean(req.body?.forceNew);
    const authTimeMs = (decoded.auth_time || 0) * 1000;
    const isFreshSignInEvent =
      session && authTimeMs > 0 && authTimeMs > new Date(session.createdAt).getTime() + 1000;
    const shouldRotateExisting = Boolean(session && (forceNew || isFreshSignInEvent));

    let csrfToken = String(cookies[SATLY_CSRF_COOKIE] || '').trim();
    const userAgent = String(req.headers['user-agent'] || '');

    if (shouldRotateExisting && session) {
      const rotated = await rotateDbSession({
        oldSessionId: session.id,
        userId: dbUser.id,
        userAgent,
        ipAddress: getClientIp(req),
        twoFactorVerified: !dbUser.twoFactorEnabled,
        adminGateVerified: false,
      });
      session = rotated.session;
      setSessionCookie(res, req, rotated.rawToken);
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
      recentSessionMints.delete(`${dbUser.id}|${decoded.iat}|${userAgent}`);
    } else if (!session) {
      // One sign-in = one session. If the same Firebase ID token (same iat) on the same device
      // already minted a session moments ago (e.g. onAuthStateChanged + explicit sign-in call
      // racing), reuse that mint instead of creating a duplicate.
      const dedupeKey = `${dbUser.id}|${decoded.iat}|${userAgent}`;
      pruneRecentSessionMints();
      let mint = recentSessionMints.get(dedupeKey);
      if (!mint) {
        mint = {
          at: Date.now(),
          promise: createDbSession({
            userId: dbUser.id,
            userAgent,
            ipAddress: getClientIp(req),
            twoFactorVerified: !dbUser.twoFactorEnabled,
            adminGateVerified: false,
          }),
        };
        recentSessionMints.set(dedupeKey, mint);
        mint.promise.catch(() => recentSessionMints.delete(dedupeKey));
      }
      const created = await mint.promise;
      const [fresh] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, created.session.id))
        .limit(1);
      session = fresh && !fresh.revokedAt ? fresh : created.session;
      setSessionCookie(res, req, created.rawToken);
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
    } else if (!csrfToken) {
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
    }

    const twoFactorVerified = dbUser.twoFactorEnabled ? session.twoFactorVerified : true;
    const requiresTwoFactor =
      dbUser.role === 'admin' && dbUser.twoFactorEnabled && !twoFactorVerified;
    const adminGateVerified =
      dbUser.role === 'admin' ? isAdminGateFresh(session) : true;
    const requiresAdminGate = dbUser.role === 'admin' && !adminGateVerified;

    res.json({
      user: sanitizeAccountUser(dbUser),
      sessionId: session.id,
      csrfToken,
      emailVerified: dbUser.emailVerified,
      security: {
        emailVerified: dbUser.emailVerified,
        twoFactorEnabled: dbUser.twoFactorEnabled,
        twoFactorVerified,
        requiresTwoFactor,
        adminGateVerified,
        requiresAdminGate,
      },
    });
  } catch (error) {
    if (error instanceof BannedAccountError) {
      return res.status(403).json({
        error: error.message,
        code: 'ACCOUNT_BANNED',
        reason: error.reason,
      });
    }
    console.error('Error in POST /api/auth/session:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
});

// 6. Log out current session & clear HttpOnly cookie
router.post('/logout', async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const cookieSessionToken = String(cookies[SATLY_SESSION_COOKIE] || '').trim();
    if (cookieSessionToken) {
      const session = await findActiveDbSessionByRawToken(cookieSessionToken);
      if (session) {
        await revokeSingleSession(session.id, session.userId);
      }
    }
    clearSessionCookie(res, req);
    clearCsrfCookie(res, req);
    res.json({ loggedOut: true });
  } catch (error) {
    console.error('Error in POST /api/auth/logout:', error);
    clearSessionCookie(res, req);
    clearCsrfCookie(res, req);
    res.json({ loggedOut: true });
  }
});

// 7. Log out from ALL devices (revokes all DB sessions + invalidates prior Firebase auth_time tokens)
router.post(
  '/logout-all',
  requireAuthAllowUnverified,
  logoutAllLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await revokeAllUserSessions(user.id);
      clearSessionCookie(res, req);
      clearCsrfCookie(res, req);

      // Best-effort Firebase refresh-token revocation (non-blocking if Starter-tier IAM restricts it)
      adminAuth.revokeRefreshTokens(user.uid).catch(() => {});

      res.json({
        loggedOutAll: true,
        message: 'All active sessions on every device have been signed out.',
      });
    } catch (error) {
      console.error('Error in POST /api/auth/logout-all:', error);
      res.status(500).json({ error: 'Failed to revoke sessions across devices.' });
    }
  }
);

// 8. List active device sessions for current user
router.get('/sessions', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const currentSessionId = req.dbSession?.id ?? null;
    const rows = await listActiveUserSessions(user.id);
    res.json({
      sessions: rows.map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        ipAddress: s.ipAddress || 'Hidden',
        twoFactorVerified: s.twoFactorVerified,
        createdAt: s.createdAt.toISOString(),
        lastSeenAt: s.lastSeenAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: currentSessionId !== null && s.id === currentSessionId,
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/auth/sessions:', error);
    res.status(500).json({ error: 'Failed to load active sessions.' });
  }
});

// 9. Revoke a single active session
router.delete('/sessions/:id', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }
    const user = req.dbUser!;
    const ok = await revokeSingleSession(sessionId, user.id);
    if (!ok) {
      return res.status(404).json({ error: 'Active session not found.' });
    }
    const isCurrent = req.dbSession?.id === sessionId;
    if (isCurrent) {
      clearSessionCookie(res, req);
      clearCsrfCookie(res, req);
    }
    res.json({ revoked: true, isCurrent });
  } catch (error) {
    console.error('Error in DELETE /api/auth/sessions/:id:', error);
    res.status(500).json({ error: 'Failed to revoke session.' });
  }
});

// 10. Administrator Two-Factor Authentication (TOTP + bcrypt-hashed backup codes)
router.post('/2fa/setup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (user.role !== 'admin') {
      return res.status(403).json({
        error: 'Two-factor authentication setup is reserved for administrator accounts.',
      });
    }
    if (!req.dbSession || !req.twoFactorVerified) {
      return res.status(403).json({
        error: 'A verified administrator session is required before managing two-factor setup.',
        code: 'TWO_FACTOR_REQUIRED',
      });
    }
    if (user.twoFactorEnabled) {
      return res.status(409).json({
        error: 'Two-factor authentication is already enabled on this account. Disable existing 2FA before setting up a new authenticator.',
        code: 'TWO_FACTOR_ALREADY_ENABLED',
      });
    }

    const secret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri({
      email: user.email,
      secret,
      issuer: 'SatlyPrep',
    });
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
      margin: 1,
      width: 220,
      errorCorrectionLevel: 'M',
    });

    await db
      .update(users)
      .set({
        twoFactorPendingSecretEnc: encryptTotpSecret(secret),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    res.json({
      qrDataUrl,
      manualSecret: secret,
      issuer: 'SatlyPrep',
      accountEmail: user.email,
    });
  } catch (error) {
    console.error('Error in POST /api/auth/2fa/setup:', error);
    res.status(500).json({ error: 'Failed to initialize two-factor setup.' });
  }
});

router.post(
  '/2fa/enable',
  requireAuth,
  twoFactorVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      if (!req.dbSession || !req.twoFactorVerified) {
        return res.status(403).json({
          error: 'A verified administrator session is required to enable two-factor authentication.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }
      if (user.twoFactorEnabled) {
        return res.status(409).json({
          error: 'Two-factor authentication is already enabled on this account.',
          code: 'TWO_FACTOR_ALREADY_ENABLED',
        });
      }
      const schema = z.object({ code: z.string().trim().min(6).max(20) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' });
      }

      if (!user.twoFactorPendingSecretEnc) {
        return res.status(400).json({
          error: 'No pending two-factor setup found. Click Set Up 2FA to generate a new QR code.',
        });
      }

      const secret = decryptTotpSecret(user.twoFactorPendingSecretEnc);
      if (!secret) {
        return res.status(400).json({
          error: 'Pending two-factor setup expired. Please start setup again.',
        });
      }

      if (!verifyTotpCode(secret, parsed.data.code)) {
        return res.status(400).json({ error: 'Invalid 6-digit verification code. Try again.' });
      }

      const { plaintextCodes, hashedCodes } = await generateBackupCodes(8);
      const now = new Date();

      await db
        .update(users)
        .set({
          twoFactorEnabled: true,
          twoFactorSecretEnc: encryptTotpSecret(secret),
          twoFactorPendingSecretEnc: null,
          twoFactorBackupHashesJson: hashedCodes,
          twoFactorEnabledAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, user.id));

      await db
        .update(userSessions)
        .set({ twoFactorVerified: true, lastSeenAt: now })
        .where(and(eq(userSessions.id, req.dbSession.id), eq(userSessions.userId, user.id)));

      // Any other pre-existing sessions must complete TOTP verification now that 2FA is active
      await db
        .update(userSessions)
        .set({ twoFactorVerified: false })
        .where(and(eq(userSessions.userId, user.id), ne(userSessions.id, req.dbSession.id)));

      res.json({
        enabled: true,
        backupCodes: plaintextCodes,
      });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/enable:', error);
      res.status(500).json({ error: 'Failed to enable two-factor authentication.' });
    }
  }
);

router.post(
  '/2fa/verify',
  requireAuth,
  twoFactorVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin' || !user.twoFactorEnabled || !user.twoFactorSecretEnc) {
        return res.status(400).json({ error: 'Two-factor authentication is not enabled on this account.' });
      }

      const schema = z.object({ code: z.string().trim().min(6).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter your 6-digit authenticator code or backup code.' });
      }

      const secret = decryptTotpSecret(user.twoFactorSecretEnc);
      if (!secret) {
        await db
          .update(users)
          .set({
            twoFactorEnabled: false,
            twoFactorSecretEnc: null,
            twoFactorBackupHashesJson: [],
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
        return res.status(400).json({
          error: 'Two-factor authentication was automatically reset due to a server key update. Please sign in again and re-enable 2FA in Account Settings.',
          code: '2FA_KEY_RESET',
        });
      }

      const candidate = parsed.data.code;
      let verified = verifyTotpCode(secret, candidate);
      let usedBackupCode = false;
      let remainingBackupCodesCount = Array.isArray(user.twoFactorBackupHashesJson)
        ? user.twoFactorBackupHashesJson.length
        : 0;

      if (!verified && Array.isArray(user.twoFactorBackupHashesJson)) {
        const backupResult = await verifyAndConsumeBackupCode(
          candidate,
          user.twoFactorBackupHashesJson
        );
        if (backupResult.matched) {
          verified = true;
          usedBackupCode = true;
          remainingBackupCodesCount = backupResult.remainingHashes.length;
          await db
            .update(users)
            .set({
              twoFactorBackupHashesJson: backupResult.remainingHashes,
              updatedAt: new Date(),
            })
            .where(eq(users.id, user.id));
        }
      }

      if (!verified) {
        return res.status(400).json({
          error: 'Invalid verification or recovery code.',
        });
      }

      clearRateLimit('auth-2fa-verify', `${getClientIp(req)}:${user.id}`);

      const rotated = await rotateDbSession({
        oldSessionId: req.dbSession?.id ?? null,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: true,
        adminGateVerified: false,
      });
      setSessionCookie(res, req, rotated.rawToken);
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);

      res.json({
        verified: true,
        usedBackupCode,
        remainingBackupCodesCount,
        csrfToken,
      });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/verify:', error);
      res.status(500).json({ error: 'Failed to verify two-factor code.' });
    }
  }
);

router.post(
  '/2fa/disable',
  requireAuth,
  twoFactorVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      if (!user.twoFactorEnabled || !user.twoFactorSecretEnc) {
        return res.status(400).json({ error: 'Two-factor authentication is not currently enabled.' });
      }
      if (!req.dbSession || !req.twoFactorVerified) {
        return res.status(403).json({
          error: 'Verify your current session with 2FA before disabling two-factor authentication.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }

      const schema = z.object({ code: z.string().trim().min(6).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Confirm with a current 6-digit authenticator code or backup code.' });
      }

      const secret = decryptTotpSecret(user.twoFactorSecretEnc);
      if (!secret) {
        return res.status(500).json({ error: 'Unable to validate stored 2FA secret.' });
      }

      let valid = verifyTotpCode(secret, parsed.data.code);
      if (!valid && Array.isArray(user.twoFactorBackupHashesJson)) {
        const bkp = await verifyAndConsumeBackupCode(
          parsed.data.code,
          user.twoFactorBackupHashesJson
        );
        valid = bkp.matched;
      }
      if (!valid) {
        return res.status(400).json({ error: 'Invalid 2FA verification code.' });
      }

      await db
        .update(users)
        .set({
          twoFactorEnabled: false,
          twoFactorSecretEnc: null,
          twoFactorPendingSecretEnc: null,
          twoFactorBackupHashesJson: [],
          twoFactorEnabledAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      res.json({ disabled: true });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/disable:', error);
      res.status(500).json({ error: 'Failed to disable two-factor authentication.' });
    }
  }
);

router.post(
  '/2fa/backup-codes/regenerate',
  requireAuth,
  twoFactorVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin' || !user.twoFactorEnabled || !user.twoFactorSecretEnc) {
        return res.status(400).json({ error: 'Enable two-factor authentication first.' });
      }
      if (!req.dbSession || !req.twoFactorVerified) {
        return res.status(403).json({
          error: 'Verify your current session with 2FA before regenerating backup codes.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }

      const schema = z.object({ code: z.string().trim().min(6).max(20) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a current 6-digit authenticator code.' });
      }

      const secret = decryptTotpSecret(user.twoFactorSecretEnc);
      if (!secret || !verifyTotpCode(secret, parsed.data.code)) {
        return res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
      }

      const { plaintextCodes, hashedCodes } = await generateBackupCodes(8);
      await db
        .update(users)
        .set({
          twoFactorBackupHashesJson: hashedCodes,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      res.json({ backupCodes: plaintextCodes });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/backup-codes/regenerate:', error);
      res.status(500).json({ error: 'Failed to regenerate backup codes.' });
    }
  }
);

// 11. Administrator Session Access Gate & SMS-verified Code Rotation
router.post(
  '/admin-gate/verify',
  requireAuth,
  adminGateVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = req.dbUser!;
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      if (user.twoFactorEnabled && (!req.dbSession || !req.twoFactorVerified)) {
        return res.status(403).json({
          error: 'Verify two-factor authentication before entering the administrator access code.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }

      // Strict per-user lockout: 5 wrong codes → 15 minutes locked (persisted in security logs,
      // so it survives restarts and can't be reset by switching IP address).
      const lockout = await getAdminGateLockout(user.id);
      if (lockout.locked) {
        res.setHeader('Retry-After', String(lockout.retryAfterSeconds));
        return res.status(429).json({
          error: `Too many incorrect access codes. Administrator access is locked for ${Math.ceil(
            lockout.retryAfterSeconds / 60
          )} more minute(s).`,
          code: 'ADMIN_GATE_LOCKED',
          retryAfterSeconds: lockout.retryAfterSeconds,
        });
      }

      const schema = z.object({ code: z.string().trim().min(4).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter the administrator access code.' });
      }

      const [gateRow] = await db.select().from(adminGateSettings).limit(1);
      if (!gateRow) {
        return res.status(500).json({ error: 'Administrator access configuration unavailable.' });
      }

      const matched = await bcrypt.compare(parsed.data.code, gateRow.codeHash);
      if (!matched) {
        await logSecurityEvent({
          eventType: 'ADMIN_GATE_FAILED',
          severity: 'warning',
          req,
          endpoint: 'POST /api/auth/admin-gate/verify',
          details: { failureNumber: lockout.failures + 1 },
        });
        const remaining = ADMIN_GATE_MAX_FAILURES - (lockout.failures + 1);
        if (remaining <= 0) {
          await logSecurityEvent({
            eventType: 'ADMIN_GATE_LOCKOUT',
            severity: 'alert',
            req,
            endpoint: 'POST /api/auth/admin-gate/verify',
            details: { lockoutMinutes: ADMIN_GATE_LOCKOUT_MS / 60_000 },
          });
          return res.status(429).json({
            error: 'Too many incorrect access codes. Administrator access is locked for 15 minutes.',
            code: 'ADMIN_GATE_LOCKED',
            retryAfterSeconds: ADMIN_GATE_LOCKOUT_MS / 1000,
          });
        }
        return res.status(400).json({
          error: `Invalid administrator access code. ${remaining} attempt${
            remaining === 1 ? '' : 's'
          } left before a 15-minute lockout.`,
        });
      }

      clearRateLimit('auth-admin-gate-verify', `user:${user.id}`);

      // Rotate the session token and bind the elevated admin-gate unlock strictly to THIS session.
      // Any captured pre-unlock session token is immediately revoked.
      const rotated = await rotateDbSession({
        oldSessionId: req.dbSession?.id ?? null,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: user.twoFactorEnabled ? Boolean(req.dbSession?.twoFactorVerified) : true,
        adminGateVerified: true,
      });
      setSessionCookie(res, req, rotated.rawToken);
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);

      await logSecurityEvent({
        eventType: 'ADMIN_GATE_UNLOCKED',
        severity: 'info',
        req,
        endpoint: 'POST /api/auth/admin-gate/verify',
      });

      res.json({
        verified: true,
        csrfToken,
        security: {
          emailVerified: Boolean(user.emailVerified),
          twoFactorEnabled: user.twoFactorEnabled,
          twoFactorVerified: user.twoFactorEnabled ? Boolean(rotated.session.twoFactorVerified) : true,
          requiresTwoFactor: false,
          adminGateVerified: true,
          requiresAdminGate: false,
          backupCodesRemaining: Array.isArray(user.twoFactorBackupHashesJson)
            ? user.twoFactorBackupHashesJson.length
            : 0,
        },
      });
    } catch (error) {
      console.error('Error in POST /api/auth/admin-gate/verify:', error);
      res.status(500).json({ error: 'Failed to verify administrator access code.' });
    }
  }
);

router.post('/admin-gate/lock', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    await db
      .update(userSessions)
      .set({ adminGateVerified: false, adminGateVerifiedAt: null })
      .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));

    let csrfToken: string | undefined;
    if (req.dbSession) {
      const rotated = await rotateDbSession({
        oldSessionId: req.dbSession.id,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: user.twoFactorEnabled ? Boolean(req.dbSession.twoFactorVerified) : true,
        adminGateVerified: false,
      });
      setSessionCookie(res, req, rotated.rawToken);
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
    }

    res.json({ locked: true, ...(csrfToken ? { csrfToken } : {}) });
  } catch (error) {
    console.error('Error in POST /api/auth/admin-gate/lock:', error);
    res.status(500).json({ error: 'Failed to lock administrator session.' });
  }
});

router.get('/admin-gate/status', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [gateRow] = await db.select().from(adminGateSettings).limit(1);
    res.json({
      updatedAt: gateRow?.updatedAt?.toISOString() ?? null,
      updatedByEmail: gateRow?.updatedByEmail ?? null,
    });
  } catch (error) {
    console.error('Error in GET /api/auth/admin-gate/status:', error);
    res.status(500).json({ error: 'Failed to load administrator gate status.' });
  }
});

router.post(
  '/admin-gate/change-code',
  requireAuth,
  requireAdmin,
  adminGateVerifyLimiter,
  requireAdmin2faForSensitive('change the administrator access code'),
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = req.dbUser!;
      const schema = z.object({
        currentCode: z.string().trim().min(4).max(32),
        newCode: z
          .string()
          .trim()
          .regex(
            /^(?:\d{6}|[\x21-\x7E]{8,12})$/,
            'New administrator access code must be 8–12 characters (letters, numbers or symbols, no spaces). Legacy 6-digit codes are still accepted.'
          ),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid code change payload.',
        });
      }

      const { currentCode, newCode } = parsed.data;

      const [gateRow] = await db.select().from(adminGateSettings).limit(1);
      if (!gateRow) {
        return res.status(500).json({ error: 'Administrator access configuration unavailable.' });
      }

      const currentMatches = await bcrypt.compare(currentCode, gateRow.codeHash);
      if (!currentMatches) {
        return res.status(400).json({ error: 'Current administrator access code is incorrect.' });
      }

      if (currentCode === newCode) {
        return res.status(400).json({ error: 'New code must differ from the current code.' });
      }

      const now = new Date();
      const newHash = await bcrypt.hash(newCode, 10);

      await db.transaction(async (tx) => {
        await tx
          .update(adminGateSettings)
          .set({
            codeHash: newHash,
            updatedByUserId: user.id,
            updatedByEmail: user.email,
            updatedAt: now,
          })
          .where(eq(adminGateSettings.id, gateRow.id));

        // Require all other admin sessions to re-verify using the new access code
        await tx
          .update(userSessions)
          .set({ adminGateVerified: false, adminGateVerifiedAt: null })
          .where(ne(userSessions.userId, user.id));
      });

      await logSecurityEvent({
        eventType: 'ADMIN_GATE_CODE_CHANGED',
        severity: 'alert',
        req,
        endpoint: 'POST /api/auth/admin-gate/change-code',
      });

      res.json({
        changed: true,
        updatedAt: now.toISOString(),
      });
    } catch (error) {
      console.error('Error in POST /api/auth/admin-gate/change-code:', error);
      res.status(500).json({ error: 'Failed to update administrator access code.' });
    }
  }
);

export default router;
