/**
 * The SatlyPrep Pro plans sold on the Subscribe page. Edit this one file to rename a plan, change
 * its badge or features, or point it at another price env var.
 *
 * Prices are not here: each plan's price lives in Paddle's catalog, and its id comes from the env
 * var named in `priceEnvVar` (sandbox and live ids differ, so they are never hard-coded). The
 * browser asks Paddle.js for each price in the visitor's own currency and shows Paddle's
 * formatted total as it is.
 */
export type PlanPeriod = '1m' | '3m' | '6m' | '12m';

export interface Plan {
  /** Stable key, also sent to the server when the student subscribes. */
  period: PlanPeriod;
  /** Short name on the plan card. */
  label: string;
  /** How often the plan renews, in months. */
  months: number;
  /** Server env var that holds this plan's Paddle price id (pri_...). */
  priceEnvVar: 'PADDLE_PRICE_ID_1M' | 'PADDLE_PRICE_ID_3M' | 'PADDLE_PRICE_ID_6M' | 'PADDLE_PRICE_ID_12M';
  /** Optional line under the label, like "Best value". */
  badge?: string;
  /** What the student gets, listed on the page. */
  features: string[];
}

/** Everything Pro unlocks. Shared by every plan, since the plans differ only in how often they renew. */
export const PRO_FEATURES: string[] = [
  'Unlimited Question Bank practice & analytics',
  'Unlimited FLASH timed sets',
  'Unlimited Saved Questions & Mistake Review',
  'Every practice test',
];

export const PRO_PLANS: Plan[] = [
  { period: '1m', label: 'Monthly', months: 1, priceEnvVar: 'PADDLE_PRICE_ID_1M', features: PRO_FEATURES },
  { period: '3m', label: '3 months', months: 3, priceEnvVar: 'PADDLE_PRICE_ID_3M', features: PRO_FEATURES },
  { period: '6m', label: '6 months', months: 6, priceEnvVar: 'PADDLE_PRICE_ID_6M', badge: 'Popular', features: PRO_FEATURES },
  { period: '12m', label: 'Yearly', months: 12, priceEnvVar: 'PADDLE_PRICE_ID_12M', badge: 'Best value', features: PRO_FEATURES },
];

export const PRO_PLAN_PERIODS: PlanPeriod[] = PRO_PLANS.map((p) => p.period);

export function getProPlan(period: string): Plan | undefined {
  return PRO_PLANS.find((p) => p.period === period);
}

/** "month", "3 months", "year": used in "renews every …". */
export function renewalPeriodLabel(months: number): string {
  if (months === 12) return 'year';
  if (months === 1) return 'month';
  return `${months} months`;
}
