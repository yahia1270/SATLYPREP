import crypto from 'node:crypto';
import type { Request } from 'express';
import { and, eq, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { adminPasskeys, webauthnChallenges } from '../../db/schema.ts';

/** How long a WebAuthn challenge stays valid (also the browser prompt timeout). */
export const WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** Most passkeys one administrator can register. */
export const MAX_PASSKEYS_PER_ADMIN = 10;

export type WebAuthnPurpose = 'register' | 'authenticate';

export interface WebAuthnRelyingParty {
  rpID: string;
  origins: string[];
}

const HOSTNAME_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/i;

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost');
}

function requestHost(req: Pick<Request, 'headers'>): string {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

/**
 * The relying party a passkey is bound to. WEBAUTHN_RP_ID (a bare domain, e.g. satlyprep.com)
 * and WEBAUTHN_ORIGINS (comma-separated https origins) pin it explicitly; set them in production.
 * Without them it falls back to the host the request came in on. The browser itself refuses to
 * use a passkey on any other site, so this only decides which passkeys this server accepts.
 */
export function resolveWebAuthnRp(
  req: Pick<Request, 'headers'>,
  env: Record<string, string | undefined> = process.env
): WebAuthnRelyingParty | null {
  const host = requestHost(req);
  const hostname = host.replace(/:\d+$/, '');

  const configuredRpId = env.WEBAUTHN_RP_ID?.trim().toLowerCase() || '';
  const rpID = configuredRpId || hostname;
  if (!rpID || !HOSTNAME_RE.test(rpID)) return null;

  const origins = new Set<string>();
  for (const part of String(env.WEBAUTHN_ORIGINS || '').split(',')) {
    const value = part.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' || (url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
        origins.add(url.origin);
      }
    } catch {
      // Ignore malformed entries.
    }
  }
  if (origins.size === 0 && host && HOSTNAME_RE.test(hostname)) {
    origins.add(`https://${host}`);
    if (isLoopbackHost(hostname)) origins.add(`http://${host}`);
  }
  if (origins.size === 0) return null;
  return { rpID, origins: [...origins] };
}

/** Opaque, stable WebAuthn user handle for an admin (no email or raw id inside). */
export function webauthnUserHandle(userId: number): Uint8Array<ArrayBuffer> {
  const digest = crypto.createHash('sha256').update(`satlyprep-webauthn-user:${userId}`).digest();
  return new Uint8Array(digest);
}

export function defaultPasskeyName(userAgent: string): string {
  const ua = userAgent || '';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /iPhone|iPad/i.test(ua)
      ? 'iPhone/iPad'
      : /Mac OS X|Macintosh/i.test(ua)
        ? 'Mac'
        : /Android/i.test(ua)
          ? 'Android'
          : /Linux/i.test(ua)
            ? 'Linux'
            : '';
  return os ? `Passkey on ${os}` : 'Passkey';
}

/** Cleans a user-typed passkey name: printable, trimmed, 1-60 characters. */
export function sanitizePasskeyName(raw: unknown, fallback: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned || fallback;
}

/** Stores a fresh challenge for this session, replacing any earlier one for the same purpose. */
export async function saveWebAuthnChallenge(params: {
  sessionId: number;
  userId: number;
  purpose: WebAuthnPurpose;
  challenge: string;
}): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .delete(webauthnChallenges)
      .where(
        and(
          eq(webauthnChallenges.sessionId, params.sessionId),
          eq(webauthnChallenges.purpose, params.purpose)
        )
      );
    await tx.delete(webauthnChallenges).where(lt(webauthnChallenges.expiresAt, now));
    await tx.insert(webauthnChallenges).values({
      sessionId: params.sessionId,
      userId: params.userId,
      purpose: params.purpose,
      challenge: params.challenge,
      expiresAt: new Date(now.getTime() + WEBAUTHN_CHALLENGE_TTL_MS),
    });
  });
}

/** Takes (and deletes) the session's challenge; null when missing or expired. Single use. */
export async function consumeWebAuthnChallenge(params: {
  sessionId: number;
  userId: number;
  purpose: WebAuthnPurpose;
}): Promise<string | null> {
  const rows = await db
    .delete(webauthnChallenges)
    .where(
      and(
        eq(webauthnChallenges.sessionId, params.sessionId),
        eq(webauthnChallenges.userId, params.userId),
        eq(webauthnChallenges.purpose, params.purpose)
      )
    )
    .returning({ challenge: webauthnChallenges.challenge, expiresAt: webauthnChallenges.expiresAt });
  const row = rows[0];
  if (!row || new Date(row.expiresAt).getTime() <= Date.now()) return null;
  return row.challenge;
}

export async function countAdminPasskeys(userId: number): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(adminPasskeys)
    .where(eq(adminPasskeys.userId, userId));
  return Number(row?.n ?? 0);
}

/** Removes every passkey of an admin (used whenever their authenticator-app 2FA is cleared). */
export async function deleteAllAdminPasskeys(userId: number): Promise<void> {
  await db.delete(adminPasskeys).where(eq(adminPasskeys.userId, userId));
}

export function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(value, 'base64url'));
}
