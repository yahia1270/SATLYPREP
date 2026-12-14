import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, count, eq, gte } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { payments, trialClaims } from '../../db/schema.ts';

// ---------------------------------------------------------------------------------------------
// Log hygiene: nothing secret or personally identifying beyond what an investigation needs.
// ---------------------------------------------------------------------------------------------

/** Keys whose values are always removed (passwords, tokens, tickets, signatures, card data...). */
const SENSITIVE_KEY =
  /(pass(word|code|phrase)?|secret|token|ticket|authorization|cookie|otp|hmac|signature|card|^pan$|cvv|cvc|iban|api[_-]?key|private[_-]?key|access[_-]?code|backup[_-]?code)/i;

const VALUE_REDACTIONS: Array<[RegExp, string]> = [
  [/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '[REDACTED_JWT]'],
  [/\bBearer\s+\S+/gi, 'Bearer [REDACTED]'],
  [/\b(token|secret|password|ticket|key|otp|code|hmac|signature|sig)=([^\s&]+)/gi, '$1=[REDACTED]'],
  [/\b(?:\d[ -]?){13,19}\b/g, '[REDACTED_NUMBER]'],
  [/\b[A-Fa-f0-9]{32,}\b/g, '[REDACTED_HEX]'],
];

/** Random secrets (base64/base64url) mix upper case, lower case and digits; app references don't. */
const LONG_TOKEN = /\b[A-Za-z0-9_-]{32,}\b/g;
const looksRandom = (m: string) => /[A-Z]/.test(m) && /[a-z]/.test(m) && /[0-9]/.test(m);

/** "Jane.Doe@Example.com" -> "J***@example.com" */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email[0]}***@${email.slice(at + 1).toLowerCase()}`;
}

function scrubString(value: string): string {
  let out = value;
  for (const [re, rep] of VALUE_REDACTIONS) out = out.replace(re, rep);
  out = out.replace(LONG_TOKEN, (m) => (looksRandom(m) ? '[REDACTED_TOKEN]' : m));
  return out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => maskEmail(m));
}

/** Recursively removes secrets and masks emails in audit-log details. */
export function sanitizeAuditDetails(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (typeof value === 'string') return scrubString(value).slice(0, 500);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeAuditDetails(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[REDACTED]' : sanitizeAuditDetails(v, depth + 1);
    }
    return out;
  }
  return value;
}

// ---------------------------------------------------------------------------------------------
// Suspicious authentication activity (sliding 15-minute windows, per server instance).
// ---------------------------------------------------------------------------------------------

const WINDOW_MS = 15 * 60 * 1000;
export const STUFFING_DISTINCT_ACCOUNTS = 10; // one network failing on this many accounts
export const DISTRIBUTED_DISTINCT_NETWORKS = 5; // one account failing from this many networks
export const DIRECT_FIREBASE_REFUSALS = 5; // sign-ins that skipped the server checks, per network

type Hits = Map<string, Map<string, number>>; // key -> (member -> lastSeenMs)
const accountsByNetwork: Hits = new Map();
const networksByAccount: Hits = new Map();
const directRefusalsByNetwork: Hits = new Map();

const shortHash = (v: string) => crypto.createHash('sha256').update(v).digest('hex').slice(0, 16);

function addHit(map: Hits, key: string, member: string, now: number): number {
  if (map.size > 20_000) map.clear(); // memory bound under attack; alerts already fired
  const members = map.get(key) ?? new Map<string, number>();
  members.set(member, now);
  for (const [m, ts] of members) if (now - ts > WINDOW_MS) members.delete(m);
  map.set(key, members);
  return members.size;
}

type Emit = (eventType: string, severity: 'warning' | 'alert', cooldownKey: string, details: Record<string, unknown>, extra?: { userEmail?: string | null }) => void;

/** Call for every reported failed password sign-in. */
export function recordLoginFailure(params: { ip: string; email: string; emit: Emit; now?: number }) {
  const now = params.now ?? Date.now();
  const account = shortHash(params.email.trim().toLowerCase());
  const network = params.ip || 'unknown';
  const accounts = addHit(accountsByNetwork, network, account, now);
  const networks = addHit(networksByAccount, account, network, now);
  if (accounts >= STUFFING_DISTINCT_ACCOUNTS) {
    params.emit('SUSPICIOUS_LOGIN_ACTIVITY', 'alert', `stuffing:${network}`, {
      pattern: 'many_accounts_one_network',
      distinctAccounts: accounts,
      windowMinutes: WINDOW_MS / 60_000,
    });
  }
  if (networks >= DISTRIBUTED_DISTINCT_NETWORKS) {
    params.emit('SUSPICIOUS_LOGIN_ACTIVITY', 'alert', `distributed:${account}`, {
      pattern: 'many_networks_one_account',
      distinctNetworks: networks,
      accountRef: account,
      windowMinutes: WINDOW_MS / 60_000,
    }, { userEmail: maskEmail(params.email) });
  }
}

/** Call when a sign-in that bypassed the server checks (no ticket) is refused. */
export function recordDirectFirebaseRefusal(params: { ip: string; emit: Emit; now?: number }) {
  const now = params.now ?? Date.now();
  const network = params.ip || 'unknown';
  const n = addHit(directRefusalsByNetwork, network, String(now) + Math.random(), now);
  if (n >= DIRECT_FIREBASE_REFUSALS) {
    params.emit('SUSPICIOUS_LOGIN_ACTIVITY', 'alert', `direct:${network}`, {
      pattern: 'direct_firebase_signins',
      refusals: n,
      windowMinutes: WINDOW_MS / 60_000,
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Payments and trials (database-backed, so they hold across instances).
// ---------------------------------------------------------------------------------------------

export const PAYMENT_FAILURE_ALERT_THRESHOLD = 3;

export async function checkRepeatedPaymentFailures(userId: number | null | undefined, emit: Emit) {
  if (!userId) return;
  const [row] = await db
    .select({ n: count() })
    .from(payments)
    .where(and(eq(payments.userId, userId), eq(payments.status, 'failed'), gte(payments.updatedAt, new Date(Date.now() - 86_400_000))));
  const failures = Number(row?.n ?? 0);
  if (failures >= PAYMENT_FAILURE_ALERT_THRESHOLD) {
    emit('REPEATED_PAYMENT_FAILURES', 'warning', `payfail:${userId}`, { failuresIn24h: failures });
  }
}

export async function checkTrialVolume(emit: Emit) {
  const threshold = Math.max(1, Number(process.env.TRIAL_ALERT_PER_HOUR) || 50);
  const [row] = await db
    .select({ n: count() })
    .from(trialClaims)
    .where(gte(trialClaims.createdAt, new Date(Date.now() - 3_600_000)));
  const lastHour = Number(row?.n ?? 0);
  if (lastHour >= threshold) {
    emit('ABNORMAL_TRIAL_VOLUME', 'alert', 'trial-volume', { trialsLastHour: lastHour, threshold });
  }
}

// ---------------------------------------------------------------------------------------------
// Administrative actions.
// ---------------------------------------------------------------------------------------------

const HIGH_IMPACT_ADMIN_ROUTE = /role|ban|subscription|refund|security|banned|quota|users\/:id$|admin-gate|discount/i;

/**
 * Records every state-changing admin request (method, route pattern, target id, outcome) once
 * the response is sent. Request bodies are never logged.
 */
export function adminActionAudit(
  log: (p: { eventType: string; severity: 'info' | 'warning'; req: Request; endpoint: string; details: Record<string, unknown> }) => void
) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    res.on('finish', () => {
      const routePath = (req as Request & { route?: { path?: string } }).route?.path;
      const route = `${req.baseUrl.replace(/^\/api\/admin/, '')}${typeof routePath === 'string' ? routePath : req.path}`;
      log({
        eventType: 'ADMIN_ACTION',
        severity: req.method === 'DELETE' || HIGH_IMPACT_ADMIN_ROUTE.test(route) ? 'warning' : 'info',
        req,
        endpoint: `${req.method} /api/admin${route}`,
        details: {
          method: req.method,
          route,
          targetId: req.params?.id ?? null,
          status: res.statusCode,
          succeeded: res.statusCode < 400,
        },
      });
    });
    next();
  };
}
