import { sql, type AnyColumn } from 'drizzle-orm';

/** Solve times outside this range are kept per attempt but left out of public averages. */
export const MIN_PLAUSIBLE_SOLVE_MS = 3_000;
export const MAX_PLAUSIBLE_SOLVE_MS = 15 * 60_000;

/** Small allowance for network latency between the client stopping its timer and the request. */
const SERVER_SLACK_MS = 2_000;

/**
 * Works out how long a student spent on a question using server-side timestamps.
 *
 * `windowStart` is when the server served the questions (session/module start) and
 * `alreadyAccountedMs` is the time already credited to other answers in that same window.
 * The remaining server-observed time is a hard upper bound: a client can report less (it may
 * have paused or reviewed other questions) but never more than really elapsed. If the client
 * sends nothing usable, the server-observed time is used.
 */
export function resolveServerTimedMs(params: {
  clientMs: number | undefined | null;
  windowStart: Date | string | null | undefined;
  alreadyAccountedMs?: number;
  now?: Date;
}): number {
  const now = (params.now ?? new Date()).getTime();
  const start = params.windowStart ? new Date(params.windowStart).getTime() : NaN;
  const serverBound = Number.isFinite(start)
    ? Math.max(0, now - start - Math.max(0, params.alreadyAccountedMs ?? 0)) + SERVER_SLACK_MS
    : MAX_PLAUSIBLE_SOLVE_MS;

  const client =
    typeof params.clientMs === 'number' && Number.isFinite(params.clientMs) && params.clientMs > 0
      ? Math.round(params.clientMs)
      : null;

  const resolved = client === null ? serverBound : Math.min(client, serverBound);
  // Store at most the plausible maximum; implausibly short values are stored as-is and are
  // filtered out of averages by plausibleTimeAvg().
  return Math.max(0, Math.min(resolved, MAX_PLAUSIBLE_SOLVE_MS));
}

export function isPlausibleSolveTime(ms: number | null | undefined): boolean {
  return typeof ms === 'number' && ms >= MIN_PLAUSIBLE_SOLVE_MS && ms <= MAX_PLAUSIBLE_SOLVE_MS;
}

/** SQL: average of plausible solve times only (NULL when there are none). */
export function plausibleTimeAvg(column: AnyColumn) {
  return sql<number | null>`avg(case when ${column} between ${MIN_PLAUSIBLE_SOLVE_MS} and ${MAX_PLAUSIBLE_SOLVE_MS} then ${column} end)`;
}

/** SQL: number of plausible solve-time samples. */
export function plausibleTimeCount(column: AnyColumn) {
  return sql<number>`count(case when ${column} between ${MIN_PLAUSIBLE_SOLVE_MS} and ${MAX_PLAUSIBLE_SOLVE_MS} then 1 end)::int`;
}
