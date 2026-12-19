/** The automatic sale as the site shows it (top banner, dashboard card). No code is involved. */
export interface ActivePromoDTO {
  id: number;
  title: string;
  badgeLabel: string;
  discountPercent: number;
  formattedDiscount: string; // e.g. "50% Off"
  expiresAt: string | null;
  startsAt: string | null;
  ctaLabel: string;
  ctaRoute: string;
  body: string;
  targetAudience: string;
}
