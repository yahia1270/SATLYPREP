import type { Request } from 'express';
import { db } from '../../db/index.ts';
import { securityAuditLogs } from '../../db/schema.ts';
import { isAdminUser } from './dbPermissions.ts';
import { sanitizeAuditDetails } from './securityMonitor.ts';
import { redactSecretParamsInText, redactUrlForLog } from './logRedaction.ts';
import {
  createRateLimiter,
  getClientIp,
  type RateLimitStatus,
  userAwareKey,
} from '../middleware/rateLimit.ts';

type AuditSeverity = 'info' | 'warning' | 'alert';

interface RequestUserContext {
  id?: number;
  email?: string;
  role?: string | null;
  twoFactorEnabled?: boolean | null;
}

interface SecurityEventParams {
  eventType: string;
  severity: AuditSeverity;
  req?: Request;
  userId?: number | null;
  userEmail?: string | null;
  ipAddress?: string;
  endpoint: string;
  questionCount?: number;
  details?: Record<string, unknown>;
}

const extractionWindows = new Map<
  string,
  Array<{ ts: number; count: number; endpoint: string }>
>();
const alertCooldowns = new Map<string, number>();

function isCooldownActive(cooldownKey: string, cooldownMs: number): boolean {
  const now = Date.now();
  if (alertCooldowns.size > 5000) {
    for (const [k, exp] of alertCooldowns.entries()) {
      if (exp <= now) alertCooldowns.delete(k);
    }
  }
  const existingExp = alertCooldowns.get(cooldownKey);
  if (existingExp && existingExp > now) return true;
  alertCooldowns.set(cooldownKey, now + cooldownMs);
  return false;
}

export async function logSecurityEvent(params: SecurityEventParams): Promise<void> {
  try {
    const reqUser = params.req
      ? (params.req as Request & { dbUser?: RequestUserContext }).dbUser
      : undefined;
    const resolvedUserId = params.userId !== undefined ? params.userId : reqUser?.id ?? null;
    const resolvedEmail = params.userEmail !== undefined ? params.userEmail : reqUser?.email ?? null;
    const resolvedIp = params.ipAddress ?? (params.req ? getClientIp(params.req) : 'unknown');
    const qCount = Math.max(0, Math.round(params.questionCount ?? 0));
    // Never store or print secrets (passwords, tokens, tickets, signatures, card data) or raw
    // email addresses inside details, whatever a call site passes in.
    const details = sanitizeAuditDetails(params.details ?? {}) as Record<string, unknown>;
    // Many call sites pass req.originalUrl; Paymob's signature travels in the query string.
    const endpoint = redactSecretParamsInText(redactUrlForLog(params.endpoint));

    if (params.severity === 'warning' || params.severity === 'alert') {
      console.warn(
        `[SECURITY_AUDIT] severity=${params.severity} event=${params.eventType} userId=${
          resolvedUserId ?? 'anon'
        } ip=${resolvedIp} endpoint="${endpoint}" questions=${qCount}`,
        details
      );
    }

    await db.insert(securityAuditLogs).values({
      eventType: params.eventType,
      severity: params.severity,
      userId: resolvedUserId,
      userEmail: resolvedEmail,
      ipAddress: resolvedIp,
      endpoint,
      questionCount: qCount,
      detailsJson: details,
    });
  } catch (err) {
    console.error('Failed to persist security audit log:', err);
  }
}

/**
 * Emitter for the security monitor's detectors: one audit event per cooldown key every 30
 * minutes, so an ongoing attack produces one alert instead of thousands of rows.
 */
export function monitorEmitter(ctx: { req?: Request; userId?: number | null } = {}) {
  return (
    eventType: string,
    severity: 'warning' | 'alert',
    cooldownKey: string,
    details: Record<string, unknown>,
    extra?: { userEmail?: string | null }
  ) =>
    logAuditedAlert(`monitor:${eventType}:${cooldownKey}`, 30 * 60_000, {
      eventType,
      severity,
      req: ctx.req,
      userId: ctx.userId ?? null,
      userEmail: extra?.userEmail ?? null,
      endpoint: 'security-monitor',
      details,
    });
}

/**
 * Sign-up / trial abuse events counted on the admin overview ("Sign-up and trial abuse" card).
 * Keep these names stable: the overview counts rows by event type.
 */
export const ABUSE_EVENT_TYPES = {
  turnstileFailed: 'TURNSTILE_CHECK_FAILED',
  disposableBlocked: 'SIGNUP_DISPOSABLE_EMAIL_BLOCKED',
  householdLimitHit: 'TRIAL_HOUSEHOLD_LIMIT_HIT',
} as const;

/**
 * Records a refused Turnstile check (missing, failed, replayed or wrong-action token, or Cloudflare
 * unreachable). The endpoints that call it are rate limited per network, so one row per refusal
 * stays bounded; a 10-second cooldown per network and code guards against double submits.
 */
export function logTurnstileFailure(params: {
  req: Request;
  action: 'signin' | 'signup' | 'trial_start';
  code?: string;
  endpoint: string;
  userId?: number | null;
  userEmail?: string | null;
}): void {
  const ip = getClientIp(params.req);
  logAuditedAlert(`turnstile:${params.action}:${params.code || 'unknown'}:${ip}`, 10_000, {
    eventType: ABUSE_EVENT_TYPES.turnstileFailed,
    severity: 'warning',
    req: params.req,
    userId: params.userId,
    userEmail: params.userEmail,
    endpoint: params.endpoint,
    details: { action: params.action, code: params.code || 'unknown' },
  });
}

/** Records a sign-up refused because the address uses a throwaway email domain. */
export function logDisposableEmailBlocked(params: {
  req: Request;
  email: string;
  endpoint: string;
  provider?: string | null;
}): void {
  const at = params.email.lastIndexOf('@');
  void logSecurityEvent({
    eventType: ABUSE_EVENT_TYPES.disposableBlocked,
    severity: 'warning',
    req: params.req,
    userId: null,
    userEmail: params.email,
    endpoint: params.endpoint,
    details: {
      domain: at >= 0 ? params.email.slice(at + 1).toLowerCase() : '',
      provider: params.provider ?? 'password',
    },
  });
}

export function logAuditedAlert(
  cooldownKey: string,
  cooldownMs: number,
  params: SecurityEventParams
): void {
  if (isCooldownActive(cooldownKey, cooldownMs)) return;
  void logSecurityEvent(params);
}

/**
 * Tracks cumulative question volume served to non-admin clients across sliding 5m and 15m windows.
 * Persists warning/alert events to `security_audit_logs` when bulk or scraping-like patterns occur.
 */
export function trackQuestionExtractionVolume(
  req: Request,
  opts: { endpoint: string; questionCount: number }
): void {
  const authReq = req as Request & {
    dbUser?: RequestUserContext;
    twoFactorVerified?: boolean;
    adminGateVerified?: boolean;
  };
  if (isAdminUser(authReq.dbUser, authReq.twoFactorVerified, authReq.adminGateVerified)) return;
  if (opts.questionCount <= 0) return;

  const now = Date.now();
  const fifteenMinCutoff = now - 15 * 60 * 1000;
  const fiveMinCutoff = now - 5 * 60 * 1000;
  const trackerKey = userAwareKey(req);

  if (extractionWindows.size > 5000) {
    for (const [k, entries] of extractionWindows.entries()) {
      const kept = entries.filter((e) => e.ts > fifteenMinCutoff);
      if (kept.length === 0) extractionWindows.delete(k);
      else extractionWindows.set(k, kept);
    }
  }

  const prev = extractionWindows.get(trackerKey) || [];
  const recent = prev.filter((e) => e.ts > fifteenMinCutoff);
  recent.push({ ts: now, count: opts.questionCount, endpoint: opts.endpoint });
  extractionWindows.set(trackerKey, recent);

  const count5m = recent
    .filter((e) => e.ts > fiveMinCutoff)
    .reduce((sum, e) => sum + e.count, 0);
  const count15m = recent.reduce((sum, e) => sum + e.count, 0);

  if (count5m >= 100 || count15m >= 200) {
    if (!isCooldownActive(`high_vol:${trackerKey}`, 5 * 60 * 1000)) {
      void logSecurityEvent({
        eventType: 'HIGH_VOLUME_QUESTION_FETCH',
        severity: 'alert',
        req,
        endpoint: opts.endpoint,
        questionCount: count15m,
        details: {
          questionsIn5m: count5m,
          questionsIn15m: count15m,
          triggerBatchSize: opts.questionCount,
        },
      });
    }
    return;
  }

  if (opts.questionCount >= 40) {
    if (!isCooldownActive(`bulk_batch:${trackerKey}:${opts.endpoint}`, 2 * 60 * 1000)) {
      void logSecurityEvent({
        eventType: 'BULK_QUESTION_REQUEST',
        severity: 'warning',
        req,
        endpoint: opts.endpoint,
        questionCount: opts.questionCount,
        details: {
          questionsIn5m: count5m,
          questionsIn15m: count15m,
        },
      });
    }
  }
}

export function createAuditedRateLimiter(options: {
  bucket: string;
  windowMs: number;
  maxAttempts: number;
  message?: string;
  keyFn?: (req: Request) => string;
  /** See RateLimitParams.shared in middleware/rateLimit.ts. Default true. */
  shared?: boolean;
}) {
  const keyFn = options.keyFn ?? userAwareKey;
  return createRateLimiter({
    bucket: options.bucket,
    windowMs: options.windowMs,
    maxAttempts: options.maxAttempts,
    keyFn,
    message: options.message,
    shared: options.shared,
    onLimitReached: (req: Request, status: RateLimitStatus) => {
      const cooldownKey = `rl:${options.bucket}:${keyFn(req)}`;
      if (isCooldownActive(cooldownKey, 30 * 1000)) return;
      void logSecurityEvent({
        eventType: 'RATE_LIMIT_EXCEEDED',
        severity: 'warning',
        req,
        endpoint: req.originalUrl || req.path,
        questionCount: 0,
        details: {
          bucket: options.bucket,
          limit: status.limit,
          retryAfterSeconds: status.retryAfterSeconds,
          method: req.method,
        },
      });
    },
  });
}
