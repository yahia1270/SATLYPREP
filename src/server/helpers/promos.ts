import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { payments } from '../../db/schema.ts';
import type { ActivePromoDTO } from '../../lib/promoTypes.ts';
import { isSaleLive, type SaleSettings } from '../../lib/saleSettings.ts';
import { getSaleSettings } from './saleSettings.ts';

/**
 * The sale this visitor is offered, from Admin → Pricing → Sale (no discount codes). It takes a
 * percentage off the first payment, so it is never offered to Pro members or to anyone who has
 * already paid; a "new students" sale is offered only to accounts created in the last 7 days
 * (and to signed-out visitors, who would be new if they signed up).
 */
export async function getActivePromoForUser(
  params: {
    user: { id: number; email: string; role: string; createdAt: Date | string } | null;
    isPremium: boolean;
    isNewUser: boolean;
  },
  /** For tests: the sale to use instead of the stored one. */
  saleOverride?: SaleSettings
): Promise<ActivePromoDTO | null> {
  if (params.isPremium) return null;

  const sale = saleOverride ?? (await getSaleSettings());
  if (!isSaleLive(sale)) return null;

  if (params.user) {
    if (sale.audience === 'new_users' && !params.isNewUser) return null;
    const [priorPayment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.userId, params.user.id), eq(payments.status, 'succeeded')))
      .limit(1);
    if (priorPayment) return null;
  }

  const formattedDiscount = `${sale.percent}% Off`;
  return {
    id: 1,
    title: sale.title,
    badgeLabel: `${sale.percent}% OFF`,
    discountPercent: sale.percent,
    formattedDiscount,
    expiresAt: sale.endsAt,
    startsAt: sale.startsAt,
    ctaLabel: `Get ${formattedDiscount}`,
    ctaRoute: 'subscribe',
    body: `${sale.percent}% off your first payment of SatlyPrep Pro.`,
    targetAudience: sale.audience === 'new_users' ? 'new_users' : 'all',
  };
}
