import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import {
  isSharedRateLimitEnabled,
  sharedClear,
  sharedHit,
  sharedPeek,
  sharedRefund,
} from './sharedRateLimitStore.ts';

interface WindowEntry {
  timestamps: number[];
}

const stores = new Map<string, Map<string, WindowEntry>>();

function getStore(name: string): Map<string, WindowEntry> {
  let store = stores.get(name);
  if (!store) {
    store = new Map();
    stores.set(name, store);
  }
  return store;
}

const NAMED_TRUST_SUBNETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isValidCidrOrIp(entry: string): boolean {
  if (NAMED_TRUST_SUBNETS.has(entry.toLowerCase())) {
    return true;
  }
  if (net.isIP(entry) !== 0) {
    return true;
  }
  const slashIdx = entry.indexOf('/');
  if (slashIdx <= 0) return false;
  const ipPart = entry.slice(0, slashIdx);
  const prefixRaw = entry.slice(slashIdx + 1);
  if (!/^\d+$/.test(prefixRaw)) return false;
  const prefix = Number(prefixRaw);
  const ipVersion = net.isIP(ipPart);
  if (ipVersion === 4) {
    return prefix >= 1 && prefix <= 32;
  }
  if (ipVersion === 6) {
    return prefix >= 1 && prefix <= 128;
  }
  return false;
}

/**
 * Default proxy trust when TRUST_PROXY is not set: only peers on loopback (127.0.0.0/8, ::1) or
 * link-local (169.254.0.0/16, fe80::/10) addresses. The hosting platform's front-end proxy
 * connects from a link-local address (e.g. 169.254.169.126), and no internet client can open a
 * socket from those ranges, so a client-forged X-Forwarded-For entry is never believed: Express
 * walks X-Forwarded-For from the right, skipping trusted proxy hops, and uses the first address
 * that the trusted proxy itself appended.
 */
export const DEFAULT_TRUSTED_PROXY_SUBNETS = ['loopback', 'linklocal'];

/**
 * Resolves Express's `trust proxy` setting from `TRUST_PROXY`.
 * Unset → DEFAULT_TRUSTED_PROXY_SUBNETS. Set to "false" to disable proxy trust entirely, to a
 * hop count (1-5), or to a comma-separated list of proxy IPs/CIDRs.
 * Never permits `true` or catch-all CIDRs (`0.0.0.0/0`, `::/0`).
 */
export function resolveTrustProxyConfig(
  rawValue: string | undefined = process.env.TRUST_PROXY
): boolean | number | string[] {
  const raw = (rawValue ?? '').trim();
  if (!raw) return [...DEFAULT_TRUSTED_PROXY_SUBNETS];

  const lower = raw.toLowerCase();
  if (lower === 'false' || lower === '0' || lower === 'off' || lower === 'no') {
    return false;
  }

  if (lower === 'true' || lower === '*' || lower === 'all' || lower === 'any') {
    console.warn(
      '[SECURITY] Ignoring unsafe TRUST_PROXY wildcard value; defaulting trust proxy to false.'
    );
    return false;
  }

  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (Number.isInteger(hops) && hops >= 1 && hops <= 5) {
      return hops;
    }
    console.warn(
      `[SECURITY] Ignoring out-of-range TRUST_PROXY hop count "${raw}"; defaulting trust proxy to false.`
    );
    return false;
  }

  const entries = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (
    entries.length === 0 ||
    !entries.every(isValidCidrOrIp) ||
    entries.some((e) => /^(0\.0\.0\.0|::)\/0$/.test(e))
  ) {
    console.warn(
      `[SECURITY] Ignoring invalid or overly broad TRUST_PROXY value "${raw}"; defaulting trust proxy to false.`
    );
    return false;
  }

  return entries.map((e) =>
    NAMED_TRUST_SUBNETS.has(e.toLowerCase()) ? e.toLowerCase() : e
  );
}

export function normalizeIp(rawIp: string | undefined | null): string {
  let trimmed = String(rawIp || '').trim();
  if (!trimmed) return 'unknown';
  if (trimmed.startsWith('::ffff:')) {
    const mapped = trimmed.slice('::ffff:'.length);
    if (net.isIP(mapped) === 4) {
      trimmed = mapped;
    }
  }
  return net.isIP(trimmed) !== 0 ? trimmed : 'unknown';
}

export function getClientIp(req: Request): string {
  // Prefer Express's trusted-proxy-resolved IP (req.ip) so client-supplied
  // X-Forwarded-For entries cannot be used to spoof the client IP / bypass
  // rate limits. Only fall back to the forwarded header when req.ip is
  // unavailable (e.g. trust proxy disabled).
  const fromExpress = normalizeIp(req.ip);
  if (fromExpress !== 'unknown') {
    return fromExpress;
  }
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').pop()?.trim() || '';
  const normalizedForwarded = normalizeIp(forwarded);
  if (normalizedForwarded !== 'unknown') {
    return normalizedForwarded;
  }
  return normalizeIp(req.socket?.remoteAddress);
}

/**
 * The first four 16-bit groups of an IPv6 address (its /64 network), lower-case, unpadded.
 * Handles "::" compression and a dotted IPv4 tail (64:ff9b::192.0.2.1).
 */
function ipv6Slash64(ip: string): string | null {
  let text = ip.toLowerCase();
  const zone = text.indexOf('%');
  if (zone >= 0) text = text.slice(0, zone);
  const dotted = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  if (dotted) {
    const b = dotted[1].split('.').map(Number);
    text = `${text.slice(0, -dotted[1].length)}${((b[0] << 8) | b[1]).toString(16)}:${((b[2] << 8) | b[3]).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':');
}

/**
 * Client address for rate-limit and abuse-counter KEYS (never for logs). IPv4 stays as it is.
 * IPv6 is cut to its /64 network: a home line, phone or cloud server is normally handed a whole
 * /64 and can pick a fresh address from it for every request, which would otherwise give each
 * request its own empty budget.
 */
export function rateLimitIpKey(rawIp: string | undefined | null): string {
  const ip = normalizeIp(rawIp);
  if (net.isIP(ip) !== 6) return ip;
  const prefix = ipv6Slash64(ip);
  return prefix ? `${prefix}::/64` : ip;
}

export function getRateLimitClientIp(req: Request): string {
  return rateLimitIpKey(getClientIp(req));
}

function pruneOld(timestamps: number[], cutoff: number): number[] {
  let idx = 0;
  while (idx < timestamps.length && timestamps[idx] <= cutoff) {
    idx += 1;
  }
  return idx === 0 ? timestamps : timestamps.slice(idx);
}

export interface RateLimitStatus {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimitParams {
  bucket: string;
  key: string;
  windowMs: number;
  maxAttempts: number;
  increment?: boolean;
  /**
   * Also count this bucket in the database, so the limit holds across every server instance.
   * Default true. Pass false for limits that run on every request (the global API flood guard,
   * catalog reads): a database write per request would add load exactly when the site is busiest,
   * and those limits only need to slow one instance's traffic down.
   */
  shared?: boolean;
}

/** How long a shared check may take before the instance falls back to its own counters. */
export const SHARED_RATE_LIMIT_TIMEOUT_MS = 1500;
let lastSharedErrorLogAt = 0;

function logSharedFailure(bucket: string, err: unknown) {
  const now = Date.now();
  if (now - lastSharedErrorLogAt < 60_000) return;
  lastSharedErrorLogAt = now;
  const message = err instanceof Error ? err.message : String(err);
  console.warn(
    `[SECURITY] Shared rate limit unavailable (bucket ${bucket}): ${message}. Using this instance's own counters.`
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * This instance's own sliding-window counters (in memory). Synchronous and needs no database.
 * Used directly for unshared limits, and as the first (cheap) check for shared ones.
 */
export function consumeLocalRateLimit(params: RateLimitParams): RateLimitStatus {
  const now = Date.now();
  const cutoff = now - params.windowMs;
  const store = getStore(params.bucket);

  // Opportunistic cleanup when store grows
  if (store.size > 5000) {
    for (const [k, v] of store.entries()) {
      const kept = pruneOld(v.timestamps, cutoff);
      if (kept.length === 0) store.delete(k);
      else v.timestamps = kept;
    }
  }

  const existing = store.get(params.key);
  const recent = existing ? pruneOld(existing.timestamps, cutoff) : [];

  if (recent.length >= params.maxAttempts) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + params.windowMs - now) / 1000));
    store.set(params.key, { timestamps: recent });
    return {
      allowed: false,
      limit: params.maxAttempts,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  if (params.increment !== false) {
    recent.push(now);
  }
  store.set(params.key, { timestamps: recent });

  return {
    allowed: true,
    limit: params.maxAttempts,
    remaining: Math.max(0, params.maxAttempts - recent.length),
    retryAfterSeconds: 0,
  };
}

function popLocal(bucket: string, key: string): void {
  const entry = stores.get(bucket)?.get(key);
  if (entry && entry.timestamps.length > 0) {
    entry.timestamps.pop();
  }
}

/**
 * Counts one attempt against a limit (or only checks it, with increment: false).
 *
 * Shared limits (the default) are counted in the database, so every Cloud Run instance sees the
 * same count. This instance's own counters are checked first: they never exceed the shared count,
 * so when they already say "blocked" the database is not asked. If the database is slow or down,
 * the instance's own counters decide, which is how every limit worked before they were shared.
 */
export async function consumeRateLimit(params: RateLimitParams): Promise<RateLimitStatus> {
  const local = consumeLocalRateLimit(params);
  if (!local.allowed || params.shared === false || !isSharedRateLimitEnabled()) {
    return local;
  }

  const now = Date.now();
  try {
    if (params.increment === false) {
      const peek = await withTimeout(
        sharedPeek({ bucket: params.bucket, key: params.key, windowMs: params.windowMs, now }),
        SHARED_RATE_LIMIT_TIMEOUT_MS
      );
      const blocked = peek.count >= params.maxAttempts;
      return {
        allowed: !blocked,
        limit: params.maxAttempts,
        remaining: Math.max(0, params.maxAttempts - peek.count),
        retryAfterSeconds: blocked
          ? Math.max(1, Math.ceil(((peek.oldestMs ?? now) + params.windowMs - now) / 1000))
          : 0,
      };
    }

    const hit = await withTimeout(
      sharedHit({
        bucket: params.bucket,
        key: params.key,
        windowMs: params.windowMs,
        maxAttempts: params.maxAttempts,
        now,
      }),
      SHARED_RATE_LIMIT_TIMEOUT_MS
    );
    if (!hit.allowed) {
      // Blocked attempts are not counted, here or in the database.
      popLocal(params.bucket, params.key);
      return {
        allowed: false,
        limit: params.maxAttempts,
        remaining: 0,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil(((hit.oldestMs ?? now) + params.windowMs - now) / 1000)
        ),
      };
    }
    return {
      allowed: true,
      limit: params.maxAttempts,
      remaining: Math.max(0, params.maxAttempts - hit.count),
      retryAfterSeconds: 0,
    };
  } catch (err) {
    logSharedFailure(params.bucket, err);
    return local;
  }
}

function sharedBackground(bucket: string, op: () => Promise<void>): Promise<void> {
  if (!isSharedRateLimitEnabled()) return Promise.resolve();
  return withTimeout(op(), SHARED_RATE_LIMIT_TIMEOUT_MS).catch((err) => logSharedFailure(bucket, err));
}

/**
 * Gives back the most recent hit for a key (e.g. when a later check shows it shouldn't count).
 * The local counter changes at once; the returned promise settles when the shared one has too.
 */
export function refundRateLimit(bucket: string, key: string, opts: { shared?: boolean } = {}): Promise<void> {
  popLocal(bucket, key);
  if (opts.shared === false) return Promise.resolve();
  return sharedBackground(bucket, () => sharedRefund(bucket, key));
}

export function clearRateLimit(bucket: string, key: string, opts: { shared?: boolean } = {}): Promise<void> {
  const store = stores.get(bucket);
  if (store) {
    store.delete(key);
  }
  if (opts.shared === false) return Promise.resolve();
  return sharedBackground(bucket, () => sharedClear(bucket, key));
}

export function userAwareKey(req: Request): string {
  const ip = getRateLimitClientIp(req);
  const dbUser = (req as Request & { dbUser?: { id?: number } }).dbUser;
  if (dbUser?.id) {
    return `u:${dbUser.id}:${ip}`;
  }
  return `ip:${ip}`;
}

export function createRateLimiter(options: {
  bucket: string;
  windowMs: number;
  maxAttempts: number;
  keyFn?: (req: Request) => string;
  message?: string;
  onLimitReached?: (req: Request, status: RateLimitStatus) => void;
  /** See RateLimitParams.shared. Default true. */
  shared?: boolean;
}) {
  const respond = (req: Request, res: Response, next: NextFunction, status: RateLimitStatus) => {
    res.setHeader('RateLimit-Limit', String(status.limit));
    res.setHeader('RateLimit-Remaining', String(status.remaining));

    if (!status.allowed) {
      res.setHeader('Retry-After', String(status.retryAfterSeconds));
      if (options.onLimitReached) {
        try {
          options.onLimitReached(req, status);
        } catch (err) {
          console.error('Rate limit audit hook failed:', err);
        }
      }
      return res.status(429).json({
        error:
          options.message ||
          `Too many requests. Please wait ${status.retryAfterSeconds} seconds before trying again.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: status.retryAfterSeconds,
      });
    }

    next();
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const key = options.keyFn ? options.keyFn(req) : getRateLimitClientIp(req);
    const params: RateLimitParams = {
      bucket: options.bucket,
      key,
      windowMs: options.windowMs,
      maxAttempts: options.maxAttempts,
      increment: true,
      shared: options.shared,
    };

    // Unshared limits stay fully synchronous: no promise, no database.
    if (options.shared === false) {
      return respond(req, res, next, consumeLocalRateLimit(params));
    }

    consumeRateLimit(params).then(
      (status) => respond(req, res, next, status),
      (err) => next(err)
    );
  };
}
