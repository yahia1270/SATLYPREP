import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';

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

export function consumeRateLimit(params: {
  bucket: string;
  key: string;
  windowMs: number;
  maxAttempts: number;
  increment?: boolean;
}): RateLimitStatus {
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

/** Gives back the most recent hit for a key (e.g. when a later check shows it shouldn't count). */
export function refundRateLimit(bucket: string, key: string): void {
  const entry = stores.get(bucket)?.get(key);
  if (entry && entry.timestamps.length > 0) {
    entry.timestamps.pop();
  }
}

export function clearRateLimit(bucket: string, key: string): void {
  const store = stores.get(bucket);
  if (store) {
    store.delete(key);
  }
}

export function userAwareKey(req: Request): string {
  const ip = getClientIp(req);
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
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = options.keyFn ? options.keyFn(req) : getClientIp(req);
    const status = consumeRateLimit({
      bucket: options.bucket,
      key,
      windowMs: options.windowMs,
      maxAttempts: options.maxAttempts,
      increment: true,
    });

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
}
