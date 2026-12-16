import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getClientIp, getRateLimitClientIp } from './rateLimit.ts';
import { createAuditedRateLimiter, logAuditedAlert, logSecurityEvent } from '../helpers/securityAudit.ts';
import { decideCsrf, isCsrfExemptApiPath, isMutationMethod } from '../helpers/csrf.ts';
import { redactUrlForLog } from '../helpers/logRedaction.ts';
import {
  buildEnforcedCsp,
  buildReportOnlyCsp,
  inlineScriptsAllowed,
  paddleCspOrigins,
  realtimeOriginsFromEnv,
} from './contentSecurityPolicy.ts';
import { getPaddleConfig } from '../services/paddleConfig.ts';

const DANGEROUS_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const WAF_QUERY_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'path_traversal', regex: /(\.\.[/\\]|%2e%2e[%2f%5c])/i },
  { name: 'xss_script_tag', regex: /<\s*script\b|javascript\s*:/i },
  {
    name: 'sqli_probe',
    regex: /(\bunion\s+(?:all\s+)?select\b|\b(?:sleep|benchmark|pg_sleep)\s*\(|\binformation_schema\b|;\s*(?:drop|alter|truncate)\s+table\b)/i,
  },
];

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const protoHeader = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (protoHeader === 'https') return true;
  const sslHeader = String(req.headers['x-forwarded-ssl'] || '')
    .trim()
    .toLowerCase();
  return sslHeader === 'on';
}

function isLocalHostname(host: string): boolean {
  const clean = host.split(':')[0].trim().toLowerCase();
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '0.0.0.0' || clean === '::1';
}

export function enforceHttpsInProduction(req: Request, res: Response, next: NextFunction) {
  if (process.env.NODE_ENV !== 'production') return next();
  if (process.env.FORCE_HTTPS === 'false') return next();
  if (req.path === '/api/health') return next();

  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!rawHost || isLocalHostname(rawHost)) return next();
  if (isHttpsRequest(req)) return next();

  if (req.method === 'GET' || req.method === 'HEAD') {
    return res.redirect(301, `https://${rawHost}${req.originalUrl}`);
  }
  return res.status(426).json({
    error: 'HTTPS is required for API requests.',
    code: 'HTTPS_REQUIRED',
  });
}

const AI_STUDIO_PREVIEW_HOST_RE = /^ais-(?:dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i;

function isAiStudioHostedApp(req?: Request): boolean {
  const candidates: string[] = [];
  if (req) {
    const xfHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim();
    const host = String(req.headers.host || '')
      .split(',')[0]
      .trim();
    if (xfHost) candidates.push(xfHost.split(':')[0]);
    if (host) candidates.push(host.split(':')[0]);
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      candidates.push(new URL(appUrl).hostname);
    } catch {
      // Ignore malformed APP_URL
    }
  }
  return candidates.some((hostname) => AI_STUDIO_PREVIEW_HOST_RE.test(hostname));
}

/**
 * Origins allowed to frame the app (clickjacking protection). Always 'self'; extra embedders
 * (e.g. an AI Studio preview) via FRAME_ANCESTORS, and only as https origins or https
 * wildcard hosts. Anything else ('*', http:, javascript:, paths) is ignored.
 * When FRAME_ANCESTORS is unset and the app is served from an AI Studio Cloud Run preview
 * host (ais-dev-*.run.app / ais-pre-*.run.app), AI Studio embedders are allowed automatically.
 */
export function resolveFrameAncestors(
  raw: string | undefined = process.env.FRAME_ANCESTORS,
  req?: Request
): string[] {
  const extra: string[] = [];
  for (const part of String(raw || '').split(/[\s,]+/)) {
    const v = part.trim();
    if (!v) continue;
    if (/^https:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$/i.test(v) && !extra.includes(v.toLowerCase())) {
      extra.push(v.toLowerCase());
    }
  }
  if ((raw === undefined || raw.trim() === '') && isAiStudioHostedApp(req)) {
    for (const origin of ['https://aistudio.google.com', 'https://*.usercontent.goog']) {
      if (!extra.includes(origin)) extra.push(origin);
    }
  }
  return ["'self'", ...extra];
}

/**
 * API answers are personal (account, progress, payments), so by default no browser or shared
 * proxy may keep a copy, e.g. on a library computer after sign-out. A route that serves public
 * data can still set its own Cache-Control later, which replaces this one.
 */
export function apiNoStoreMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction) {
  let paymobOrigin = 'https://accept.paymob.com';
  const configuredPaymobBase = process.env.PAYMOB_BASE_URL?.trim();
  if (configuredPaymobBase) {
    try {
      paymobOrigin = new URL(configuredPaymobBase).origin;
    } catch {
      // Keep default Paymob origin
    }
  }
  const paymobOrigins = Array.from(
    new Set([
      paymobOrigin,
      'https://accept.paymob.com',
      'https://ksa.paymob.com',
      'https://uae.paymob.com',
      'https://oman.paymob.com',
    ])
  );
  // Paddle (USD checkout) only when it is configured; otherwise nothing changes.
  const paddleConfig = getPaddleConfig();
  const paddleEnvironment = paddleConfig.enabled ? paddleConfig.environment : null;
  const paddle = paddleCspOrigins(paddleEnvironment);
  const paymobPerm = [...paymobOrigins, ...paddle.frame].map((o) => `"${o}"`).join(' ');

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    `camera=(), microphone=(), geolocation=(), payment=(self ${paymobPerm})`
  );
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  // Isolates the window from cross-origin openers while keeping popups the app opens (Google
  // sign-in) able to report back.
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

  // Clickjacking: only this site (plus explicitly configured https embedders) may frame it.
  const frameAncestors = resolveFrameAncestors(process.env.FRAME_ANCESTORS, req);
  if (frameAncestors.length === 1) {
    // Legacy browsers; X-Frame-Options cannot list other origins, so it is omitted when the CSP
    // directive allows extra embedders (all current browsers enforce frame-ancestors).
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }

  // Keep HSTS strictly on HTTPS responses so local HTTP dev is unaffected
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Content Security Policy: see contentSecurityPolicy.ts for what each policy allows and why.
  const cspContext = {
    frameAncestors,
    paymobOrigins,
    allowInlineScripts: inlineScriptsAllowed(),
    realtimeOrigins: realtimeOriginsFromEnv(),
    paddle,
  };
  res.setHeader('Content-Security-Policy', buildEnforcedCsp(cspContext));
  if (process.env.NODE_ENV !== 'development') {
    res.setHeader('Content-Security-Policy-Report-Only', buildReportOnlyCsp(cspContext));
  }

  next();
}

function getAllowedCorsOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  const extra = process.env.CORS_ALLOWED_ORIGIN?.trim();
  if (extra) {
    for (const part of extra.split(',')) {
      const trimmed = part.trim();
      if (!trimmed || trimmed === '*') continue;
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        // Ignore invalid origin entry
      }
    }
  }

  return allowed;
}

export function corsPolicyMiddleware(req: Request, res: Response, next: NextFunction) {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return next();

  const allowedOrigins = getAllowedCorsOrigins(req);
  const isAllowed = allowedOrigins.has(origin);

  if (isAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-CSRF-Token'
    );
  }

  if (req.method === 'OPTIONS') {
    if (!isAllowed) {
      return res.status(403).json({ error: 'Cross-origin request blocked by CORS policy.' });
    }
    return res.status(204).end();
  }

  next();
}

export function csrfProtectionMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!isMutationMethod(req.method)) return next();
  // Server-to-server webhooks/callbacks verify signatures instead of cookies.
  if (isCsrfExemptApiPath(req.path)) return next();

  const allowedOrigins = getAllowedCorsOrigins(req);
  const decision = decideCsrf(req, (origin) => allowedOrigins.has(origin));
  if (decision.ok) return next();

  // One audit row per network and reason every 10 minutes: enough to spot an attack or a
  // client that lost its token, without flooding the log.
  logAuditedAlert(`csrf:${decision.reason}:${getClientIp(req)}`, 10 * 60_000, {
    eventType: 'CSRF_BLOCKED',
    severity: 'warning',
    req,
    endpoint: req.originalUrl || req.path,
    details: {
      method: req.method,
      reason: decision.reason,
      origin: typeof req.headers.origin === 'string' ? req.headers.origin.slice(0, 200) : null,
    },
  });
  return res.status(403).json({ error: decision.error, code: 'CSRF_FAILED' });
}

function hasDangerousKeyOrNullByte(value: unknown, depth = 0): string | null {
  if (depth > 10 || value === null || value === undefined) return null;

  if (typeof value === 'string') {
    if (value.includes('\0')) return 'null_byte';
    return null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length && i < 200; i += 1) {
      const found = hasDangerousKeyOrNullByte(value[i], depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (typeof value === 'object') {
    const keys = Object.getOwnPropertyNames(value);
    for (const key of keys) {
      if (DANGEROUS_PROTO_KEYS.has(key)) {
        return `prototype_pollution:${key}`;
      }
      const nested = (value as Record<string, unknown>)[key];
      const found = hasDangerousKeyOrNullByte(nested, depth + 1);
      if (found) return found;
    }
  }

  return null;
}

function findWafQueryMatch(value: unknown, depth = 0): string | null {
  if (depth > 5 || value === null || value === undefined) return null;
  if (typeof value === 'string') {
    if (value.includes('\0')) return 'null_byte';
    for (const pat of WAF_QUERY_PATTERNS) {
      if (pat.regex.test(value)) return pat.name;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 50)) {
      const hit = findWafQueryMatch(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (DANGEROUS_PROTO_KEYS.has(key)) return `prototype_pollution:${key}`;
      const hit = findWafQueryMatch((value as Record<string, unknown>)[key], depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

export function wafGuardMiddleware(req: Request, res: Response, next: NextFunction) {
  const rawUrl = req.originalUrl || req.url || '';
  if (rawUrl.length > 4096) {
    void logSecurityEvent({
      eventType: 'WAF_BLOCKED_REQUEST',
      severity: 'warning',
      req,
      endpoint: req.path,
      details: { reason: 'oversized_url', length: rawUrl.length },
    });
    return res.status(414).json({ error: 'Request URI too long.' });
  }

  if (rawUrl.includes('\0') || rawUrl.toLowerCase().includes('%00')) {
    void logSecurityEvent({
      eventType: 'WAF_BLOCKED_REQUEST',
      severity: 'alert',
      req,
      endpoint: req.path,
      details: { reason: 'null_byte_in_url' },
    });
    return res.status(400).json({ error: 'Malformed request path.' });
  }

  // Inspect decoded path + query parameters for traversal, script injection, and SQLi probes
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    decodedPath = req.path;
  }
  const pathHit = findWafQueryMatch(decodedPath);
  if (pathHit) {
    void logSecurityEvent({
      eventType: 'WAF_BLOCKED_REQUEST',
      severity: 'alert',
      req,
      endpoint: req.path,
      details: { reason: pathHit, target: 'path', ip: getClientIp(req) },
    });
    return res.status(403).json({
      error: 'Request blocked by application security firewall.',
      code: 'WAF_BLOCKED',
    });
  }

  const queryHit = findWafQueryMatch(req.query);
  if (queryHit) {
    void logSecurityEvent({
      eventType: 'WAF_BLOCKED_REQUEST',
      severity: 'alert',
      req,
      endpoint: req.path,
      details: { reason: queryHit, target: 'query', ip: getClientIp(req) },
    });
    return res.status(403).json({
      error: 'Request blocked by application security firewall.',
      code: 'WAF_BLOCKED',
    });
  }

  // Inspect JSON bodies for prototype-pollution keys and null bytes
  if (req.body && typeof req.body === 'object') {
    const bodyViolation = hasDangerousKeyOrNullByte(req.body);
    if (bodyViolation) {
      void logSecurityEvent({
        eventType: 'WAF_BLOCKED_REQUEST',
        severity: 'alert',
        req,
        endpoint: req.path,
        details: { reason: bodyViolation, target: 'body', ip: getClientIp(req) },
      });
      return res.status(400).json({
        error: 'Request payload contains disallowed property keys or invalid bytes.',
        code: 'WAF_BLOCKED',
      });
    }
  }

  next();
}

// The global API limiter runs before authentication, so it used to key on IP alone: a class on
// one school Wi-Fi or carrier-NAT IP shared 240 requests a minute (~60 students opening the app).
// Now each browser session gets its own budget, and the network as a whole gets a larger one.
// A forged or random session cookie only moves a client into another per-client bucket; the
// per-network cap still bounds what one IP can send.
export const GLOBAL_API_PER_CLIENT_PER_MIN = 240;
export const GLOBAL_API_PER_NETWORK_PER_MIN = 3000;
const GLOBAL_API_MESSAGE =
  'Too many requests detected from your connection. Please slow down and try again shortly.';

function sessionCookieValue(req: Request): string {
  const header = req.headers.cookie;
  if (!header) return '';
  const m = /(?:^|;\s*)satly_session=([^;]+)/.exec(header);
  return m ? m[1].trim() : '';
}

export function globalApiClientKey(req: Request): string {
  const ip = getRateLimitClientIp(req);
  const raw = sessionCookieValue(req);
  if (raw.length >= 32) {
    const digest = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
    return `s:${digest}:${ip}`;
  }
  return `ip:${ip}`;
}

const globalApiPerClientLimiter = createAuditedRateLimiter({
  bucket: 'global-api-ddos',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60 * 1000,
  maxAttempts: GLOBAL_API_PER_CLIENT_PER_MIN,
  message: GLOBAL_API_MESSAGE,
  keyFn: globalApiClientKey,
});

const globalApiPerNetworkLimiter = createAuditedRateLimiter({
  bucket: 'global-api-ddos-network',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60 * 1000,
  maxAttempts: GLOBAL_API_PER_NETWORK_PER_MIN,
  message: GLOBAL_API_MESSAGE,
  keyFn: (req) => `ip:${getRateLimitClientIp(req)}`,
});

export function globalApiDdosLimiter(req: Request, res: Response, next: NextFunction) {
  globalApiPerNetworkLimiter(req, res, (err?: unknown) => {
    if (err) return next(err);
    return globalApiPerClientLimiter(req, res, next);
  });
}

export function apiErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.headersSent) {
    return next(err);
  }

  const errObj = err as { type?: string; status?: number; message?: string };
  if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && errObj?.status === 400)) {
    return res.status(400).json({ error: 'Malformed JSON request payload.' });
  }

  if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
    return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  console.error(`[API_ERROR] ${req.method} ${redactUrlForLog(req.originalUrl)}:`, err);

  void logSecurityEvent({
    eventType: 'SERVER_ERROR',
    severity: 'alert',
    req,
    endpoint: req.originalUrl || req.path,
    details: {
      method: req.method,
      message: message.slice(0, 300),
    },
  });

  return res.status(500).json({
    error: 'An unexpected internal server error occurred. Our team has been notified.',
  });
}

let processMonitoringRegistered = false;

export function registerProcessErrorMonitoring() {
  if (processMonitoringRegistered) return;
  processMonitoringRegistered = true;

  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    console.error('[PROCESS_UNHANDLED_REJECTION]', reason);
    void logSecurityEvent({
      eventType: 'SERVER_UNHANDLED_REJECTION',
      severity: 'alert',
      endpoint: 'process/unhandledRejection',
      details: { message: msg.slice(0, 300) },
    });
  });

  process.on('uncaughtExceptionMonitor', (error) => {
    console.error('[PROCESS_UNCAUGHT_EXCEPTION]', error);
    void logSecurityEvent({
      eventType: 'SERVER_UNCAUGHT_EXCEPTION',
      severity: 'alert',
      endpoint: 'process/uncaughtException',
      details: { message: (error?.message || 'Unknown error').slice(0, 300) },
    });
  });
}
