export interface ActivePromoDTO {
  id: number;
  code: string;
  title: string;
  badgeLabel: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  discountPercent: number;
  savedAmountEgp: number;
  formattedDiscount: string; // e.g. "50% Off"
  expiresAt: string | null;
  startsAt: string | null;
  ctaLabel: string;
  ctaRoute: string;
  body: string;
  targetAudience: string;
}
