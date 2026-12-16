/**
 * The public address of the site, used for absolute links that leave the page: the share image
 * and canonical link in index.html, sitemap.xml and robots.txt.
 *
 * Set SITE_URL (for example https://satlyprep.com) when the site moves to its own domain. It is
 * read in two places, so set it in both:
 *  - when building (`npm run build`): index.html gets its links baked in at build time;
 *  - on the running server (Cloud Run): sitemap.xml and robots.txt are built per request.
 * Changing DEFAULT_SITE_URL below does both at once. See docs/SEO.md.
 */
export const DEFAULT_SITE_URL = 'https://satlyprep.ai.studio';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Turns a configured address into a clean origin ("https://satlyprep.com", no path, no trailing
 * slash). Anything that is not an https address (http is allowed only for localhost), or that
 * carries a user name, password, path, query or fragment, is ignored and the default is used, so
 * a typo can never put a broken or foreign link into the page.
 */
export function resolveSiteUrl(raw: string | undefined | null): string {
  const value = (raw ?? '').trim();
  if (!value) return DEFAULT_SITE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return DEFAULT_SITE_URL;
  }
  const isLocal = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) return DEFAULT_SITE_URL;
  if (url.username || url.password || url.search || url.hash) return DEFAULT_SITE_URL;
  if (url.pathname !== '/' && url.pathname !== '') return DEFAULT_SITE_URL;
  return url.origin;
}
