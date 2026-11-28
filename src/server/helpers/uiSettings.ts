import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appSettings } from '../../db/schema.ts';
import { type HideableTabId, sanitizeHiddenTabs } from '../../lib/uiSettings.ts';

const HIDDEN_TABS_KEY = 'ui.hiddenTabs';

let cachedHiddenTabs: { value: HideableTabId[]; at: number } | null = null;

export async function getHiddenTabs(): Promise<HideableTabId[]> {
  if (cachedHiddenTabs && Date.now() - cachedHiddenTabs.at < 30_000) {
    return cachedHiddenTabs.value;
  }
  let value: HideableTabId[] = [];
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, HIDDEN_TABS_KEY))
      .limit(1);
    const stored = (row?.valueJson as { hiddenTabs?: unknown } | undefined)?.hiddenTabs;
    value = sanitizeHiddenTabs(stored);
  } catch {
    value = [];
  }
  cachedHiddenTabs = { value, at: Date.now() };
  return value;
}

export async function setHiddenTabs(
  tabs: HideableTabId[],
  byEmail: string
): Promise<HideableTabId[]> {
  const sanitized = sanitizeHiddenTabs(tabs);
  await db
    .insert(appSettings)
    .values({
      key: HIDDEN_TABS_KEY,
      valueJson: { hiddenTabs: sanitized },
      updatedByEmail: byEmail,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: { hiddenTabs: sanitized },
        updatedByEmail: byEmail,
        updatedAt: new Date(),
      },
    });
  cachedHiddenTabs = { value: sanitized, at: Date.now() };
  return sanitized;
}
