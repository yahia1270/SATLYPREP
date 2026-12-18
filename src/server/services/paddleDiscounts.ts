import { asRecord, PaddleApiError, PADDLE_UNAVAILABLE_MESSAGE, paddleRequest, type FetchLike } from './paddleApi.ts';
import type { PaddleConfig } from './paddleConfig.ts';

/**
 * The automatic sale. A percentage promo set up by an admin (no code to type) becomes one Paddle
 * discount that is attached to the checkout transaction by the server and to Paddle.PricePreview
 * in the browser. It applies to the first payment only (the plan then renews at the normal price)
 * and is never shown in Paddle's own discount box.
 */

const DISCOUNT_ID = /^dsc_[a-z0-9]+$/i;

/** Sale percentages the site will ever apply. */
export const MIN_SALE_PERCENT = 1;
export const MAX_SALE_PERCENT = 90;

const cache = new Map<string, { id: string; at: number }>();
const CACHE_MS = 10 * 60_000;

export function clearPaddleDiscountCacheForTest(): void {
  cache.clear();
}

export function isSalePercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_SALE_PERCENT && value <= MAX_SALE_PERCENT;
}

/** First-payment price after the sale, in cents (rounded the way Paddle rounds: to the nearest cent). */
export function discountedCents(amountCents: number, percent: number): number {
  return Math.max(0, Math.round((amountCents * (100 - percent)) / 100));
}

/**
 * The Paddle discount id for "percent off the first payment, until endsAt". Found in memory when
 * it was made recently, otherwise created once. Throws PaddleApiError if Paddle can't make it.
 */
export async function getSaleDiscountId(
  cfg: PaddleConfig,
  params: { percent: number; endsAt: Date | null },
  fetchImpl: FetchLike = fetch
): Promise<string> {
  if (!isSalePercent(params.percent)) {
    throw new PaddleApiError('This offer isn’t available right now.', 400, 'BAD_SALE');
  }
  const expires = params.endsAt && params.endsAt.getTime() > Date.now() ? params.endsAt : null;
  const key = `${cfg.environment}|${params.percent}|${expires ? expires.toISOString() : 'none'}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.id;

  const data = await paddleRequest(
    cfg,
    '/discounts',
    {
      method: 'POST',
      body: {
        amount: String(params.percent),
        description: `SatlyPrep sale ${params.percent}% off the first payment`,
        type: 'percentage',
        enabled_for_checkout: false,
        // Only the first payment of a plan is discounted; renewals are at the normal price.
        recur: true,
        maximum_recurring_intervals: 1,
        ...(expires ? { expires_at: expires.toISOString() } : {}),
      },
    },
    fetchImpl
  );
  const id = String(asRecord(data.data).id || '');
  if (!DISCOUNT_ID.test(id)) throw new PaddleApiError(PADDLE_UNAVAILABLE_MESSAGE, 502, 'PADDLE_BAD_RESPONSE');
  cache.set(key, { id, at: Date.now() });
  return id;
}
