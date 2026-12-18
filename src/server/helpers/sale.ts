import { isSalePercent } from '../services/paddleDiscounts.ts';
import { getActivePromoForUser } from './promos.ts';

export interface ActiveSale {
  percent: number;
  endsAt: Date | null;
  title: string;
}

/**
 * The automatic sale this visitor sees: the admin's active percentage promo, if any. Fixed-amount
 * promos are in Egyptian pounds and don't apply to the dollar checkout, so they're ignored here.
 */
export async function getActiveSaleForUser(params: {
  user: { id: number; email: string; role: string; createdAt: Date | string } | null;
  isPremium: boolean;
  isNewUser: boolean;
}): Promise<ActiveSale | null> {
  const promo = await getActivePromoForUser(params);
  if (!promo || promo.discountType !== 'percent' || !isSalePercent(promo.discountValue)) return null;
  const endsAt = promo.expiresAt ? new Date(promo.expiresAt) : null;
  if (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt.getTime() <= Date.now())) return null;
  return { percent: promo.discountValue, endsAt, title: promo.title };
}
