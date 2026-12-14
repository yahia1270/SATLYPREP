import type { Request } from 'express';
import { SATLY_CSRF_COOKIE, SATLY_SESSION_COOKIE, parseCookies, timingSafeCsrfMatch } from './sessions.ts';

/**
 * Cross-site request forgery (CSRF) rules shared by the /api middleware and requireAuth.
 *
 * The session cookie is SameSite=None on https (so the app also works inside an AI Studio
 * preview frame), which means a browser attaches it to requests that other sites start. These
 * checks are what stop another site from acting as a signed-in student:
 *
 *   1. A state-changing request whose Origin (or, without one, Referer) names another site is
 *      refused, signed in or not.
 *   2. With neither header, it must carry X-Requested-With: XMLHttpRequest, which a page on
 *      another site cannot add without passing the CORS preflight.
 *   3. A request that relies on the session cookie (no Bearer token) must also echo the
 *      satly_csrf cookie in the X-CSRF-Token header. This used to be skipped whenever the
 *      satly_csrf cookie was missing; it is now always required.
 *
 * Requests with a Bearer token are not forgeable by another site (browsers never attach one by
 * themselves), so rules 2 and 3 do not apply to them; rule 1 still does.
 */

export const CSRF_MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function isMutationMethod(method: string): boolean {
  return CSRF_MUTATION_METHODS.has(String(method || '').toUpperCase());
}

/** Paths under /api that machines (not browsers) post to and that verify themselves. */
export function isCsrfExemptApiPath(pathUnderApi: string): boolean {
  return (
    pathUnderApi.startsWith('/webhooks/') ||
    // Legacy Paymob server-to-server callback: verified by Paymob's HMAC.
    pathUnderApi === '/account/billing/paymob/callback' ||
    // Browsers send CSP violation reports without our headers; the handler only logs them.
    pathUnderApi === '/csp-report'
  );
}

export type RequestOriginVerdict = 'trusted' | 'untrusted' | 'malformed' | 'absent';

/**
 * Where the request says it came from. Origin wins; Referer is only read when Origin is absent.
 * `isAllowed` decides whether an origin (scheme://host[:port]) belongs to this site.
 */
export function classifyRequestOrigin(
  req: Pick<Request, 'headers'>,
  isAllowed: (origin: string) => boolean
): RequestOriginVerdict {
  const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const rawReferer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  const raw = rawOrigin || rawReferer;
  if (!raw) return 'absent';
  // "null" comes from sandboxed frames, data: URLs and some redirects: never this site.
  if (raw === 'null') return 'malformed';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'malformed';
    return isAllowed(url.origin) ? 'trusted' : 'untrusted';
  } catch {
    return 'malformed';
  }
}

export function hasXRequestedWith(req: Pick<Request, 'headers'>): boolean {
  return String(req.headers['x-requested-with'] || '').trim().toLowerCase() === 'xmlhttprequest';
}

export function hasBearerToken(req: Pick<Request, 'headers'>): boolean {
  const authHeader = String(req.headers.authorization || '').trim();
  return authHeader.startsWith('Bearer ') && authHeader.length > 'Bearer '.length;
}

/** Double-submit check: the satly_csrf cookie must exist and match the X-CSRF-Token header. */
export function hasValidCsrfToken(req: Pick<Request, 'headers'>, cookies?: Record<string, string>): boolean {
  const jar = cookies ?? parseCookies(req.headers.cookie);
  const cookieToken = jar[SATLY_CSRF_COOKIE];
  const headerToken = String(req.headers['x-csrf-token'] || '');
  return timingSafeCsrfMatch(cookieToken, headerToken);
}

export type CsrfDecision =
  | { ok: true }
  | {
      ok: false;
      reason: 'cross_site_origin' | 'malformed_origin' | 'no_origin_or_header' | 'missing_or_wrong_token';
      error: string;
    };

/** The full decision for one state-changing /api request (rules 1 to 3 above). */
export function decideCsrf(
  req: Pick<Request, 'headers' | 'method'>,
  isAllowedOrigin: (origin: string) => boolean
): CsrfDecision {
  if (!isMutationMethod(req.method)) return { ok: true };

  const verdict = classifyRequestOrigin(req, isAllowedOrigin);
  if (verdict === 'untrusted') {
    return { ok: false, reason: 'cross_site_origin', error: 'Cross-origin request rejected by CSRF protection.' };
  }
  if (verdict === 'malformed') {
    return { ok: false, reason: 'malformed_origin', error: 'Malformed Origin or Referer header.' };
  }

  if (hasBearerToken(req)) return { ok: true };

  if (verdict === 'absent' && !hasXRequestedWith(req)) {
    return {
      ok: false,
      reason: 'no_origin_or_header',
      error: 'Missing trusted Origin, Referer, or CSRF request header.',
    };
  }

  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SATLY_SESSION_COOKIE] && !hasValidCsrfToken(req, cookies)) {
    return { ok: false, reason: 'missing_or_wrong_token', error: 'Invalid or missing CSRF token.' };
  }

  return { ok: true };
}
