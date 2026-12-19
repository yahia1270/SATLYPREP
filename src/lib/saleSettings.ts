// The automatic sale: a percentage off a student's first payment, set by an administrator in
// Admin → Pricing. It replaces discount codes: nobody types or copies anything, the price is
// simply lower at checkout while the sale runs. Shared by the server and the admin screen.

/** Same bounds as the Paddle discount the checkout creates (src/server/services/paddleDiscounts.ts). */
export const SALE_MIN_PERCENT = 1;
export const SALE_MAX_PERCENT = 90;

export type SaleAudience = 'everyone' | 'new_users';

export interface SaleSettings {
  enabled: boolean;
  percent: number;
  /** Shown in the top banner and on the dashboard, e.g. "Summer Sale". */
  title: string;
  /** Who sees it: every student who hasn't paid before, or only accounts created in the last 7 days. */
  audience: SaleAudience;
  /** ISO times; null start means "now", null end means "until turned off". */
  startsAt: string | null;
  endsAt: string | null;
}

export const DEFAULT_SALE_SETTINGS: SaleSettings = {
  enabled: false,
  percent: 20,
  title: 'Sale',
  audience: 'everyone',
  startsAt: null,
  endsAt: null,
};

function cleanIso(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Turns anything stored or posted into valid settings (bad values fall back to the defaults). */
export function sanitizeSaleSettings(raw: unknown): SaleSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const percent =
    typeof r.percent === 'number' &&
    Number.isInteger(r.percent) &&
    r.percent >= SALE_MIN_PERCENT &&
    r.percent <= SALE_MAX_PERCENT
      ? r.percent
      : DEFAULT_SALE_SETTINGS.percent;
  const title =
    typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 60) : DEFAULT_SALE_SETTINGS.title;
  return {
    enabled: r.enabled === true,
    percent,
    title,
    audience: r.audience === 'new_users' ? 'new_users' : 'everyone',
    startsAt: cleanIso(r.startsAt),
    endsAt: cleanIso(r.endsAt),
  };
}

/** True while the sale is switched on and inside its start and end times. */
export function isSaleLive(settings: SaleSettings, now: Date = new Date()): boolean {
  if (!settings.enabled) return false;
  if (settings.startsAt && new Date(settings.startsAt).getTime() > now.getTime()) return false;
  if (settings.endsAt && new Date(settings.endsAt).getTime() <= now.getTime()) return false;
  return true;
}
