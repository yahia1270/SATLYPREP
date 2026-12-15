import type { NextFunction, Response } from 'express';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appSettings, securityAuditLogs } from '../../db/schema.ts';
import type { AuthRequest } from '../../middleware/auth.ts';
import { createRateLimiter, refundRateLimit } from '../middleware/rateLimit.ts';
import { globalApiClientKey } from '../middleware/serverSecurity.ts';
import { logSecurityEvent } from './securityAudit.ts';

// ---------------------------------------------------------------------------
// Setting: require 2FA before sensitive admin actions (default ON)
// ---------------------------------------------------------------------------

const REQUIRE_2FA_KEY = 'admin.require2faForSensitiveActions';
let cachedRequire2fa: { value: boolean; at: number } | null = null;

export async function getRequire2faForSensitiveActions(): Promise<boolean> {
  if (cachedRequire2fa && Date.now() - cachedRequire2fa.at < 30_000) return cachedRequire2fa.value;
  let value = true;
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, REQUIRE_2FA_KEY))
      .limit(1);
    const stored = (row?.valueJson as { enabled?: unknown } | undefined)?.enabled;
    value = typeof stored === 'boolean' ? stored : true;
  } catch {
    // Table not migrated yet → keep the safe default (ON).
    value = true;
  }
  cachedRequire2fa = { value, at: Date.now() };
  return value;
}

export async function setRequire2faForSensitiveActions(enabled: boolean, byEmail: string) {
  await db
    .insert(appSettings)
    .values({ key: REQUIRE_2FA_KEY, valueJson: { enabled }, updatedByEmail: byEmail })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson: { enabled }, updatedByEmail: byEmail, updatedAt: new Date() },
    });
  cachedRequire2fa = { value: enabled, at: Date.now() };
}

/**
 * Blocks sensitive admin actions (role changes, bulk delete, export, refunds, access-code
 * changes) unless the admin has 2FA enabled and verified on this session — when the setting is on.
 */
export function requireAdmin2faForSensitive(action: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const required = await getRequire2faForSensitiveActions();
      if (!required) return next();
      const user = req.dbUser;
      if (user?.twoFactorEnabled && req.twoFactorVerified) return next();
      void logSecurityEvent({
        eventType: 'ADMIN_SENSITIVE_ACTION_BLOCKED_NO_2FA',
        severity: 'warning',
        req,
        endpoint: req.originalUrl,
        details: { action },
      });
      return res.status(403).json({
        error: `Enable two-factor authentication on your account (Account Settings → Security) before you can ${action}.`,
        code: 'ADMIN_2FA_REQUIRED',
      });
    } catch (err) {
      next(err);
    }
  };
}

// ---------------------------------------------------------------------------
// Admin access-gate brute-force lockout (per user, persisted via security logs)
// ---------------------------------------------------------------------------

export const ADMIN_GATE_MAX_FAILURES = 5;
export const ADMIN_GATE_LOCKOUT_MS = 15 * 60_000;

/**
 * Counts failed access-code attempts for this user in the last 15 minutes since their last
 * successful unlock. Backed by security_audit_logs, so it holds across server restarts and
 * instances and can't be reset by changing IP address.
 */
export async function getAdminGateLockout(userId: number): Promise<{
  locked: boolean;
  failures: number;
  retryAfterSeconds: number;
}> {
  const since = new Date(Date.now() - ADMIN_GATE_LOCKOUT_MS);
  const rows = await db
    .select({ eventType: securityAuditLogs.eventType, createdAt: securityAuditLogs.createdAt })
    .from(securityAuditLogs)
    .where(
      and(
        eq(securityAuditLogs.userId, userId),
        gte(securityAuditLogs.createdAt, since),
        inArray(securityAuditLogs.eventType, ['ADMIN_GATE_FAILED', 'ADMIN_GATE_UNLOCKED'])
      )
    )
    .orderBy(desc(securityAuditLogs.createdAt))
    .limit(50);

  const failures: Date[] = [];
  for (const r of rows) {
    if (r.eventType === 'ADMIN_GATE_UNLOCKED') break; // success resets the counter
    failures.push(new Date(r.createdAt));
  }
  if (failures.length < ADMIN_GATE_MAX_FAILURES) {
    return { locked: false, failures: failures.length, retryAfterSeconds: 0 };
  }
  // Locked for 15 minutes from the most recent failure.
  const unlockAt = failures[0].getTime() + ADMIN_GATE_LOCKOUT_MS;
  const retryAfterSeconds = Math.max(1, Math.ceil((unlockAt - Date.now()) / 1000));
  return { locked: true, failures: failures.length, retryAfterSeconds };
}

// ---------------------------------------------------------------------------
// Higher API rate limit for verified admin sessions
// ---------------------------------------------------------------------------

const verifiedAdminLimiter = createRateLimiter({
  bucket: 'admin-verified-api',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 1200,
  keyFn: (req) => `admin:${(req as AuthRequest).dbUser?.id ?? 'anon'}`,
  message: 'Too many admin requests. Please wait a moment.',
});

/**
 * Runs after requireAuth + requireAdmin. Requests from verified admin sessions are taken out of
 * the shared per-IP global bucket and counted against a much larger per-admin bucket instead,
 * so bulk operations and dashboard reloads don't hit RATE_LIMIT_EXCEEDED.
 */
export function verifiedAdminRateLimit(req: AuthRequest, res: Response, next: NextFunction) {
  // Same key the per-client global limiter used for this request (cookie sessions included).
  void refundRateLimit('global-api-ddos', globalApiClientKey(req), { shared: false });
  return verifiedAdminLimiter(req, res, next);
}
