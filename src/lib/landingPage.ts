/**
 * Logic behind the public landing page (src/pages/LandingPage.tsx), kept free of React so it can
 * be tested on its own.
 */
import { isInPageHash } from './siteRoutes.ts';
import { formatUsd } from './paddlePricing.ts';
import { BASE_CURRENCY } from './currency.ts';
import { getDurationPlans, type DurationPlanKey } from './subscriptionPlans.ts';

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
  key: DurationPlanKey;
  title: string;
  /** The price as shown, e.g. "250 EGP", "$12" or "≈ $5". */
  price: string;
  /** Whole-percent saving against paying monthly; 0 for the 1-month pass. */
  savingsPct: number;
}

export interface LandingPricing {
  plans: LandingPlanPrice[];
  /** Which checkout these prices belong to. */
  currency: 'EGP' | 'USD';
  /** True when EGP prices are shown converted to the visitor's currency, as an estimate. */
  isEstimate: boolean;
}

/**
 * The Pro pass prices from the same source the Subscribe screen uses: the admin-set monthly
 * price (EGP, Paymob) and, when Paddle is set up, its USD monthly price. Visitors outside Egypt
 * see USD when Paddle is on, matching the Subscribe screen's default.
 */
export function landingPricing(options: {
  monthlyPriceEgp: number;
  monthlyPriceUsd: number | null;
  visitorCurrency: string;
  formatEgp: (amountEgp: number) => string;
  egpIsConverted: boolean;
}): LandingPricing {
  const useUsd = Boolean(options.monthlyPriceUsd) && options.visitorCurrency !== BASE_CURRENCY;
  if (useUsd && options.monthlyPriceUsd) {
    return {
      currency: 'USD',
      isEstimate: false,
      plans: getDurationPlans(options.monthlyPriceUsd).map((plan) => ({
        key: plan.key,
        title: plan.title,
        price: formatUsd(plan.priceEgp),
        savingsPct: plan.savingsPct,
      })),
    };
  }
  return {
    currency: 'EGP',
    isEstimate: options.egpIsConverted,
    plans: getDurationPlans(options.monthlyPriceEgp).map((plan) => ({
      key: plan.key,
      title: plan.title,
      price: options.formatEgp(plan.priceEgp),
      savingsPct: plan.savingsPct,
    })),
  };
}
