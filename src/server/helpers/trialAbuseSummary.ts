import { and, count, countDistinct, eq, gte } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { securityAuditLogs, trialClaims } from '../../db/schema.ts';
import { disposableDomainCount } from '../../lib/emailCanonical.ts';
import { ABUSE_EVENT_TYPES } from './securityAudit.ts';
import { isTurnstileConfigured } from './turnstile.ts';

export interface TrialAbuseSummary {
  windowDays: number;
  /** Free trials started in the window (trial_claims rows). */
  trialsStarted: number;
  /** Trial refusals by the household rule (one row per student per 30 minutes at most). */
  householdLimitHits: number;
  /** Different students refused by the household rule. */
  householdLimitStudents: number;
  /** Sign-ups refused for a throwaway email domain. */
  disposableEmailBlocked: number;
  /** Refused Turnstile checks on sign-in, sign-up and trial start. */
  turnstileFailures: number;
  /** False until both Turnstile keys are set on the server. */
  turnstileEnabled: boolean;
  disposableDomainCount: number;
}

/** Read-only counts for the admin overview's "Sign-up and trial abuse" card. */
export async function loadTrialAbuseSummary(windowDays = 7): Promise<TrialAbuseSummary> {
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
  const countEvent = async (eventType: string) => {
    const [row] = await db
      .select({ value: count(), students: countDistinct(securityAuditLogs.userId) })
      .from(securityAuditLogs)
      .where(and(eq(securityAuditLogs.eventType, eventType), gte(securityAuditLogs.createdAt, since)));
    return { total: Number(row?.value ?? 0), students: Number(row?.students ?? 0) };
  };

  const [household, disposable, turnstile, trials] = await Promise.all([
    countEvent(ABUSE_EVENT_TYPES.householdLimitHit),
    countEvent(ABUSE_EVENT_TYPES.disposableBlocked),
    countEvent(ABUSE_EVENT_TYPES.turnstileFailed),
    db
      .select({ value: count() })
      .from(trialClaims)
      .where(gte(trialClaims.createdAt, since))
      .then(([row]) => Number(row?.value ?? 0)),
  ]);

  return {
    windowDays,
    trialsStarted: trials,
    householdLimitHits: household.total,
    householdLimitStudents: household.students,
    disposableEmailBlocked: disposable.total,
    turnstileFailures: turnstile.total,
    turnstileEnabled: isTurnstileConfigured(),
    disposableDomainCount: disposableDomainCount(),
  };
}
