export const DEFAULT_EXAM_CATEGORIES = [
  '2026',
  '2025',
  '2024',
  '2023',
  'Practice Papers',
] as const;

export const DEFAULT_EXAM_CATEGORY = 'Practice Papers';

export const MAX_EXAM_CATEGORIES = 20;
export const MAX_EXAM_CATEGORY_LENGTH = 40;

export const MAX_EXAM_TAGS = 30;
export const MAX_EXAM_TAG_LENGTH = 30;

const YEAR_CATEGORY_RE = /^(19|20)\d{2}$/;
const YEAR_IN_TEXT_RE = /\b((?:19|20)\d{2})\b/;

const MONTH_INDEX_MAP: ReadonlyArray<[RegExp, number]> = [
  [/\b(?:january|jan)\b/i, 1],
  [/\b(?:february|feb)\b/i, 2],
  [/\b(?:march|mar)\b/i, 3],
  [/\b(?:april|apr)\b/i, 4],
  [/\bmay\b/i, 5],
  [/\b(?:june|jun)\b/i, 6],
  [/\b(?:july|jul)\b/i, 7],
  [/\b(?:august|aug)\b/i, 8],
  [/\b(?:september|sept|sep)\b/i, 9],
  [/\b(?:october|oct)\b/i, 10],
  [/\b(?:november|nov)\b/i, 11],
  [/\b(?:december|dec)\b/i, 12],
];

export function isYearCategory(category: string): boolean {
  return YEAR_CATEGORY_RE.test(category.trim());
}

/**
 * Sorts numeric year categories (e.g. 2027, 2026, 2025, 2024, 2023) from highest
 * to lowest, keeping non-year categories (e.g. "Practice Papers") afterwards in their
 * existing relative order.
 */
export function sortExamCategoriesDesc(categories: readonly string[]): string[] {
  const years: string[] = [];
  const others: string[] = [];
  for (const cat of categories) {
    if (isYearCategory(cat)) {
      years.push(cat);
    } else {
      others.push(cat);
    }
  }
  years.sort((a, b) => Number(b.trim()) - Number(a.trim()));
  return [...years, ...others];
}

export function inferExamCategoryFromTitle(
  title: string | null | undefined,
  availableCategories: readonly string[]
): string | null {
  if (!title) return null;
  const match = YEAR_IN_TEXT_RE.exec(title);
  if (!match) return null;
  const year = match[1];
  const found = availableCategories.find((c) => c.trim().toLowerCase() === year.toLowerCase());
  return found ?? null;
}

export function extractExamYearMonthRank(exam: {
  title: string;
  category?: string | null;
}): number {
  const titleYearMatch = YEAR_IN_TEXT_RE.exec(exam.title || '');
  const catYearMatch = exam.category ? YEAR_IN_TEXT_RE.exec(exam.category) : null;
  const year = titleYearMatch
    ? Number(titleYearMatch[1])
    : catYearMatch
      ? Number(catYearMatch[1])
      : 0;
  if (!year) return 0;

  let month = 0;
  for (const [re, num] of MONTH_INDEX_MAP) {
    if (re.test(exam.title || '')) {
      month = num;
      break;
    }
  }
  return year * 100 + month;
}

export function sortExamsByYearDesc<
  T extends { id: number; title: string; category?: string | null; sortOrder?: number | null },
>(exams: readonly T[], categoryOrder: readonly string[]): T[] {
  const catRank = new Map(categoryOrder.map((cat, idx) => [cat.toLowerCase(), idx]));
  const fallbackRank = categoryOrder.length + 1;

  return [...exams].sort((a, b) => {
    const aCat = resolveExamCategory(a.category, categoryOrder).toLowerCase();
    const bCat = resolveExamCategory(b.category, categoryOrder).toLowerCase();
    const aCatIdx = catRank.get(aCat) ?? fallbackRank;
    const bCatIdx = catRank.get(bCat) ?? fallbackRank;
    if (aCatIdx !== bCatIdx) return aCatIdx - bCatIdx;

    const aDate = extractExamYearMonthRank(a);
    const bDate = extractExamYearMonthRank(b);
    if (aDate !== bDate) return bDate - aDate;

    const aOrder = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const bOrder = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;

    return a.id - b.id;
  });
}

export function normalizeExamCategoryName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed.length > MAX_EXAM_CATEGORY_LENGTH) return null;
  return trimmed;
}

export function normalizeExamTagName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed.length > MAX_EXAM_TAG_LENGTH) return null;
  return trimmed;
}

export function sanitizeExamCategories(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seenLower = new Set<string>();
  for (const item of raw) {
    const normalized = normalizeExamCategoryName(item);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seenLower.has(key)) continue;
    seenLower.add(key);
    out.push(normalized);
    if (out.length >= MAX_EXAM_CATEGORIES) break;
  }
  return out;
}

export function sanitizeExamTags(raw: unknown, allowedTags?: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const allowedMap = allowedTags
    ? new Map(allowedTags.map((t) => [t.toLowerCase(), t]))
    : null;
  const out: string[] = [];
  const seenLower = new Set<string>();
  for (const item of raw) {
    const normalized = normalizeExamTagName(item);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (allowedMap && !allowedMap.has(key)) continue;
    if (seenLower.has(key)) continue;
    seenLower.add(key);
    out.push(allowedMap ? allowedMap.get(key)! : normalized);
    if (out.length >= MAX_EXAM_TAGS) break;
  }
  return out;
}

export function resolveExamCategory(
  examCategory: string | null | undefined,
  availableCategories: readonly string[]
): string {
  const normalized = normalizeExamCategoryName(examCategory);
  if (normalized) {
    const match = availableCategories.find(
      (c) => c.toLowerCase() === normalized.toLowerCase()
    );
    if (match) return match;
    return normalized;
  }
  return availableCategories[availableCategories.length - 1] || DEFAULT_EXAM_CATEGORY;
}
