import { isSalePercent } from '../services/paddleDiscounts.ts';
import { getActivePromoForUser } from './promos.ts';

export interface ActiveSale {
  percent: number;
  endsAt: Date | null;
  title: string;
}

/** The automatic sale this visitor gets at checkout (Admin → Pricing → Sale), if any. */
export async function getActiveSaleForUser(params: {
  user: { id: number; email: string; role: string; createdAt: Date | string } | null;
  isPremium: boolean;
  isNewUser: boolean;
}): Promise<ActiveSale | null> {
  const promo = await getActivePromoForUser(params);
  if (!promo || !isSalePercent(promo.discountPercent)) return null;
  const endsAt = promo.expiresAt ? new Date(promo.expiresAt) : null;
  if (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt.getTime() <= Date.now())) return null;
  return { percent: promo.discountPercent, endsAt, title: promo.title };
}
