import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { maybeSelfHealAdminClaim } from '../server/helpers/adminClaims.ts';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  BannedAccountError,
  EmailAlreadyRegisteredError,
  getOrCreateUser,
  getUserByIdWithSubscription,
  getUserWithSubscription,
  isPermanentAdminEmail,
} from '../db/users.ts';
import { subscriptions, userSessions, users } from '../db/schema.ts';
import { logSecurityEvent } from '../server/helpers/securityAudit.ts';
import { checkNewNonPasswordAccount } from '../server/helpers/signInProviders.ts';
import {
  SATLY_SESSION_COOKIE,
  clearCsrfCookie,
  clearSessionCookie,
  hashSessionToken,
  isAdminGateFresh,
  isAdminSessionBindingValid,
  isFirebaseSignInEnded,
  isRawTokenRevoked,
  parseCookies,
  revokeSingleSession,
  selectBearerBoundSession,
  touchDbSession,
} from '../server/helpers/sessions.ts';
import { isEmailConfigured } from '../server/services/email.ts';
import {
  classifyRequestOrigin,
  hasValidCsrfToken,
  hasXRequestedWith,
  isMutationMethod,
} from '../server/helpers/csrf.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbSession?: typeof userSessions.$inferSelect;
  twoFactorVerified?: boolean;
  emailLoginVerified?: boolean;
  adminGateVerified?: boolean;
  dbUser?: NonNullable<Awaited<ReturnType<typeof getUserWithSubscription>>>;
}

/**
 * A fresh email/password sign-in on a verified account must confirm a one-time code sent by email
 * (when email delivery is configured). Single source of truth for /api/auth/session and the
 * Bearer fallback below.
 */
export function requiresEmailLoginOtp(
  decoded: Pick<DecodedIdToken, 'firebase'>,
  user: { emailVerified: boolean | null }
): boolean {
  return (
    decoded.firebase?.sign_in_provider === 'password' &&
    Boolean(user.emailVerified) &&
    isEmailConfigured()
  );
}

/**
 * Second line of CSRF defence for cookie sessions (the /api middleware is the first): the request
 * must come from this host (or carry X-Requested-With) and must echo the satly_csrf token.
 */
function passesCsrfCheck(req: Request, cookies: Record<string, string>): boolean {
  if (!isMutationMethod(req.method)) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const verdict = classifyRequestOrigin(req, (origin) => Boolean(host) && new URL(origin).host === host);
  if (verdict === 'untrusted' || verdict === 'malformed') return false;
  if (verdict === 'absent' && !hasXRequestedWith(req)) return false;
  return hasValidCsrfToken(req, cookies);
}

function isTokenInvalidatedByLogoutAll(
  decoded: DecodedIdToken,
  sessionInvalidatedBefore: Date | string | null | undefined
): boolean {
  if (!sessionInvalidatedBefore) return false;
  const invalidatedMs = new Date(sessionInvalidatedBefore).getTime();
  if (Number.isNaN(invalidatedMs)) return false;
  const authTimeSec = typeof decoded.auth_time === 'number' ? decoded.auth_time : 0;
  if (!authTimeSec) return false;
  // Firebase auth_time is truncated to whole seconds; allow 1s skew for same-second re-login
  return authTimeSec * 1000 < invalidatedMs - 1000;
}


const FREE_SUBSCRIPTION_FALLBACK = {
  plan: 'free',
  status: 'active',
  provider: 'free',
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
};

/**
 * Looks up the active session, its user and the user's subscription in ONE query
 * (previously three sequential round trips on every authenticated request).
 */
async function loadActiveSessionWithUser(rawToken: string): Promise<{
  dbSession: typeof userSessions.$inferSelect;
  dbUser: NonNullable<Awaited<ReturnType<typeof getUserWithSubscription>>>;
} | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const [row] = await db
    .select({ session: userSessions, user: users, sub: subscriptions })
    .from(userSessions)
    .leftJoin(users, eq(users.id, userSessions.userId))
    .leftJoin(subscriptions, eq(subscriptions.userId, userSessions.userId))
    .where(
      and(
        eq(userSessions.tokenHash, hashSessionToken(rawToken)),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, new Date())
      )
    )
    .limit(1);
  if (!row) return null;
  if (!row.user) {
    // Session exists but its user row is gone: treat like the old flow (user lookup returned null).
    return { dbSession: row.session, dbUser: null as never };
  }
  // Rare: permanent-admin emails get promoted on first sight; reuse the original code path.
  if (
    isPermanentAdminEmail(row.user.email) &&
    row.user.role !== 'admin' &&
    row.user.emailVerified
  ) {
    const promoted = await getUserByIdWithSubscription(row.session.userId);
    return { dbSession: row.session, dbUser: promoted as never };
  }
  return {
    dbSession: row.session,
    dbUser: {
      ...row.user,
      subscription: row.sub || FREE_SUBSCRIPTION_FALLBACK,
    } as never,
  };
}

async function resolveAuth(
  req: AuthRequest,
  res: Response,
  options: { allowRevokedCookieFallbackToBearer?: boolean } = {}
): Promise<
  | { ok: true }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      reason?: string | null;
    }
> {
  const cookies = parseCookies(req.headers.cookie);
  const cookieSessionToken = String(cookies[SATLY_SESSION_COOKIE] || '').trim();
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';

  // 1. Authenticate server-backed sessions strictly from the HttpOnly cookie (never request headers)
  if (cookieSessionToken) {
    const loaded = await loadActiveSessionWithUser(cookieSessionToken);
    const dbSession = loaded?.dbSession ?? null;

    if (dbSession) {
      if (!bearerToken && !passesCsrfCheck(req, cookies)) {
        return {
          ok: false,
          status: 403,
          error: 'Invalid request origin or missing CSRF token.',
          code: 'CSRF_FAILED',
        };
      }

      const dbUser = loaded?.dbUser ?? null;
      if (dbUser) {
        if (dbUser.isBanned) {
          clearSessionCookie(res, req);
          clearCsrfCookie(res, req);
          const err = new BannedAccountError(dbUser.banReason);
          return {
            ok: false,
            status: 403,
            error: err.message,
            code: 'ACCOUNT_BANNED',
            reason: err.reason,
          };
        }

        const invalidatedBefore = dbUser.sessionInvalidatedBefore
          ? new Date(dbUser.sessionInvalidatedBefore).getTime()
          : 0;
        const sessionCreatedMs = new Date(dbSession.createdAt).getTime();
        if (invalidatedBefore && sessionCreatedMs < invalidatedBefore) {
          clearSessionCookie(res, req);
          clearCsrfCookie(res, req);
          return {
            ok: false,
            status: 401,
            error: 'Your session was signed out from another device. Please sign in again.',
            code: 'SESSION_REVOKED',
          };
        }

        // Bind administrator sessions to the original User-Agent and IP subnet
        if (dbUser.role === 'admin' && !isAdminSessionBindingValid(dbSession, req)) {
          await revokeSingleSession(dbSession.id, dbUser.id);
          clearSessionCookie(res, req);
          clearCsrfCookie(res, req);
          void logSecurityEvent({
            eventType: 'ADMIN_SESSION_BINDING_MISMATCH',
            severity: 'alert',
            req,
            userId: dbUser.id,
            userEmail: dbUser.email,
            endpoint: req.originalUrl || req.path,
            details: { sessionId: dbSession.id },
          });
          return {
            ok: false,
            status: 401,
            error: 'Your administrator session failed device or network verification. Please sign in again.',
            code: 'SESSION_REVOKED',
          };
        }

        let adminGateVerified = dbUser.role !== 'admin';
        if (dbUser.role === 'admin') {
          if (isAdminGateFresh(dbSession)) {
            adminGateVerified = true;
          } else {
            adminGateVerified = false;
            if (dbSession.adminGateVerified) {
              await db
                .update(userSessions)
                .set({ adminGateVerified: false, adminGateVerifiedAt: null })
                .where(eq(userSessions.id, dbSession.id))
                .catch(() => {});
            }
          }
        }

        void touchDbSession(dbSession).catch(() => {});
        req.dbUser = dbUser;
        req.dbSession = dbSession;
        req.twoFactorVerified = dbSession.twoFactorVerified;
        req.emailLoginVerified = dbSession.emailLoginVerified;
        req.adminGateVerified = adminGateVerified;
        return { ok: true };
      }
    } else {
      // Cookie was invalid, expired, or explicitly revoked
      clearSessionCookie(res, req);
      clearCsrfCookie(res, req);
      const explicitlyRevoked = await isRawTokenRevoked(cookieSessionToken);
      if (!bearerToken || (explicitlyRevoked && !options.allowRevokedCookieFallbackToBearer)) {
        return {
          ok: false,
          status: 401,
          error: 'Your session has been signed out or expired. Please sign in again.',
          code: 'SESSION_REVOKED',
        };
      }
    }
  }

  // 2. Fallback: Authenticate via Firebase ID Token Bearer header (no session cookie present).
  // Never inherit adminGateVerified or 2FA state from another session row.
  if (!bearerToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in.',
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(bearerToken);
    req.firebaseUser = decoded;
    const isPasswordSignIn = decoded.firebase?.sign_in_provider === 'password';
    if (isPasswordSignIn) {
      // Email/password accounts are created and signed in only through POST /api/auth/session
      // with a server-issued ticket; a token from calling Firebase directly gets nothing here.
      const [appUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.uid, decoded.uid))
        .limit(1);
      if (!appUser) {
        return {
          ok: false,
          status: 401,
          error: 'Please sign in again from the SatlyPrep sign-in form.',
          code: 'SIGN_IN_VERIFICATION_REQUIRED',
        };
      }
    }
    if (!isPasswordSignIn) {
      // Same new-account checks as POST /api/auth/session, so a bare bearer token can't skip them.
      const refusal = await checkNewNonPasswordAccount({
        uid: decoded.uid,
        email: decoded.email,
        provider: decoded.firebase?.sign_in_provider,
      });
      if (refusal) {
        return { ok: false, status: refusal.status, error: refusal.error, code: refusal.code };
      }
    }
    await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@users.satly.app`,
      emailVerified: decoded.email_verified === true,
      enforcePasswordEmailVerified: decoded.firebase?.sign_in_provider === 'password',
      displayName: decoded.name || null,
      photoUrl: decoded.picture || null,
    });
    const dbUser = await getUserWithSubscription(decoded.uid);
    if (!dbUser) {
      return {
        ok: false,
        status: 401,
        error: 'User profile could not be initialized.',
      };
    }
    if (dbUser.isBanned) {
      const err = new BannedAccountError(dbUser.banReason);
      return {
        ok: false,
        status: 403,
        error: err.message,
        code: 'ACCOUNT_BANNED',
        reason: err.reason,
      };
    }
    if (isTokenInvalidatedByLogoutAll(decoded, dbUser.sessionInvalidatedBefore)) {
      return {
        ok: false,
        status: 401,
        error: 'Your session was signed out from all devices. Please sign in again.',
        code: 'SESSION_REVOKED',
      };
    }

    // This Firebase sign-in was signed out (logout, revoked on the Security page, or a password
    // change). Its ID token still passes Firebase's own check until it expires, and its refresh
    // token can mint new ones, so refuse it here.
    if (await isFirebaseSignInEnded(dbUser.id, decoded.auth_time)) {
      return {
        ok: false,
        status: 401,
        error: 'You signed out on this device. Please sign in again.',
        code: 'SESSION_REVOKED',
      };
    }

    req.dbUser = dbUser;

    // Self-heal drift between PostgreSQL role and the Firebase admin claim (cooldown-limited).
    maybeSelfHealAdminClaim(dbUser, decoded);

    // Use ONLY the session minted by this same Firebase sign-in (auth_time), never a session from
    // another sign-in or device. Otherwise a token obtained with a stolen password would inherit
    // that session's email-OTP, 2FA and admin-gate verification.
    const now = new Date();
    const candidateSessions = await db
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, dbUser.id),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .orderBy(desc(userSessions.id))
      .limit(20);

    const matchingSession = selectBearerBoundSession(candidateSessions, {
      userId: dbUser.id,
      authTime: decoded.auth_time,
      isAdmin: dbUser.role === 'admin',
      bindingOk: (s) => isAdminSessionBindingValid(s, req),
    });

    if (isPasswordSignIn && !matchingSession) {
      // This password sign-in never opened a session through POST /api/auth/session (which
      // requires the login ticket), so it did not pass the server-side sign-in checks.
      return {
        ok: false,
        status: 401,
        error: 'Please sign in again from the SatlyPrep sign-in form.',
        code: 'SIGN_IN_VERIFICATION_REQUIRED',
      };
    }

    let adminGateVerified = dbUser.role !== 'admin';
    // 2FA state comes only from this sign-in's own session; without one it is unverified.
    const twoFactorVerified = dbUser.twoFactorEnabled
      ? Boolean(matchingSession?.twoFactorVerified)
      : true;

    if (dbUser.role === 'admin') {
      adminGateVerified = false;
      if (matchingSession && isAdminGateFresh(matchingSession)) {
        adminGateVerified = true;
      } else if (matchingSession?.adminGateVerified) {
        await db
          .update(userSessions)
          .set({ adminGateVerified: false, adminGateVerifiedAt: null })
          .where(eq(userSessions.id, matchingSession.id))
          .catch(() => {});
        matchingSession.adminGateVerified = false;
        matchingSession.adminGateVerifiedAt = null;
      }
    }

    if (matchingSession) {
      void touchDbSession(matchingSession).catch(() => {});
    }

    // Without its own session, a sign-in that requires the email code is NOT verified: the client
    // must mint a session via POST /api/auth/session and complete /api/auth/email-login/verify.
    const emailLoginVerified = matchingSession
      ? matchingSession.emailLoginVerified
      : !requiresEmailLoginOtp(decoded, dbUser);

    req.dbSession = matchingSession;
    req.twoFactorVerified = twoFactorVerified;
    req.emailLoginVerified = emailLoginVerified;
    req.adminGateVerified = adminGateVerified;
    return { ok: true };
  } catch (error) {
    if (error instanceof BannedAccountError) {
      return {
        ok: false,
        status: 403,
        error: error.message,
        code: 'ACCOUNT_BANNED',
        reason: error.reason,
      };
    }
    if (error instanceof EmailAlreadyRegisteredError) {
      return { ok: false, status: 409, error: error.message, code: error.code };
    }
    console.error('Error verifying Firebase ID token:', error);
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized: Invalid or expired session token.',
    };
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    await resolveAuth(req, res, { allowRevokedCookieFallbackToBearer: true });
  } catch {
    // Non-blocking for optional routes
  }
  next();
};

/**
 * Express 4 does not catch rejected promises from async middleware: a failed session lookup
 * (e.g. DB pool timeout under load) became an unhandled rejection and the request hung until the
 * client gave up. Turn it into a fast 503 the client can retry.
 */
async function resolveAuthOrUnavailable(
  req: AuthRequest,
  res: Response
): Promise<Awaited<ReturnType<typeof resolveAuth>> | null> {
  try {
    return await resolveAuth(req, res);
  } catch (err) {
    console.error('[AUTH] Session lookup failed:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.setHeader('Retry-After', '2');
      res.status(503).json({
        error: 'Sign-in check is temporarily unavailable. Please try again in a moment.',
        code: 'AUTH_UNAVAILABLE',
      });
    }
    return null;
  }
}

export const requireAuthAllowUnverified = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const result = await resolveAuthOrUnavailable(req, res);
  if (!result) return;
  if (!result.ok) {
    return res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {}),
      ...(result.reason !== undefined ? { reason: result.reason } : {}),
    });
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const result = await resolveAuthOrUnavailable(req, res);
  if (!result) return;
  if (!result.ok) {
    return res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {}),
      ...(result.reason !== undefined ? { reason: result.reason } : {}),
    });
  }
  // Email verification is NOT required here: unverified students can use the site normally.
  // It is only required to start the free trial and to buy Premium (see requireVerifiedEmail).
  // Covers both a cookie session awaiting its code and a Bearer sign-in without its own session.
  if (req.emailLoginVerified === false) {
    return res.status(403).json({
      error: 'Please enter the verification code sent to your email to finish signing in.',
      code: 'EMAIL_LOGIN_VERIFY_REQUIRED',
    });
  }
  next();
};

/**
 * Use after requireAuth on endpoints that need a verified email: starting the free trial and
 * creating a Premium checkout. Everything else works for unverified accounts.
 */
export const requireVerifiedEmail = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser?.emailVerified) {
    return res.status(403).json({
      error: 'Please verify your email address before continuing.',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }
  next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.dbUser.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  // Two-factor authentication is mandatory for every administrator, whatever the auth method.
  if (!req.dbUser.twoFactorEnabled) {
    return res.status(403).json({
      error:
        'Two-factor authentication is required for all administrators. Unlock with the access code, then enable it in Account Settings → Security.',
      code: 'ADMIN_2FA_REQUIRED',
    });
  }
  if (!req.dbSession || !req.twoFactorVerified) {
    return res.status(403).json({
      error: 'Two-factor authentication verification required for administrator access.',
      code: 'TWO_FACTOR_REQUIRED',
    });
  }
  if (!req.dbSession || !req.adminGateVerified) {
    return res.status(403).json({
      error: 'Enter the administrator access code before beginning your admin session.',
      code: 'ADMIN_GATE_REQUIRED',
    });
  }
  next();
};
