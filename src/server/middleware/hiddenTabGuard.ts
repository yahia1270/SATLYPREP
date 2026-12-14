import type { NextFunction, Request, Response } from 'express';
import { HIDEABLE_TABS, type HideableTabId } from '../../lib/uiSettings.ts';

/**
 * Server-side enforcement of the tabs an administrator hides in Admin → Site settings.
 *
 * The browser already sends people away from a hidden tab (App.tsx, isRouteHidden), but until
 * now the API behind it kept answering, so anyone could still use a hidden feature by calling
 * /api directly. This guard refuses those calls with the same 404 Student Results already uses.
 *
 * Only endpoints that belong to ONE hidden tab are listed. Endpoints shared with pages that stay
 * visible (the dashboard's /question-bank/overview and /account/analytics, FLASH's
 * /question-bank/subject/:slug, bookmark toggles inside any practice session, daily questions,
 * the exam count shown on the dashboard, billing status, cancellation and payment callbacks)
 * keep working. Admin-only endpoints (/vocab/admin/*) are never affected.
 * Question Bank practice is checked inside POST /question-bank/practice/start, because what it
 * allows depends on the request body (see practiceStartBlockedByHiddenTabs).
 */
interface TabRule {
  tab: HideableTabId;
  /** Upper-case HTTP methods; omitted = every method. */
  methods?: readonly string[];
  /** Matched against the path below /api (e.g. "/rush/12/answer"). */
  pattern: RegExp;
}

const TAB_RULES: readonly TabRule[] = [
  // Vocabulary: the whole student API. /vocab/admin/* stays available to administrators.
  { tab: 'vocabulary', pattern: /^\/vocab(?!\/admin(?:\/|$))(?:\/|$)/ },
  // FLASH timed drills.
  { tab: 'rush', pattern: /^\/rush(?:\/|$)/ },
  // Full-Length Tests: catalog, starting, answering and results. /exams/availability (a single
  // published-test count the dashboard shows) is left open.
  { tab: 'tests', pattern: /^\/exams(?!\/availability\/?$)(?:\/|$)/ },
  // My Progress: the skill report only appears there (/account/analytics is also on the dashboard).
  { tab: 'progress', methods: ['GET'], pattern: /^\/account\/skill-report\/?$/ },
  // Saved Questions: the saved and recent-mistakes lists.
  { tab: 'saved', methods: ['GET'], pattern: /^\/question-bank\/(?:bookmarks|mistakes)\/?$/ },
  // Study Planner.
  { tab: 'planner', pattern: /^\/account\/study-plan\/?$/ },
  // Referral page: own referral stats, creating a code and checking one. Claiming a code at
  // sign-up is part of registration, not of this page, so it is not blocked here.
  { tab: 'referral', methods: ['GET'], pattern: /^\/account\/referrals\/?$/ },
  { tab: 'referral', methods: ['POST'], pattern: /^\/account\/referrals\/generate\/?$/ },
  { tab: 'referral', methods: ['GET'], pattern: /^\/account\/referrals\/validate\/[^/]+\/?$/ },
  // Upgrade: starting a purchase. Payment status, reconcile, history, cancellation and the
  // Paymob callbacks stay open so existing payments and subscriptions keep working.
  { tab: 'subscribe', methods: ['POST'], pattern: /^\/payments\/create\/?$/ },
  { tab: 'subscribe', methods: ['POST'], pattern: /^\/account\/billing\/(?:checkout|validate-discount)\/?$/ },
];

/** Which hideable tab an API request belongs to, or null when it is not tied to one tab. */
export function hiddenTabForRequest(method: string, apiPath: string): HideableTabId | null {
  const m = method.toUpperCase();
  // HEAD is answered by GET handlers in Express.
  const effective = m === 'HEAD' ? 'GET' : m;
  for (const rule of TAB_RULES) {
    if (rule.methods && !rule.methods.includes(effective)) continue;
    if (rule.pattern.test(apiPath)) return rule.tab;
  }
  return null;
}

export function hiddenTabLabel(tab: HideableTabId): string {
  return HIDEABLE_TABS.find((t) => t.id === tab)?.label ?? 'This feature';
}

export function sendFeatureHidden(res: Response, tab: HideableTabId) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(404).json({
    error: `${hiddenTabLabel(tab)} is currently unavailable.`,
    code: 'FEATURE_HIDDEN',
    tab,
  });
}

/**
 * Mount on /api. Refuses requests for a tab the administrator has hidden. The hidden-tab list is
 * cached for 30 seconds per server instance (helpers/uiSettings.ts), so a change in Admin takes
 * effect within that time.
 */
export function createHiddenTabGuard(deps: { getHiddenTabs: () => Promise<readonly HideableTabId[]> }) {
  return async function hiddenTabGuard(req: Request, res: Response, next: NextFunction) {
    const tab = hiddenTabForRequest(req.method, req.path);
    if (!tab) return next();
    let hidden: readonly HideableTabId[];
    try {
      hidden = await deps.getHiddenTabs();
    } catch (err) {
      // getHiddenTabs already falls back to "nothing hidden" on database errors; this only
      // covers an unexpected throw, with the same behaviour.
      console.error('[HIDDEN-TABS] Could not read hidden tabs:', err);
      return next();
    }
    if (hidden.includes(tab)) return sendFeatureHidden(res, tab);
    return next();
  };
}

/**
 * POST /question-bank/practice/start serves the Question Bank, Saved Questions and the
 * "retry the ones I missed" button inside any practice session. When a tab is hidden, only the
 * uses that belong to a visible page are allowed:
 * - Question Bank hidden: "saved" and "mistakes" sessions, and "custom" sessions made only of
 *   questions the student has already attempted (retries). Topic, adaptive and new-question
 *   practice is refused. The admin Review Bank (approvalStatus, verified administrators) is exempt.
 * - Saved Questions hidden: "saved" and "mistakes" sessions are refused.
 */
export function practiceStartBlockedByHiddenTabs(
  input: { mode: string; questionIds?: readonly number[]; approvalStatus?: string },
  ctx: {
    hiddenTabs: readonly HideableTabId[];
    isAdmin: boolean;
    attemptedQuestionIds: ReadonlySet<number>;
  }
): HideableTabId | null {
  if (input.approvalStatus && ctx.isAdmin) return null;
  const savedMode = input.mode === 'saved' || input.mode === 'mistakes';
  if (savedMode) return ctx.hiddenTabs.includes('saved') ? 'saved' : null;
  if (!ctx.hiddenTabs.includes('question-bank')) return null;
  const isRetry =
    input.mode === 'custom' &&
    !!input.questionIds &&
    input.questionIds.length > 0 &&
    input.questionIds.every((id) => ctx.attemptedQuestionIds.has(id));
  return isRetry ? null : 'question-bank';
}
