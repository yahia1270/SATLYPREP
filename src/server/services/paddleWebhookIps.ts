import net from 'net';
import type { FetchLike } from './paddleApi.ts';
import { PADDLE_API_BASE, type PaddleEnvironment } from './paddleConfig.ts';

/**
 * Paddle sends webhooks only from a published set of IP addresses. The list is read from Paddle's
 * own endpoint (GET {api}/ips, `data.ipv4_cidrs`) and never hard-coded, because Paddle can change
 * it: https://api.paddle.com/ips for live, https://sandbox-api.paddle.com/ips for sandbox.
 *
 * The list is cached for an hour. When a refresh fails the last good list keeps being used; when
 * there has never been a good list, deliveries are refused (Paddle retries them later).
 */

const REFRESH_MS = 60 * 60_000;
/** After a failed fetch, wait this long before trying Paddle again. */
const RETRY_MS = 60_000;

interface CacheEntry {
  cidrs: string[];
  fetchedAt: number;
}

const cache = new Map<PaddleEnvironment, CacheEntry>();
const lastFailure = new Map<PaddleEnvironment, number>();
const inflight = new Map<PaddleEnvironment, Promise<string[] | null>>();

export function clearPaddleIpCacheForTest(): void {
  cache.clear();
  lastFailure.clear();
  inflight.clear();
}

/** Keeps only well-formed IPv4 CIDRs ("a.b.c.d/n"). */
export function parsePaddleIpsResponse(body: unknown): string[] {
  const data = body && typeof body === 'object' ? (body as Record<string, unknown>).data : null;
  const list = data && typeof data === 'object' ? (data as Record<string, unknown>).ipv4_cidrs : null;
  if (!Array.isArray(list)) return [];
  return list.filter((c): c is string => {
    if (typeof c !== 'string') return false;
    const [ip, bits] = c.split('/');
    return net.isIPv4(ip) && /^\d{1,2}$/.test(bits ?? '') && Number(bits) <= 32;
  });
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0);
}

/** True when `ip` (IPv4, or IPv4-mapped IPv6) is inside one of the CIDRs. */
export function ipInCidrs(ip: string, cidrs: string[]): boolean {
  const addr = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (!net.isIPv4(addr)) return false;
  const value = ipv4ToInt(addr);
  return cidrs.some((cidr) => {
    const [base, bitsText] = cidr.split('/');
    const bits = Number(bitsText);
    if (!net.isIPv4(base) || !(bits >= 0 && bits <= 32)) return false;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
}

async function fetchPaddleIps(environment: PaddleEnvironment, fetchImpl: FetchLike): Promise<string[] | null> {
  try {
    const resp = await fetchImpl(`${PADDLE_API_BASE[environment]}/ips`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const cidrs = parsePaddleIpsResponse(await resp.json());
    if (cidrs.length === 0) throw new Error('no ipv4_cidrs');
    cache.set(environment, { cidrs, fetchedAt: Date.now() });
    return cidrs;
  } catch (error) {
    lastFailure.set(environment, Date.now());
    console.error(`[PADDLE] Could not refresh webhook IPs (${environment}): ${(error as Error)?.message}`);
    return null;
  }
}

/** Paddle's current webhook CIDRs for the environment, or null when none could ever be read. */
export async function getPaddleWebhookCidrs(
  environment: PaddleEnvironment,
  fetchImpl: FetchLike = fetch
): Promise<string[] | null> {
  const hit = cache.get(environment);
  const now = Date.now();
  if (hit && now - hit.fetchedAt < REFRESH_MS) return hit.cidrs;
  const failedAt = lastFailure.get(environment);
  if (failedAt && now - failedAt < RETRY_MS) return hit?.cidrs ?? null;
  let pending = inflight.get(environment);
  if (!pending) {
    pending = fetchPaddleIps(environment, fetchImpl).finally(() => inflight.delete(environment));
    inflight.set(environment, pending);
  }
  const fresh = await pending;
  return fresh ?? hit?.cidrs ?? null;
}

export type PaddleIpCheck = 'allowed' | 'denied' | 'unavailable';

export async function checkPaddleWebhookIp(
  environment: PaddleEnvironment,
  ip: string,
  fetchImpl: FetchLike = fetch
): Promise<PaddleIpCheck> {
  const cidrs = await getPaddleWebhookCidrs(environment, fetchImpl);
  if (!cidrs) return 'unavailable';
  return ipInCidrs(ip, cidrs) ? 'allowed' : 'denied';
}
