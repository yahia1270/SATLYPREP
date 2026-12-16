/**
 * US-dollar prices for the Paddle checkout (students outside Egypt).
 *
 * The site has one price setting per currency: the EGP monthly price comes from Admin (Paymob), the
 * USD monthly price from PADDLE_MONTHLY_PRICE_USD. Every pack and exam-pass price is derived from
 * the monthly price with the SAME formulas in subscriptionPlans.ts, so the 3/6/12-month savings and
 * exam-pass pricing work the same way in both currencies. Those helpers name their fields
 * `priceEgp`/`amountCents`; when fed a USD monthly price the values are whole US dollars and US
 * cents. Prices are whole dollars.
 */
import {
  getApprovedExamDatePlans,
  getDurationPlans,
  resolveSubscriptionPlan,
  type ResolvedSubscriptionPlan,
} from './subscriptionPlans.ts';

export const PADDLE_CURRENCY = 'USD';
export const MAX_MONTHLY_PRICE_USD = 1000;

/** Whole-dollar monthly price, or null when the setting is missing or not a sensible number. */
export function parseMonthlyPriceUsd(raw: unknown): number | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const value = Number(String(raw).trim());
  if (!Number.isFinite(value) || value < 1 || value > MAX_MONTHLY_PRICE_USD) return null;
  if (!Number.isInteger(value)) return null;
  return value;
}

export interface UsdPlanPrice {
  key: string;
  priceUsd: number;
  amountCents: number;
}

/** The plan as sold in USD: same key, label and Premium period, price in whole dollars. */
export function resolveUsdPlan(
  planKey: string,
  monthlyPriceUsd: number,
  now = new Date()
): (ResolvedSubscriptionPlan & { priceUsd: number }) | null {
  const plan = resolveSubscriptionPlan(planKey, now, monthlyPriceUsd, 'one_time');
  if (!plan) return null;
  return { ...plan, priceUsd: plan.priceEgp, amountCents: plan.priceEgp * 100 };
}

/** USD price of every plan on sale now, keyed by plan key (duration packs and exam passes). */
export function getUsdPriceTable(monthlyPriceUsd: number, now = new Date()): Record<string, number> {
  const table: Record<string, number> = {};
  for (const plan of getDurationPlans(monthlyPriceUsd)) table[plan.key] = plan.priceEgp;
  for (const exam of getApprovedExamDatePlans(now, monthlyPriceUsd)) table[exam.key] = exam.priceEgp;
  return table;
}

export function formatUsd(amount: number): string {
  const whole = Number.isInteger(amount);
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
