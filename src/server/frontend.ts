import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { hashRouteForPath, isKnownPagePath } from '../lib/siteRoutes.ts';
import { MAINTENANCE_PAGE_HTML, MAINTENANCE_RETRY_SECONDS } from './maintenancePage.ts';
import { legalDocForPath, renderLegalPageHtml } from './legalPages.tsx';

export type ServerMode = 'development' | 'production';

/**
 * Decides whether this process may run the Vite development server.
 *
 * Production is the default. Development mode requires BOTH the explicit `--dev` CLI flag
 * (only set by `npm run dev`) AND NODE_ENV not being "production". A NODE_ENV value read from a
 * copied .env file therefore can never switch a deployed `npm start` into dev mode, which would
 * expose raw repository files (question-bank CSVs, server source) through Vite.
 */
export function resolveServerMode(
  argv: readonly string[],
  env: NodeJS.ProcessEnv | Record<string, string | undefined>
): ServerMode {
  const wantsDev = argv.includes('--dev');
  if (wantsDev && env.NODE_ENV !== 'production') return 'development';
  return 'production';
}

// Top-level directories that hold internal data, tooling, docs or server code.
// None of them is ever needed by the browser.
const PROTECTED_DIRS = [
  'data',
  'question-bank-audit',
  'docs',
  'migrations',
  'scripts',
  'e2e',
  'drizzle',
  'coverage',
  'build',
];

// Server-only source trees. The SPA never imports these (verified by grep), so they can be
// blocked even when the Vite dev server is serving the rest of /src.
const PROTECTED_SOURCE_DIRS = ['src/server', 'src/db', 'src/middleware'];

const PROTECTED_FILES = new Set([
  'package.json',
  'package-lock.json',
  'bun.lock',
  'tsconfig.json',
  'vite.config.ts',
  'server.ts',
  'neon.ts',
  'metadata.json',
  // firebase-applet-config.json is intentionally NOT listed: it is the public Firebase web config,
  // imported by src/lib/firebase.ts (fetched by Vite in dev, bundled into JS in production).
  'storage.rules',
  'src/lib/firebase-admin.ts',
]);

// Extensions that never belong to the public site (data dumps, DB files, keys, archives, binaries).
const PROTECTED_EXTENSIONS = /\.(csv|tsv|sql|sqlite|db|dump|bak|backup|log|pem|key|crt|p12|pfx|env|exe|zip|tar|gz|7z|py|pdf)$/i;

function normalizeRequestPath(rawPath: string): string | null {
  let decoded = rawPath;
  // Decode repeatedly so %252e-style double encoding cannot hide a protected segment.
  for (let i = 0; i < 3; i += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      return null;
    }
  }
  if (decoded.includes('\0')) return null;
  const segments: string[] = [];
  for (const seg of decoded.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      segments.pop();
      continue;
    }
    segments.push(seg);
  }
  return segments.join('/');
}

/**
 * True when a request path points at a file that must never be served to browsers.
 * In development mode, client source under /src (outside the server-only trees) stays reachable
 * because the Vite dev server needs it; in production everything under /src is blocked.
 */
export function isProtectedPath(rawPath: string, mode: ServerMode): boolean {
  const p = normalizeRequestPath(rawPath);
  if (p === null) return true;
  if (!p) return false;
  const lower = p.toLowerCase();
  const segments = lower.split('/');

  // The Vite dev server serves pre-bundled deps (/node_modules/.vite/deps/…) and package assets
  // such as fonts from /node_modules; production never serves node_modules.
  const isNodeModules = segments[0] === 'node_modules';
  if (isNodeModules) return mode === 'production';

  // Dotfiles / dot-directories (.env, .git, .neon, .DS_Store …)
  if (segments.some((s) => s.startsWith('.'))) return true;
  if (PROTECTED_FILES.has(lower)) return true;
  if (PROTECTED_DIRS.some((d) => lower === d || lower.startsWith(`${d}/`))) return true;
  if (PROTECTED_SOURCE_DIRS.some((d) => lower === d || lower.startsWith(`${d}/`))) return true;
  if (PROTECTED_EXTENSIONS.test(lower)) return true;
  if (/\.test\.(ts|tsx|js)$/.test(lower)) return true;
  if (/^cloud-sql-proxy/.test(lower)) return true;

  if (mode === 'production') {
    if (lower === 'src' || lower.startsWith('src/')) return true;
    // No raw TypeScript or source maps are ever served by the production build.
    if (/\.(ts|tsx|map)$/.test(lower)) return true;
  }
  return false;
}

export function createProtectedFileGuard(mode: ServerMode) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (isProtectedPath(req.path, mode)) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).type('text/plain').send('Not found');
    }
    return next();
  };
}

/** A Paddle transaction id (Paddle's payment links add it as ?_ptxn=txn_...). */
const PADDLE_TXN_ID = /^txn_[a-z0-9]{10,64}$/i;

/**
 * Where a typed screen path redirects. Only Paddle's own `_ptxn` parameter is carried over, so a
 * Paddle payment link (satlyprep.ai.studio/subscribe?_ptxn=txn_...) still opens its checkout on
 * the Subscribe screen. Anything else in the query is dropped.
 */
export function typedRouteRedirectTarget(route: string, query: Record<string, unknown>): string {
  const ptxn = typeof query._ptxn === 'string' ? query._ptxn : '';
  if (route === 'subscribe' && PADDLE_TXN_ID.test(ptxn)) return `/?_ptxn=${ptxn}#${route}`;
  return `/#${route}`;
}

/**
 * Serves the built SPA from `distPath` in production. Only the Vite build output is served
 * (never the repository root), dotfiles are denied, and protected paths return 404 before any
 * static handler or SPA fallback runs. Only real page paths (see src/lib/siteRoutes.ts) get the
 * app with status 200; unknown pages get it with status 404 so the "page not found" screen shows. If the build is missing the server stays up for the API
 * but returns 503 for pages instead of exposing anything else.
 */
export function mountProductionFrontend(app: Express, distPath: string): { built: boolean } {
  app.use(createProtectedFileGuard('production'));

  const indexHtml = path.join(distPath, 'index.html');
  const built = fs.existsSync(indexHtml);
  if (!built) {
    console.error(
      `[SECURITY] Production build not found at ${distPath}. Run "npm run build" before "npm start". ` +
        'Pages will return 503 until the build exists; the Vite dev server is never used in production.'
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Retry-After', String(MAINTENANCE_RETRY_SECONDS));
      // Files (an old JS chunk, an image) get plain text; pages get the styled "back in a moment" page.
      if (path.extname(req.path)) {
        return res.status(503).type('text/plain').send('Site is being deployed. Please try again shortly.');
      }
      return res.status(503).type('html').send(MAINTENANCE_PAGE_HTML);
    });
    return { built };
  }

  app.use(
    '/assets',
    express.static(path.join(distPath, 'assets'), {
      maxAge: '1y',
      immutable: true,
      dotfiles: 'deny',
      index: false,
    })
  );
  app.use(express.static(distPath, { maxAge: '1h', index: false, dotfiles: 'deny' }));
  // /terms, /privacy, /refund-policy and /contact: the app with the document's full text already
  // in the HTML, so reviews and crawlers that do not run JavaScript can read it (legalPages.tsx).
  const legalPageCache = new Map<string, string>();
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    const legalDoc = legalDocForPath(req.path);
    if (legalDoc) {
      let html = legalPageCache.get(legalDoc);
      if (!html) {
        html = renderLegalPageHtml(fs.readFileSync(indexHtml, 'utf8'), legalDoc);
        legalPageCache.set(legalDoc, html);
      }
      return res.status(200).type('html').send(html);
    }
    if (isKnownPagePath(req.path)) return res.sendFile(indexHtml);
    // A screen name typed as a path (/subscribe) goes to that screen (/#subscribe).
    const typedRoute = hashRouteForPath(req.path);
    if (typedRoute) return res.redirect(302, typedRouteRedirectTarget(typedRoute, req.query));
    // A missing file (an old JS chunk, a deleted image) gets a plain 404, never the page:
    // HTML served as JavaScript only produces confusing errors in the browser.
    if (path.extname(req.path)) {
      return res.status(404).type('text/plain').send('Not found');
    }
    // Any other address: real 404 status, and the app shows its "page not found" screen.
    return res.status(404).sendFile(indexHtml);
  });
  return { built };
}
