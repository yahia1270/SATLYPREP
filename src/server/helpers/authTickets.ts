import crypto from 'node:crypto';
import { and, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { authTickets } from '../../db/schema.ts';
import { normalizeEmailForMatch } from '../../db/users.ts';

/**
 * Auth tickets prove that a password sign-in or registration went through the server-side checks
 * (per IP+email rate limits, Cloudflare Turnstile, ban / disposable-domain / password policy).
 * Firebase Auth can be called directly with the public web API key, so those checks are only
 * meaningful if POST /api/auth/session refuses to open an app session or create an app account
 * for a password sign-in that does not present a valid ticket.
 *
 * Tickets are random 256-bit values, stored only as SHA-256 hashes, bound to one email address,
 * valid for TICKET_TTL_MS, and consumed atomically (single use).
 */
export type AuthTicketKind = 'login' | 'register';
export const TICKET_TTL_MS = 10 * 60 * 1000;
/** A ticket must be issued before the Firebase sign-in it vouches for (allowing clock skew). */
const SIGN_IN_SKEW_MS = 60 * 1000;

const hash = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex');

let lastCleanup = 0;
async function cleanupExpiredTickets(now: Date) {
  if (now.getTime() - lastCleanup < 60 * 60 * 1000) return;
  lastCleanup = now.getTime();
  await db
    .delete(authTickets)
    .where(lt(authTickets.expiresAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)))
    .catch(() => {});
}

export async function issueAuthTicket(params: {
  kind: AuthTicketKind;
  email: string;
  ipAddress?: string | null;
  riskScore?: number;
}): Promise<string> {
  const raw = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  await db.insert(authTickets).values({
    kind: params.kind,
    ticketHash: hash(raw),
    email: normalizeEmailForMatch(params.email),
    ipAddress: String(params.ipAddress || '').slice(0, 64),
    riskScore: Math.max(0, Math.min(100, Math.round(params.riskScore ?? 0))),
    createdAt: now,
    expiresAt: new Date(now.getTime() + TICKET_TTL_MS),
  });
  void cleanupExpiredTickets(now);
  return raw;
}

/**
 * Atomically consumes a ticket of one of `kinds` for `email`, issued before `signInAtMs`.
 * Returns the ticket row, or null when missing, wrong kind/email, expired, already used,
 * or issued after the sign-in it is presented with.
 */
export async function consumeAuthTicket(params: {
  rawTicket: unknown;
  kinds: AuthTicketKind[];
  email: string;
  signInAtMs: number;
}) {
  const raw = typeof params.rawTicket === 'string' ? params.rawTicket.trim() : '';
  if (raw.length < 32 || raw.length > 128) return null;
  const now = new Date();
  const [row] = await db
    .update(authTickets)
    .set({ consumedAt: now })
    .where(
      and(
        eq(authTickets.ticketHash, hash(raw)),
        inArray(authTickets.kind, params.kinds),
        eq(authTickets.email, normalizeEmailForMatch(params.email)),
        isNull(authTickets.consumedAt),
        gt(authTickets.expiresAt, now),
        // Issued no later than the sign-in (+ skew): a fresh ticket cannot "bless" an old token.
        sql`${authTickets.createdAt} <= ${new Date(params.signInAtMs + SIGN_IN_SKEW_MS)}`
      )
    )
    .returning();
  return row ?? null;
}
