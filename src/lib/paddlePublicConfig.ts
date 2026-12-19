import { PRO_PLAN_PERIODS, type PlanPeriod } from './proPlans.ts';

/**
 * What the server sends the browser for checkout (GET /api/account/pricing, field `paddle`).
 * It holds no amounts: each plan's price is read from Paddle.js (PricePreview) in the visitor's
 * own currency. The client token is Paddle's public browser token; the API key never leaves the
 * server.
 */
export interface PaddlePublicPlan {
  key: PlanPeriod;
  priceId: string;
  months: number;
  /** Paddle's free trial on the catalog price, in days (null when the price has none). */
  trialDays: number | null;
}

export type PaddlePublicConfig =
  | { enabled: false }
  | {
      enabled: true;
      environment: 'sandbox' | 'production';
      clientToken: string;
      plans: PaddlePublicPlan[];
      /** Signed-in student's Paddle customer id (ctm_...) for Paddle Retain, when they have one. */
      customerId?: string;
    };

const PRICE_ID = /^pri_[a-z0-9]+$/i;

/** Reads the server's answer strictly; anything unexpected means checkout is off. */
export function parsePaddlePublicConfig(raw: unknown): PaddlePublicConfig {
  if (!raw || typeof raw !== 'object') return { enabled: false };
  const r = raw as Record<string, unknown>;
  // The environment is never guessed: no valid value, no checkout.
  if (r.enabled !== true || (r.environment !== 'sandbox' && r.environment !== 'production')) {
    return { enabled: false };
  }
  if (typeof r.clientToken !== 'string' || !r.clientToken) return { enabled: false };
  const plans: PaddlePublicPlan[] = [];
  for (const item of Array.isArray(r.plans) ? r.plans : []) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.key !== 'string' || !PRO_PLAN_PERIODS.includes(p.key as PlanPeriod)) continue;
    if (typeof p.priceId !== 'string' || !PRICE_ID.test(p.priceId)) continue;
    if (typeof p.months !== 'number' || !(p.months > 0)) continue;
    if (plans.some((x) => x.key === p.key)) continue;
    plans.push({
      key: p.key as PlanPeriod,
      priceId: p.priceId,
      months: p.months,
      trialDays: typeof p.trialDays === 'number' && p.trialDays > 0 ? p.trialDays : null,
    });
  }
  if (plans.length === 0) return { enabled: false };
  // Show plans in the order of src/lib/proPlans.ts.
  plans.sort((a, b) => PRO_PLAN_PERIODS.indexOf(a.key) - PRO_PLAN_PERIODS.indexOf(b.key));
  const customerId = typeof r.customerId === 'string' && /^ctm_[a-z0-9]+$/i.test(r.customerId) ? r.customerId : undefined;
  return { enabled: true, environment: r.environment, clientToken: r.clientToken, plans, ...(customerId ? { customerId } : {}) };
}

/** The automatic sale: percent off the first payment until it ends. No code to enter. */
export interface PublicSale {
  percent: number;
  /** Paddle discount id, used for the discounted price preview. */
  discountId: string;
  /** When the sale ends (ISO), or null when it has no end date. */
  endsAt: string | null;
  title: string;
}

/** Reads the sale strictly; anything unexpected means no sale is shown. */
export function parsePublicSale(raw: unknown): PublicSale | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.percent !== 'number' || !Number.isInteger(r.percent) || r.percent < 1 || r.percent > 90) return null;
  if (typeof r.discountId !== 'string' || !/^dsc_[a-z0-9]+$/i.test(r.discountId)) return null;
  let endsAt: string | null = null;
  if (r.endsAt !== null && r.endsAt !== undefined) {
    const t = typeof r.endsAt === 'string' ? new Date(r.endsAt).getTime() : NaN;
    if (!Number.isFinite(t)) return null;
    if (t <= Date.now()) return null;
    endsAt = new Date(t).toISOString();
  }
  return {
    percent: r.percent,
    discountId: r.discountId,
    endsAt,
    title: typeof r.title === 'string' ? r.title.slice(0, 120) : '',
  };
}
