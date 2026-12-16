import { and, eq, isNotNull, lt, notLike, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  authTickets,
  referrals,
  securityAuditLogs,
  trialClaims,
  trialPhoneClaims,
  users,
} from '../../db/schema.ts';
import { DATA_RETENTION_DAYS } from '../../lib/legal.ts';
import { canonicalizeEmail } from '../../lib/emailCanonical.ts';
import { hashAntiAbuseSignal } from './antiAbuse.ts';

/**
 * Data cleanup after an account is deleted, and the scheduled cleanup of old records.
 * The Privacy Policy describes both; see docs/security/DATA_RETENTION.md.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Prefix for an email address that was replaced by a keyed hash when its account was deleted. */
export const ERASED_EMAIL_PREFIX = 'erased:';

/**
 * Keyed hash that stands in for a deleted account's email in anti-abuse records. The same address
 * always gives the same value, so the free trial and referral reward still can't be claimed twice
 * by deleting the account and signing up again, but the address itself is no longer stored.
 */
export function erasedEmailKey(email: string | null | undefined): string | null {
  const canonical = canonicalizeEmail(String(email ?? '').trim().toLowerCase());
  const hashed = hashAntiAbuseSignal('email', canonical);
  return hashed ? `${ERASED_EMAIL_PREFIX}${hashed}` : null;
}

type Runner = Pick<typeof db, 'update' | 'delete'>;

export interface DeletedAccount {
  id: number;
  email: string;
  canonicalEmail?: string | null;
}

/**
 * Run inside the same transaction as the account delete, BEFORE the users row is removed (the
 * rows below are found by user id, which the delete then sets to null).
 *
 * - Free-trial records: the email is replaced by its keyed hash (risk signals were already hashed).
 * - Old phone-number trial records: deleted (phone numbers are no longer collected).
 * - Referral records naming this account as the invited student: email hashed, name removed.
 * - Security log entries: the stored email is removed (the IP address stays until the entry ages
 *   out after DATA_RETENTION_DAYS.securityLogs).
 * - Unused sign-in tickets for the email: deleted.
 *
 * Payment and checkout records are kept, unlinked, because tax and accounting law requires them.
 * A ban on the email (banned_accounts) is kept so a banned person can't come back by deleting.
 */
export async function scrubDeletedAccountData(runner: Runner, account: DeletedAccount): Promise<void> {
  const emailLower = account.email.trim().toLowerCase();
  const erased = erasedEmailKey(account.canonicalEmail || emailLower);

  if (erased) {
    await runner
      .update(trialClaims)
      .set({ canonicalEmail: erased, email: '' })
      .where(and(eq(trialClaims.userId, account.id), notLike(trialClaims.canonicalEmail, `${ERASED_EMAIL_PREFIX}%`)));
    await runner
      .update(referrals)
      .set({ referredEmail: erased, referredDisplayName: 'Deleted account' })
      .where(eq(referrals.referredUserId, account.id));
  } else {
    await runner.update(trialClaims).set({ email: '' }).where(eq(trialClaims.userId, account.id));
    await runner
      .update(referrals)
      .set({ referredDisplayName: 'Deleted account' })
      .where(eq(referrals.referredUserId, account.id));
  }

  await runner
    .delete(trialPhoneClaims)
    .where(or(eq(trialPhoneClaims.userId, account.id), sql`lower(${trialPhoneClaims.userEmail}) = ${emailLower}`));

  await runner
    .update(securityAuditLogs)
    .set({ userEmail: null })
    .where(
      and(
        isNotNull(securityAuditLogs.userEmail),
        or(eq(securityAuditLogs.userId, account.id), sql`lower(${securityAuditLogs.userEmail}) = ${emailLower}`)
      )
    );

  await runner.delete(authTickets).where(sql`lower(${authTickets.email}) = ${emailLower}`);
}

/**
 * Deletes an account row (its own data goes with it through ON DELETE CASCADE) and, in the same
 * transaction, cleans the personal details that other tables keep after the account is gone.
 */
export async function deleteAccountWithCleanup(account: DeletedAccount): Promise<void> {
  await db.transaction(async (tx) => {
    await scrubDeletedAccountData(tx, account);
    await tx.delete(users).where(eq(users.id, account.id));
  });
}

/** The values a trial or referral lookup should match for an email: as stored, and as erased. */
export function emailLookupKeys(...emails: Array<string | null | undefined>): string[] {
  const keys = new Set<string>();
  for (const raw of emails) {
    const clean = String(raw ?? '').trim().toLowerCase();
    if (!clean) continue;
    keys.add(clean);
    const erased = erasedEmailKey(clean);
    if (erased) keys.add(erased);
  }
  return Array.from(keys);
}

export interface RetentionCleanupResult {
  securityLogsDeleted: number;
  trialClaimsDeleted: number;
  trialPhoneClaimsDeleted: number;
  authTicketsDeleted: number;
}

/** Deletes records older than the periods in DATA_RETENTION_DAYS (stated in the Privacy Policy). */
export async function runDataRetentionCleanup(now: Date = new Date()): Promise<RetentionCleanupResult> {
  const logCutoff = new Date(now.getTime() - DATA_RETENTION_DAYS.securityLogs * DAY_MS);
  const trialCutoff = new Date(now.getTime() - DATA_RETENTION_DAYS.trialRecords * DAY_MS);
  const ticketCutoff = new Date(now.getTime() - DAY_MS);

  const logs = await db
    .delete(securityAuditLogs)
    .where(lt(securityAuditLogs.createdAt, logCutoff))
    .returning({ id: securityAuditLogs.id });
  const trials = await db
    .delete(trialClaims)
    .where(lt(trialClaims.createdAt, trialCutoff))
    .returning({ id: trialClaims.id });
  const phones = await db
    .delete(trialPhoneClaims)
    .where(lt(trialPhoneClaims.claimedAt, trialCutoff))
    .returning({ id: trialPhoneClaims.id });
  const tickets = await db
    .delete(authTickets)
    .where(lt(authTickets.expiresAt, ticketCutoff))
    .returning({ id: authTickets.id });

  return {
    securityLogsDeleted: logs.length,
    trialClaimsDeleted: trials.length,
    trialPhoneClaimsDeleted: phones.length,
    authTicketsDeleted: tickets.length,
  };
}

let retentionTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Runs the cleanup once at startup and then every 6 hours while the server is up. Cloud Run may
 * pause idle instances, so the startup run is the one that matters; a missed timer only delays
 * the cleanup until the next start. RETENTION_CLEANUP=off turns it off.
 */
export function scheduleDataRetentionCleanup(): void {
  if (String(process.env.RETENTION_CLEANUP || '').trim().toLowerCase() === 'off') return;
  if (retentionTimer) return;
  const run = () => {
    runDataRetentionCleanup()
      .then((r) => {
        const total = r.securityLogsDeleted + r.trialClaimsDeleted + r.trialPhoneClaimsDeleted + r.authTicketsDeleted;
        if (total > 0) console.log('[RETENTION] Old records deleted:', r);
      })
      .catch((err) => console.error('[RETENTION] Cleanup failed:', err));
  };
  run();
  retentionTimer = setInterval(run, 6 * 60 * 60 * 1000);
  retentionTimer.unref?.();
}
