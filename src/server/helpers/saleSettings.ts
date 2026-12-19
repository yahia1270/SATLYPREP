import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appSettings } from '../../db/schema.ts';
import { sanitizeSaleSettings, type SaleSettings } from '../../lib/saleSettings.ts';

const SALE_SETTINGS_KEY = 'sale.settings';
const CACHE_MS = 30_000;

let cached: { value: SaleSettings; at: number } | null = null;

export async function getSaleSettings(): Promise<SaleSettings> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  let value: SaleSettings;
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, SALE_SETTINGS_KEY))
      .limit(1);
    value = sanitizeSaleSettings(row?.valueJson);
  } catch {
    // If the setting can't be read, show no sale rather than a wrong price.
    value = sanitizeSaleSettings({ enabled: false });
  }
  cached = { value, at: Date.now() };
  return value;
}

export async function setSaleSettings(raw: unknown, byEmail: string): Promise<SaleSettings> {
  const value = sanitizeSaleSettings(raw);
  await db
    .insert(appSettings)
    .values({ key: SALE_SETTINGS_KEY, valueJson: value, updatedByEmail: byEmail })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson: value, updatedByEmail: byEmail, updatedAt: new Date() },
    });
  cached = { value, at: Date.now() };
  return value;
}
