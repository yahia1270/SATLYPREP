/**
 * Which addresses are real SatlyPrep pages. Shared by the browser (to show the "page not found"
 * screen) and the server (to answer unknown addresses with a real 404 status).
 *
 * The app is a single page: every screen lives in the hash (/#dashboard, /#vocabulary/learn).
 * The only real paths are "/" and the checkout return page /payment-result[/<id>].
 */

/** Every screen the app can show, as written after the "#". */
export const PAGE_ROUTES = [
  'dashboard',
  'question-bank',
  'question-bank-rw',
  'question-bank-math',
  'vocabulary',
  'vocabulary/dashboard',
  'vocabulary/learn',
  'vocabulary/practice',
  'vocabulary/flashcards',
  'vocabulary/matching',
  'vocabulary/my-words',
  'vocabulary/progress',
  'rush',
  'tests',
  'progress',
  'saved',
  'planner',
  'student-grades',
  'referral',
  'settings',
  'subscribe',
  'payment-result',
  'admin',
  'review-bank',
  'review-bank-rw',
  'review-bank-math',
  'terms',
  'privacy',
  'refund-policy',
  'contact',
] as const;

export type PageRoute = (typeof PAGE_ROUTES)[number];

/**
 * Hashes that are used inside a page (the skip link, the mobile "More" tab) rather than naming a
 * screen. Opening one of them in a new tab shows the dashboard, not "page not found".
 */
const IN_PAGE_HASHES = new Set(['', 'menu', 'main-content']);

/** True for a hash such as "#menu" that does not name a screen and should not change the page. */
export function isInPageHash(hash: string): boolean {
  return IN_PAGE_HASHES.has(hash.replace(/^#/, ''));
}

export function isPageRoute(value: string): value is PageRoute {
  return (PAGE_ROUTES as readonly string[]).includes(value);
}

const PAYMENT_RESULT_PATH = /^\/payment-result(\/\d+)?\/?$/;

export function isPaymentResultPath(pathname: string): boolean {
  return PAYMENT_RESULT_PATH.test(pathname);
}

/** True for the paths the server answers with the app (status 200). */
export function isKnownPagePath(pathname: string): boolean {
  return pathname === '/' || pathname === '/index.html' || isPaymentResultPath(pathname);
}

/**
 * A screen name typed as a path (satlyprep.com/subscribe) is sent to the screen it names
 * (/#subscribe) instead of "page not found". Returns null for anything else.
 */
export function hashRouteForPath(pathname: string): PageRoute | null {
  const trimmed = pathname.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
  if (!trimmed || trimmed === 'payment-result') return null;
  return isPageRoute(trimmed) ? trimmed : null;
}

/**
 * What the browser should show for its current address:
 *  - a screen name, when the path and hash point at a real screen,
 *  - 'not-found', when either the path or the hash names something that does not exist,
 *  - 'dashboard', for the home page with no hash (or an in-page hash such as #menu).
 */
export function resolveLocation(pathname: string, hash: string): PageRoute | 'not-found' {
  if (isPaymentResultPath(pathname)) return 'payment-result';
  if (!isKnownPagePath(pathname)) return 'not-found';
  const name = hash.replace(/^#/, '');
  if (isPageRoute(name)) return name;
  if (IN_PAGE_HASHES.has(name)) return 'dashboard';
  return 'not-found';
}
