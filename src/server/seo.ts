import express, { type Router } from 'express';
import { resolveSiteUrl } from '../lib/siteUrl.ts';

/**
 * robots.txt and sitemap.xml, built from SITE_URL (see src/lib/siteUrl.ts and docs/SEO.md).
 *
 * The app is a single page: most screens live after a "#" in the address, which search engines
 * drop. The sitemap therefore lists only real addresses that anyone may open: the home page and
 * the legal pages, which the server answers with their full text (src/server/legalPages.tsx).
 * Signed-in screens, Admin and the checkout return page are never listed.
 */
export const SITEMAP_PATHS = ['/', '/terms', '/privacy', '/refund-policy', '/contact'] as const;

/** Real paths that only make sense for a signed-in buyer and should not be crawled. */
export const ROBOTS_DISALLOWED_PATHS = ['/payment-result'] as const;

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRobotsTxt(siteUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    ...ROBOTS_DISALLOWED_PATHS.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(siteUrl: string): string {
  const urls = SITEMAP_PATHS.map(
    (p) => `  <url>\n    <loc>${xmlEscape(`${siteUrl}${p}`)}</loc>\n  </url>`
  ).join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${urls}\n` +
    '</urlset>\n'
  );
}

/**
 * Serves /robots.txt and /sitemap.xml. Mount it before the frontend so these answers win over
 * any file of the same name in the build output.
 */
export function createSeoRouter(env: Record<string, string | undefined> = process.env): Router {
  const router = express.Router();
  const send = (res: express.Response, type: string, body: string) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type(type).send(body);
  };
  router.get('/robots.txt', (_req, res) => send(res, 'text/plain', buildRobotsTxt(resolveSiteUrl(env.SITE_URL))));
  router.get('/sitemap.xml', (_req, res) => send(res, 'application/xml', buildSitemapXml(resolveSiteUrl(env.SITE_URL))));
  return router;
}
