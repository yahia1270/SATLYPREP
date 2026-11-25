import crypto from 'crypto';
import type { Request, Response } from 'express';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { userSessions, users } from '../../db/schema.ts';

export const SATLY_SESSION_COOKIE = 'satly_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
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
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || xfProto === 'https';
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

export async function createDbSession(params: {
  userId: number;
  userAgent?: string;
  ipAddress?: string;
  twoFactorVerified?: boolean;
  adminGateVerified?: boolean;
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
      adminGateVerified: Boolean(params.adminGateVerified),
      adminGateVerifiedAt: params.adminGateVerified ? now : null,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      revokedAt: null,
    })
    .returning();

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
