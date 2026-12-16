import express, { type Request, type Response, type Router } from 'express';
import { logAuditedAlert } from '../helpers/securityAudit.ts';

/**
 * Content Security Policy (CSP): which scripts, frames and connections a SatlyPrep page may use.
 *
 * Two policies are sent:
 *  - Content-Security-Policy (enforced). Inline <script> blocks and inline event handlers are no
 *    longer allowed in production, so injected HTML cannot run script. The one inline script the
 *    app had (the dark-mode switch in index.html) now lives in /theme-init.js. 'unsafe-eval' is
 *    still allowed here because third-party code on the page (the Desmos calculator, Google
 *    sign-in) may need it, and breaking the calculator or sign-in would be worse.
 *  - Content-Security-Policy-Report-Only (the stricter target). It also drops 'unsafe-eval' and
 *    limits connections and fonts to the services the app really uses. Browsers only report what
 *    it would block (to /api/csp-report, logged as CSP_VIOLATION); nothing breaks. Once the log
 *    shows no reports from real pages, this policy can become the enforced one.
 *
 * CSP_ALLOW_INLINE_SCRIPTS=true puts 'unsafe-inline' back into the enforced policy, as an
 * emergency switch if something on the live site turns out to need inline script.
 * Development (`npm run dev`, Vite) always allows inline script: Vite's hot reload injects it.
 */

export const CSP_REPORT_PATH = '/api/csp-report';

const GOOGLE_SIGN_IN_SCRIPT_HOSTS = [
  'https://apis.google.com',
  'https://www.gstatic.com',
  'https://*.firebaseapp.com',
  'https://www.google.com',
];
const TURNSTILE = 'https://challenges.cloudflare.com';
const DESMOS = 'https://www.desmos.com';
const VIDEO_EMBEDS = [
  'https://www.youtube.com',
  'https://www.youtube-nocookie.com',
  'https://player.vimeo.com',
  'https://www.loom.com',
];

export interface CspContext {
  /** frame-ancestors sources, always starting with 'self'. */
  frameAncestors: string[];
  /** Paymob checkout origins (form posts and the payment iframe). */
  paymobOrigins: string[];
  /** Whether the enforced policy may allow inline <script> (dev server, or the emergency switch). */
  allowInlineScripts: boolean;
  /** Neon realtime origins the browser opens (https and wss), from NEON_REALTIME_URL. */
  realtimeOrigins: string[];
  /** Paddle.js and its checkout overlay; empty unless the Paddle USD checkout is configured. */
  paddle?: PaddleCspOrigins;
}

export interface PaddleCspOrigins {
  script: string[];
  frame: string[];
  connect: string[];
}

/** Origins Paddle.js loads from, frames and calls, for the configured environment. */
export function paddleCspOrigins(environment: 'sandbox' | 'production' | null): PaddleCspOrigins {
  if (!environment) return { script: [], frame: [], connect: [] };
  const sandbox = environment === 'sandbox';
  return {
    script: ['https://cdn.paddle.com'],
    frame: [sandbox ? 'https://sandbox-buy.paddle.com' : 'https://buy.paddle.com'],
    connect: sandbox
      ? ['https://sandbox-checkout-service.paddle.com', 'https://sandbox-buy.paddle.com', 'https://cdn.paddle.com']
      : ['https://checkout-service.paddle.com', 'https://buy.paddle.com', 'https://cdn.paddle.com'],
  };
}

function scriptSrc(opts: { inline: boolean; evalAllowed: boolean; extra?: string[] }): string {
  return [
    'script-src',
    "'self'",
    ...(opts.inline ? ["'unsafe-inline'"] : []),
    ...(opts.evalAllowed ? ["'unsafe-eval'"] : []),
    'blob:',
    ...GOOGLE_SIGN_IN_SCRIPT_HOSTS,
    TURNSTILE,
    DESMOS,
    ...(opts.extra ?? []),
  ].join(' ');
}

function sharedDirectives(ctx: CspContext): string[] {
  const paymob = ctx.paymobOrigins.join(' ');
  return [
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    `frame-ancestors ${ctx.frameAncestors.join(' ')}`,
    `form-action 'self' ${paymob}`,
    [
      "frame-src 'self'",
      paymob,
      'https://*.firebaseapp.com https://accounts.google.com',
      TURNSTILE,
      'https://www.google.com https://apis.google.com',
      DESMOS,
      ...VIDEO_EMBEDS,
      ...(ctx.paddle?.frame ?? []),
    ].join(' '),
    `report-uri ${CSP_REPORT_PATH}`,
  ];
}

/** The enforced policy. */
export function buildEnforcedCsp(ctx: CspContext): string {
  return [
    "default-src 'self'",
    scriptSrc({ inline: ctx.allowInlineScripts, evalAllowed: true, extra: ctx.paddle?.script }),
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ${DESMOS}`,
    `font-src 'self' data: https://fonts.gstatic.com ${DESMOS}`,
    "connect-src 'self' https: wss:",
    ...sharedDirectives(ctx),
  ].join('; ');
}

/** The stricter policy browsers only report on. */
export function buildReportOnlyCsp(ctx: CspContext): string {
  const connect = [
    "connect-src 'self'",
    // Firebase Auth, Firestore, Storage, signed media uploads (storage.googleapis.com)
    'https://*.googleapis.com',
    'https://*.firebaseapp.com',
    'https://www.google.com',
    TURNSTILE,
    DESMOS,
    ...ctx.realtimeOrigins,
    ...(ctx.paddle?.connect ?? []),
  ].join(' ');
  return [
    "default-src 'self'",
    scriptSrc({ inline: false, evalAllowed: false, extra: ctx.paddle?.script }),
    `style-src 'self' 'unsafe-inline' ${DESMOS}`,
    `font-src 'self' data: ${DESMOS}`,
    connect,
    ...sharedDirectives(ctx),
  ].join('; ');
}

/** https and wss origins for the Neon realtime URL the browser connects to, if one is set. */
export function realtimeOriginsFromEnv(raw: string | undefined = process.env.NEON_REALTIME_URL): string[] {
  const value = String(raw || '').trim();
  if (!value) return [];
  try {
    const url = new URL(value);
    if (!['https:', 'wss:'].includes(url.protocol)) return [];
    return [`https://${url.host}`, `wss://${url.host}`];
  } catch {
    return [];
  }
}

export function inlineScriptsAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'development' || String(env.CSP_ALLOW_INLINE_SCRIPTS || '').toLowerCase() === 'true';
}

// ---------------------------------------------------------------------------------------------
// Violation reports
// ---------------------------------------------------------------------------------------------

export interface CspViolation {
  disposition: 'enforce' | 'report';
  directive: string;
  blocked: string;
  page: string;
  sourceFile: string;
  line: number | null;
}

function str(v: unknown, max = 300): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

/** Keep the origin (or keyword like "inline"/"eval") of a URL: no paths, queries or tokens. */
export function originOnly(raw: string): string {
  const v = raw.trim();
  if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) return v.slice(0, 40); // inline, eval, self, data, blob...
  try {
    const u = new URL(v);
    if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'wss:' || u.protocol === 'ws:') {
      return u.origin;
    }
    return u.protocol.replace(/:$/, '');
  } catch {
    return v.split(/[/?#]/)[0].slice(0, 40);
  }
}

function pathOnly(raw: string): string {
  try {
    return new URL(raw).pathname.slice(0, 120);
  } catch {
    return '';
  }
}

/**
 * Reads both report formats: the classic `{"csp-report": {...}}` body (report-uri) and the
 * Reporting API array of `{type: "csp-violation", body: {...}}`.
 */
export function parseCspReports(payload: unknown): CspViolation[] {
  const items: Record<string, unknown>[] = [];
  if (Array.isArray(payload)) {
    for (const entry of payload.slice(0, 20)) {
      if (entry && typeof entry === 'object' && (entry as { type?: unknown }).type === 'csp-violation') {
        const body = (entry as { body?: unknown }).body;
        if (body && typeof body === 'object') items.push(body as Record<string, unknown>);
      }
    }
  } else if (payload && typeof payload === 'object') {
    const classic = (payload as Record<string, unknown>)['csp-report'];
    if (classic && typeof classic === 'object') items.push(classic as Record<string, unknown>);
  }

  return items.map((r) => {
    const directive =
      str(r['effective-directive'] ?? r.effectiveDirective, 60) ||
      str(r['violated-directive'] ?? r.violatedDirective, 60).split(' ')[0];
    const disposition = str(r.disposition, 10) === 'report' ? 'report' : 'enforce';
    const lineRaw = r['line-number'] ?? r.lineNumber;
    return {
      disposition,
      directive: directive || 'unknown',
      blocked: originOnly(str(r['blocked-uri'] ?? r.blockedURL)),
      page: pathOnly(str(r['document-uri'] ?? r.documentURL)),
      sourceFile: originOnly(str(r['source-file'] ?? r.sourceFile)),
      line: typeof lineRaw === 'number' && Number.isFinite(lineRaw) ? lineRaw : null,
    };
  });
}

const REPORT_CONTENT_TYPES = ['application/csp-report', 'application/reports+json', 'application/json'];

/** POST /api/csp-report: logs each distinct violation at most once an hour per instance. */
export function createCspReportRouter(): Router {
  const router = express.Router();
  router.post(
    CSP_REPORT_PATH,
    express.json({ type: REPORT_CONTENT_TYPES, limit: '32kb' }),
    (req: Request, res: Response) => {
      const violations = parseCspReports(req.body);
      for (const v of violations.slice(0, 5)) {
        logAuditedAlert(`csp:${v.disposition}:${v.directive}:${v.blocked}`, 60 * 60_000, {
          eventType: 'CSP_VIOLATION',
          // Enforced blocks may mean a broken feature; report-only ones are information.
          severity: v.disposition === 'enforce' ? 'warning' : 'info',
          req,
          endpoint: CSP_REPORT_PATH,
          details: { ...v },
        });
      }
      res.status(204).end();
    }
  );
  return router;
}
