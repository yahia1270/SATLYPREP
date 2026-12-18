/**
 * Logic behind the public landing page (src/pages/LandingPage.tsx), kept free of React so it can
 * be tested on its own.
 */
import { isInPageHash } from './siteRoutes.ts';
import { PRO_PLANS, type PlanPeriod } from './proPlans.ts';

/**
 * The landing page is the signed-out home page: the bare address ("/", or "/" with an in-page
 * hash such as #main-content). An explicit "#dashboard" (the in-app Home link) still opens the
 * student dashboard, so a visitor can try the site without signing in. Signed-in students never
 * see it, and nothing is shown until sign-in state is known, so they don't see it flash by.
 */
export function shouldShowLanding(state: {
  /** Firebase has reported whether someone is signed in. */
  authResolved: boolean;
  signedIn: boolean;
  route: string;
  hash: string;
}): boolean {
  if (!state.authResolved || state.signedIn) return false;
  return state.route === 'dashboard' && isInPageHash(state.hash);
}

/** True while sign-in state is unknown on the bare home address (show a blank screen, not the dashboard). */
export function isWaitingForHomeDecision(state: {
  authResolved: boolean;
  route: string;
  hash: string;
}): boolean {
  return !state.authResolved && state.route === 'dashboard' && isInPageHash(state.hash);
}

export interface LandingPlanPrice {
  key: PlanPeriod;
  title: string;
  /** Paddle's formatted total in the visitor's currency (e.g. "£8.00"), or null while loading. */
  price: string | null;
  /** First-payment price with the automatic sale applied (Paddle-formatted); absent when there is no sale. */
  salePrice?: string;
  /** Shown beside the plan, from src/lib/proPlans.ts (e.g. "Best value"). */
  badge?: string;
}

export interface LandingPricing {
  plans: LandingPlanPrice[];
  /** The monthly plan's price, for "From … a month"; null when it isn't known yet. */
  monthlyPrice: string | null;
  /** The monthly plan's sale price, when a sale applies. */
  monthlySalePrice?: string;
}

/**
 * The Pro plans and prices the landing page lists: the same plans the Subscribe screen sells
 * (src/lib/proPlans.ts, only those the server has a Paddle price for), each with the price Paddle
 * formatted for the visitor. No price math here: the strings come from Paddle.PricePreview().
 */
export function landingPricing(options: {
  /** Plans the server sells (from GET /api/account/pricing); null or empty when checkout is off. */
  plans: Array<{ key: string; priceId: string }> | null;
  /** Paddle's formatted totals, keyed by price id. */
  pricesByPriceId: Record<string, string>;
  /** Paddle's formatted first-payment totals with the sale applied, keyed by price id. */
  salePricesByPriceId?: Record<string, string>;
}): LandingPricing {
  const sold = options.plans ?? [];
  const plans: LandingPlanPrice[] = [];
  for (const plan of PRO_PLANS) {
    const match = sold.find((p) => p.key === plan.period);
    if (!match) continue;
    plans.push({
      key: plan.period,
      title: plan.label,
      price: options.pricesByPriceId[match.priceId] ?? null,
      ...(options.salePricesByPriceId?.[match.priceId] ? { salePrice: options.salePricesByPriceId[match.priceId] } : {}),
      ...(plan.badge ? { badge: plan.badge } : {}),
    });
  }
  const monthly = plans.find((p) => p.key === '1m');
  return {
    plans,
    monthlyPrice: monthly?.price ?? null,
    ...(monthly?.salePrice ? { monthlySalePrice: monthly.salePrice } : {}),
  };
}
