import crypto from 'crypto';
import net from 'node:net';
import type { Request, Response } from 'express';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { userSessions, users } from '../../db/schema.ts';
import { getClientIp, normalizeIp } from '../middleware/rateLimit.ts';

export const SATLY_SESSION_COOKIE = 'satly_session';
export const SATLY_CSRF_COOKIE = 'satly_csrf';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const ADMIN_GATE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours max before re-entering admin code

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (xfProto === 'https') return true;
  const xfSsl = String(req.headers['x-forwarded-ssl'] || '').trim().toLowerCase();
  return xfSsl === 'on';
}

export function setSessionCookie(
  res: Response,
  req: Request,
  rawToken: string,
  maxAgeMs = SESSION_TTL_MS
): void {
  const maxAgeSec = Math.max(0, Math.floor(maxAgeMs / 1000));
  const https = isHttpsRequest(req);
  const parts = [
    `${SATLY_SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SATLY_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function setCsrfCookie(
  res: Response,
  req: Request,
  csrfToken: string,
  maxAgeMs = SESSION_TTL_MS
): void {
  const maxAgeSec = Math.max(0, Math.floor(maxAgeMs / 1000));
  const https = isHttpsRequest(req);
  const parts = [
    `${SATLY_CSRF_COOKIE}=${encodeURIComponent(csrfToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearCsrfCookie(res: Response, req: Request): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SATLY_CSRF_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (https) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function getClientIpRangeKey(rawIp: string | undefined | null): string {
  const ip = normalizeIp(rawIp);
  if (!ip || ip === 'unknown') return '';
  if (ip === '::1' || ip.startsWith('127.')) return 'loopback';
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.');
    return parts.length === 4 ? `v4:${parts[0]}.${parts[1]}` : `v4:${ip}`;
  }
  if (version === 6) {
    const groups = ip.toLowerCase().split(':').slice(0, 2);
    return `v6:${groups.join(':')}`;
  }
  return '';
}

export function timingSafeCsrfMatch(cookieVal: string | undefined, headerVal: string | undefined): boolean {
  const a = String(cookieVal || '').trim();
  const b = String(headerVal || '').trim();
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function isAdminSessionBindingValid(
  session: typeof userSessions.$inferSelect,
  req: Request
): boolean {
  // Bind admin sessions to the originating User-Agent summary and IP range so a
  // stolen session cookie cannot be replayed from a different device/network.
  // Tolerate subnet-level IP changes (via getClientIpRangeKey) to avoid spurious
  // lockouts behind dynamic proxies, but require the User-Agent to match.
  try {
    const storedUa = String(session.userAgent || '').trim();
    const currentUa = summarizeUserAgent(req.headers['user-agent']);
    if (storedUa && storedUa !== currentUa) return false;

    const storedIp = String(session.ipAddress || '').trim();
    if (storedIp) {
      const currentIp = getClientIpRangeKey(getClientIp(req));
      const storedRange = getClientIpRangeKey(storedIp);
      if (storedRange && currentIp && storedRange !== currentIp) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isAdminGateFresh(session: typeof userSessions.$inferSelect): boolean {
  if (!session.adminGateVerified || !session.adminGateVerifiedAt) return false;
  const verifiedMs = new Date(session.adminGateVerifiedAt).getTime();
  if (Number.isNaN(verifiedMs)) return false;
  return Date.now() - verifiedMs <= ADMIN_GATE_TTL_MS;
}

export function summarizeUserAgent(uaRaw: string | undefined): string {
  const ua = (uaRaw || '').trim();
  if (!ua) return 'Web Browser';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`.slice(0, 120);
}

function normalizeAuthTime(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * The Firebase sign-in (auth_time) the current request's session belongs to, so a rotated
 * session stays bound to the same sign-in event.
 */
export function currentFirebaseAuthTime(req: {
  dbSession?: { firebaseAuthTime?: number | null } | null;
  firebaseUser?: { auth_time?: number } | null;
}): number | null {
  return (
    normalizeAuthTime(req.dbSession?.firebaseAuthTime) ??
    normalizeAuthTime(req.firebaseUser?.auth_time)
  );
}

/**
 * Picks the session a cookie-less Bearer request may use. Only a session created by the SAME
 * Firebase sign-in (identical auth_time) qualifies; for administrators it must additionally pass
 * the device/network binding. Sessions from other sign-ins or devices are never borrowed, so their
 * email-OTP, 2FA and admin-gate verification state cannot be inherited.
 */
export function selectBearerBoundSession<
  S extends { firebaseAuthTime: number | null; userId: number },
>(
  candidates: readonly S[],
  opts: { userId: number; authTime: number | undefined; isAdmin: boolean; bindingOk: (s: S) => boolean }
): S | undefined {
  const authTime = normalizeAuthTime(opts.authTime);
  if (authTime === null) return undefined;
  return candidates.find(
    (s) =>
      s.userId === opts.userId &&
      s.firebaseAuthTime === authTime &&
      (!opts.isAdmin || opts.bindingOk(s))
  );
}

export async function createDbSession(params: {
  userId: number;
  userAgent?: string;
  ipAddress?: string;
  twoFactorVerified?: boolean;
  emailLoginVerified?: boolean;
  adminGateVerified?: boolean;
  firebaseAuthTime?: number | null;
  deviceIdHash?: string | null;
}) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const [session] = await db
    .insert(userSessions)
    .values({
      userId: params.userId,
      tokenHash,
      userAgent: summarizeUserAgent(params.userAgent),
      ipAddress: (params.ipAddress || '').slice(0, 64),
      twoFactorVerified: Boolean(params.twoFactorVerified),
      emailLoginVerified: params.emailLoginVerified ?? true,
      adminGateVerified: Boolean(params.adminGateVerified),
      adminGateVerifiedAt: params.adminGateVerified ? now : null,
      firebaseAuthTime: normalizeAuthTime(params.firebaseAuthTime),
      deviceIdHash: params.deviceIdHash ?? null,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      revokedAt: null,
    })
    .returning();

  return { rawToken, session };
}

export async function rotateDbSession(params: {
  oldSessionId?: number | null;
  userId: number;
  userAgent?: string;
  ipAddress?: string;
  twoFactorVerified?: boolean;
  emailLoginVerified?: boolean;
  adminGateVerified?: boolean;
  firebaseAuthTime?: number | null;
  deviceIdHash?: string | null;
}) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const session = await db.transaction(async (tx) => {
    // A rotated session keeps the device it was created on unless a new one is given.
    let deviceIdHash = params.deviceIdHash ?? null;
    if (params.deviceIdHash === undefined && params.oldSessionId) {
      const [old] = await tx
        .select({ deviceIdHash: userSessions.deviceIdHash })
        .from(userSessions)
        .where(and(eq(userSessions.id, params.oldSessionId), eq(userSessions.userId, params.userId)))
        .limit(1);
      deviceIdHash = old?.deviceIdHash ?? null;
    }
    if (params.oldSessionId) {
      await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          adminGateVerified: false,
          adminGateVerifiedAt: null,
        })
        .where(
          and(
            eq(userSessions.id, params.oldSessionId),
            eq(userSessions.userId, params.userId),
            isNull(userSessions.revokedAt)
          )
        );
    } else {
      await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          adminGateVerified: false,
          adminGateVerifiedAt: null,
        })
        .where(
          and(
            eq(userSessions.userId, params.userId),
            isNull(userSessions.revokedAt)
          )
        );
    }

    const [created] = await tx
      .insert(userSessions)
      .values({
        userId: params.userId,
        tokenHash,
        userAgent: summarizeUserAgent(params.userAgent),
        ipAddress: (params.ipAddress || '').slice(0, 64),
        twoFactorVerified: Boolean(params.twoFactorVerified),
        emailLoginVerified: params.emailLoginVerified ?? true,
        adminGateVerified: Boolean(params.adminGateVerified),
        adminGateVerifiedAt: params.adminGateVerified ? now : null,
        firebaseAuthTime: normalizeAuthTime(params.firebaseAuthTime),
        deviceIdHash,
        createdAt: now,
        lastSeenAt: now,
        expiresAt,
        revokedAt: null,
      })
      .returning();

    return created;
  });

  return { rawToken, session };
}

export async function findActiveDbSessionByRawToken(rawToken: string) {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const [session] = await db
    .select()
    .from(userSessions)
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now)
      )
    )
    .limit(1);
  return session ?? null;
}

export async function isRawTokenRevoked(rawToken: string): Promise<boolean> {
  if (!rawToken || rawToken.length < 32) return false;
  const tokenHash = hashSessionToken(rawToken);
  const [row] = await db
    .select({ revokedAt: userSessions.revokedAt })
    .from(userSessions)
    .where(eq(userSessions.tokenHash, tokenHash))
    .limit(1);
  return Boolean(row?.revokedAt);
}

export async function touchDbSession(session: typeof userSessions.$inferSelect) {
  const now = Date.now();
  const last = new Date(session.lastSeenAt).getTime();
  if (now - last < 60_000) return;
  await db
    .update(userSessions)
    .set({ lastSeenAt: new Date(now) })
    .where(eq(userSessions.id, session.id));
}

export async function listActiveUserSessions(userId: number) {
  const now = new Date();
  return db
    .select({
      id: userSessions.id,
      userAgent: userSessions.userAgent,
      ipAddress: userSessions.ipAddress,
      twoFactorVerified: userSessions.twoFactorVerified,
      createdAt: userSessions.createdAt,
      lastSeenAt: userSessions.lastSeenAt,
      expiresAt: userSessions.expiresAt,
    })
    .from(userSessions)
    .where(
      and(
        eq(userSessions.userId, userId),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now)
      )
    )
    .orderBy(desc(userSessions.lastSeenAt), desc(userSessions.id));
}

export async function revokeSingleSession(sessionId: number, userId: number) {
  const [revoked] = await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(userSessions.id, sessionId),
        eq(userSessions.userId, userId),
        isNull(userSessions.revokedAt)
      )
    )
    .returning({ id: userSessions.id });
  return Boolean(revoked);
}

export async function revokeAllUserSessions(userId: number) {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(userSessions)
      .set({ revokedAt: now })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));

    await tx
      .update(users)
      .set({ sessionInvalidatedBefore: now, updatedAt: now })
      .where(eq(users.id, userId));
  });
  return now;
}
