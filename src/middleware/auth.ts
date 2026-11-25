import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  BannedAccountError,
  getOrCreateUser,
  getUserByIdWithSubscription,
  getUserWithSubscription,
} from '../db/users.ts';
import { userSessions } from '../db/schema.ts';
import {
  SATLY_SESSION_COOKIE,
  clearSessionCookie,
  findActiveDbSessionByRawToken,
  isRawTokenRevoked,
  parseCookies,
  touchDbSession,
} from '../server/helpers/sessions.ts';

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbSession?: typeof userSessions.$inferSelect;
  twoFactorVerified?: boolean;
  adminGateVerified?: boolean;
  dbUser?: NonNullable<Awaited<ReturnType<typeof getUserWithSubscription>>>;
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function passesCsrfCheck(req: Request): boolean {
  if (!MUTATION_METHODS.has(req.method.toUpperCase())) {
    return true;
  }
  const xrw = String(req.headers['x-requested-with'] || '').trim();
  if (xrw.toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const origin = String(req.headers.origin || '').trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  const referer = String(req.headers.referer || '').trim();
  if (referer && host) {
    try {
      const refererHost = new URL(referer).host;
      if (refererHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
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
  const headerSessionToken = String(
    req.headers['x-satly-session-token'] || req.headers['x-session-token'] || ''
  ).trim();
  const cookieSessionToken = String(cookies[SATLY_SESSION_COOKIE] || '').trim();
  const tokenCandidates = Array.from(new Set([headerSessionToken, cookieSessionToken].filter(Boolean)));
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';

  // 1. Prefer server-backed X-Satly-Session-Token header or HttpOnly session cookie
  if (tokenCandidates.length > 0) {
    let dbSession: Awaited<ReturnType<typeof findActiveDbSessionByRawToken>> = null;
    for (const candidate of tokenCandidates) {
      dbSession = await findActiveDbSessionByRawToken(candidate);
      if (dbSession) break;
    }

    if (dbSession) {
      if (!bearerToken && !passesCsrfCheck(req)) {
        return {
          ok: false,
          status: 403,
          error: 'Invalid request origin or missing CSRF header.',
          code: 'CSRF_FAILED',
        };
      }

      const dbUser = await getUserByIdWithSubscription(dbSession.userId);
      if (dbUser) {
        if (dbUser.isBanned) {
          clearSessionCookie(res, req);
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
          return {
            ok: false,
            status: 401,
            error: 'Your session was signed out from another device. Please sign in again.',
            code: 'SESSION_REVOKED',
          };
        }

        void touchDbSession(dbSession).catch(() => {});
        req.dbUser = dbUser;
        req.dbSession = dbSession;
        req.twoFactorVerified = dbSession.twoFactorVerified;
        req.adminGateVerified = dbSession.adminGateVerified;
        return { ok: true };
      }
    } else {
      // Cookie or header token was invalid, expired, or explicitly revoked
      clearSessionCookie(res, req);
      const primaryToken = headerSessionToken || cookieSessionToken;
      const explicitlyRevoked = primaryToken ? await isRawTokenRevoked(primaryToken) : false;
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

  // 2. Authenticate via Firebase ID Token Bearer header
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
    await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@users.satly.app`,
      emailVerified: decoded.email_verified === true,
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

    // Link active user session so admin verification & 2FA state are preserved across iframe calls
    const [latestDbSession] = await db
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, dbUser.id),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date())
        )
      )
      .orderBy(desc(userSessions.lastSeenAt), desc(userSessions.id))
      .limit(1);

    req.dbUser = dbUser;
    if (latestDbSession) {
      req.dbSession = latestDbSession;
      req.twoFactorVerified = latestDbSession.twoFactorVerified;
      req.adminGateVerified = latestDbSession.adminGateVerified;
      void touchDbSession(latestDbSession).catch(() => {});
    } else {
      req.twoFactorVerified = !dbUser.twoFactorEnabled;
      req.adminGateVerified = dbUser.role !== 'admin';
    }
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

export const requireAuthAllowUnverified = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const result = await resolveAuth(req, res);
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
  const result = await resolveAuth(req, res);
  if (!result.ok) {
    return res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {}),
      ...(result.reason !== undefined ? { reason: result.reason } : {}),
    });
  }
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
  if (req.dbUser.twoFactorEnabled && (!req.dbSession || !req.twoFactorVerified)) {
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
