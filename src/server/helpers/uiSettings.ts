import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appSettings } from '../../db/schema.ts';
import { type HideableTabId, sanitizeHiddenTabs } from '../../lib/uiSettings.ts';
import {
  DEFAULT_EXAM_CATEGORIES,
  sanitizeExamCategories,
  sanitizeExamTags,
} from '../../lib/examCategories.ts';
import {
  DEFAULT_VOCAB_SRS_INTERVALS,
  type VocabSrsIntervals,
  sanitizeVocabSrsIntervals,
} from '../../lib/vocab.ts';

const HIDDEN_TABS_KEY = 'ui.hiddenTabs';
const PEER_COMPARISON_KEY = 'ui.peerComparisonEnabled';
const EXAM_CATEGORIES_KEY = 'ui.examCategories';
const EXAM_TAGS_KEY = 'ui.examTags';

let cachedHiddenTabs: { value: HideableTabId[]; at: number } | null = null;
let cachedPeerComparisonEnabled: { value: boolean; at: number } | null = null;
let cachedExamCategories: { value: string[]; at: number } | null = null;
let cachedExamTags: { value: string[]; at: number } | null = null;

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

export async function getPeerComparisonEnabled(): Promise<boolean> {
  if (cachedPeerComparisonEnabled && Date.now() - cachedPeerComparisonEnabled.at < 30_000) {
    return cachedPeerComparisonEnabled.value;
  }
  let value = false;
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, PEER_COMPARISON_KEY))
      .limit(1);
    const stored = (row?.valueJson as { enabled?: unknown } | undefined)?.enabled;
    value = stored === true;
  } catch {
    value = false;
  }
  cachedPeerComparisonEnabled = { value, at: Date.now() };
  return value;
}

export async function setPeerComparisonEnabled(
  enabled: boolean,
  byEmail: string
): Promise<boolean> {
  const normalized = Boolean(enabled);
  await db
    .insert(appSettings)
    .values({
      key: PEER_COMPARISON_KEY,
      valueJson: { enabled: normalized },
      updatedByEmail: byEmail,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: { enabled: normalized },
        updatedByEmail: byEmail,
        updatedAt: new Date(),
      },
    });
  cachedPeerComparisonEnabled = { value: normalized, at: Date.now() };
  return normalized;
}

export async function getExamCategories(): Promise<string[]> {
  if (cachedExamCategories && Date.now() - cachedExamCategories.at < 30_000) {
    return cachedExamCategories.value;
  }
  let value: string[] = [...DEFAULT_EXAM_CATEGORIES];
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, EXAM_CATEGORIES_KEY))
      .limit(1);
    if (row) {
      const stored = (row.valueJson as { categories?: unknown } | undefined)?.categories;
      value = Array.isArray(stored)
        ? sanitizeExamCategories(stored)
        : [...DEFAULT_EXAM_CATEGORIES];
    }
  } catch {
    value = [...DEFAULT_EXAM_CATEGORIES];
  }
  cachedExamCategories = { value, at: Date.now() };
  return value;
}

export async function setExamCategories(
  categories: string[],
  byEmail: string
): Promise<string[]> {
  const sanitized = sanitizeExamCategories(categories);
  await db
    .insert(appSettings)
    .values({
      key: EXAM_CATEGORIES_KEY,
      valueJson: { categories: sanitized },
      updatedByEmail: byEmail,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: { categories: sanitized },
        updatedByEmail: byEmail,
        updatedAt: new Date(),
      },
    });
  cachedExamCategories = { value: sanitized, at: Date.now() };
  return sanitized;
}

export async function getExamTags(): Promise<string[]> {
  if (cachedExamTags && Date.now() - cachedExamTags.at < 30_000) {
    return cachedExamTags.value;
  }
  let value: string[] = [];
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, EXAM_TAGS_KEY))
      .limit(1);
    if (row) {
      const stored = (row.valueJson as { tags?: unknown } | undefined)?.tags;
      value = Array.isArray(stored) ? sanitizeExamTags(stored) : [];
    }
  } catch {
    value = [];
  }
  cachedExamTags = { value, at: Date.now() };
  return value;
}

const VOCAB_SRS_INTERVALS_KEY = 'vocab.srsIntervals';
let cachedVocabSrsIntervals: { value: VocabSrsIntervals; at: number } | null = null;

export async function getVocabSrsIntervals(): Promise<VocabSrsIntervals> {
  if (cachedVocabSrsIntervals && Date.now() - cachedVocabSrsIntervals.at < 30_000) {
    return cachedVocabSrsIntervals.value;
  }
  let value: VocabSrsIntervals = { ...DEFAULT_VOCAB_SRS_INTERVALS };
  try {
    const [row] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, VOCAB_SRS_INTERVALS_KEY))
      .limit(1);
    if (row) {
      value = sanitizeVocabSrsIntervals(row.valueJson);
    }
  } catch {
    value = { ...DEFAULT_VOCAB_SRS_INTERVALS };
  }
  cachedVocabSrsIntervals = { value, at: Date.now() };
  return value;
}

export async function setVocabSrsIntervals(
  intervals: Partial<VocabSrsIntervals>,
  byEmail: string
): Promise<VocabSrsIntervals> {
  const sanitized = sanitizeVocabSrsIntervals(intervals);
  await db
    .insert(appSettings)
    .values({
      key: VOCAB_SRS_INTERVALS_KEY,
      valueJson: sanitized,
      updatedByEmail: byEmail,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: sanitized,
        updatedByEmail: byEmail,
        updatedAt: new Date(),
      },
    });
  cachedVocabSrsIntervals = { value: sanitized, at: Date.now() };
  return sanitized;
}

export async function setExamTags(
  tags: string[],
  byEmail: string
): Promise<string[]> {
  const sanitized = sanitizeExamTags(tags);
  await db
    .insert(appSettings)
    .values({
      key: EXAM_TAGS_KEY,
      valueJson: { tags: sanitized },
      updatedByEmail: byEmail,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        valueJson: { tags: sanitized },
        updatedByEmail: byEmail,
        updatedAt: new Date(),
      },
    });
  cachedExamTags = { value: sanitized, at: Date.now() };
  return sanitized;
}
