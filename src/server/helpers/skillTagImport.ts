import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { questions } from '../../db/schema.ts';
import {
  EXPECTED_TIME_MAX_SEC,
  EXPECTED_TIME_MIN_SEC,
  SKILL_TAG_MAX_LENGTH,
  normalizeSkillTag,
  parseExpectedTimeSec,
} from '../../lib/skillPacing.ts';

/** Optional skill tag field: blank -> null; rejects tags that are too long or have odd characters. */
export const skillTagField = z
  .unknown()
  .transform((v, ctx) => {
    const n = normalizeSkillTag(v);
    if (n === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `Skill tag must be at most ${SKILL_TAG_MAX_LENGTH} characters of plain text (no < > { } quotes or backslashes).`,
      });
      return z.NEVER;
    }
    return n;
  })
  .optional();

/** Optional expected time in whole seconds: blank -> null. */
export const expectedTimeField = z
  .unknown()
  .transform((v, ctx) => {
    const n = parseExpectedTimeSec(v);
    if (n === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `Expected time must be a whole number of seconds from ${EXPECTED_TIME_MIN_SEC} to ${EXPECTED_TIME_MAX_SEC}.`,
      });
      return z.NEVER;
    }
    return n;
  })
  .optional();

export const SKILL_TAG_IMPORT_MAX_ROWS = 10_000;

const rowSchema = z.object({
  code: z.string().trim().min(2).max(80),
  skillTag: skillTagField,
  expectedTimeSec: expectedTimeField,
});

export type SkillTagImportResult =
  | { ok: false; error: string }
  | {
      ok: true;
      dryRun: boolean;
      totalRows: number;
      updated: number;
      wouldUpdate: number;
      unchanged: number;
      notFound: string[];
      notFoundCount: number;
      errors: Array<{ row: number; code?: string; message: string }>;
      errorCount: number;
    };

/**
 * Sets skill_tag / expected_time_sec by question code. A missing key leaves that value alone;
 * a blank value clears it (the topic name and default SAT pace are used instead). Only these two
 * columns (and updated_at) are ever written.
 */
export async function applySkillTagImport(
  rawRows: unknown,
  { dryRun }: { dryRun: boolean }
): Promise<SkillTagImportResult> {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return { ok: false, error: 'No rows provided.' };
  if (rawRows.length > SKILL_TAG_IMPORT_MAX_ROWS) {
    return { ok: false, error: `At most ${SKILL_TAG_IMPORT_MAX_ROWS} rows per upload.` };
  }

  const errors: Array<{ row: number; code?: string; message: string }> = [];
  const byCode = new Map<string, { row: number; skillTag?: string | null; expectedTimeSec?: number | null }>();
  rawRows.forEach((raw, i) => {
    const parsed = rowSchema.safeParse(raw);
    const rawCode =
      raw && typeof raw === 'object' && 'code' in raw
        ? String((raw as { code?: unknown }).code ?? '').trim().slice(0, 80)
        : '';
    if (!parsed.success) {
      errors.push({ row: i + 1, ...(rawCode ? { code: rawCode } : {}), message: parsed.error.issues[0]?.message || 'Invalid row.' });
      return;
    }
    const { code, skillTag, expectedTimeSec } = parsed.data;
    if (skillTag === undefined && expectedTimeSec === undefined) {
      errors.push({ row: i + 1, code, message: 'Row has neither skillTag nor expectedTimeSec.' });
      return;
    }
    const first = byCode.get(code);
    if (first) {
      errors.push({ row: i + 1, code, message: `Duplicate code (first seen on row ${first.row}).` });
      return;
    }
    byCode.set(code, { row: i + 1, skillTag, expectedTimeSec });
  });

  const codes = Array.from(byCode.keys());
  const existing: Array<{ id: number; code: string; skillTag: string | null; expectedTimeSec: number | null }> = [];
  for (let i = 0; i < codes.length; i += 1000) {
    existing.push(
      ...(await db
        .select({
          id: questions.id,
          code: questions.code,
          skillTag: questions.skillTag,
          expectedTimeSec: questions.expectedTimeSec,
        })
        .from(questions)
        .where(inArray(questions.code, codes.slice(i, i + 1000))))
    );
  }
  const existingByCode = new Map(existing.map((q) => [q.code, q]));
  const notFound = codes.filter((c) => !existingByCode.has(c));

  const changes: Array<{ id: number; set: { skillTag?: string | null; expectedTimeSec?: number | null } }> = [];
  let unchanged = 0;
  for (const [code, item] of byCode) {
    const q = existingByCode.get(code);
    if (!q) continue;
    const set: { skillTag?: string | null; expectedTimeSec?: number | null } = {};
    if (item.skillTag !== undefined && item.skillTag !== q.skillTag) set.skillTag = item.skillTag;
    if (item.expectedTimeSec !== undefined && item.expectedTimeSec !== q.expectedTimeSec) {
      set.expectedTimeSec = item.expectedTimeSec;
    }
    if (Object.keys(set).length === 0) unchanged += 1;
    else changes.push({ id: q.id, set });
  }

  if (!dryRun && changes.length > 0) {
    await db.transaction(async (tx) => {
      const CONCURRENCY = 25;
      for (let i = 0; i < changes.length; i += CONCURRENCY) {
        await Promise.all(
          changes
            .slice(i, i + CONCURRENCY)
            .map(({ id, set }) =>
              tx.update(questions).set({ ...set, updatedAt: new Date() }).where(eq(questions.id, id))
            )
        );
      }
    });
  }

  return {
    ok: true,
    dryRun,
    totalRows: rawRows.length,
    updated: dryRun ? 0 : changes.length,
    wouldUpdate: changes.length,
    unchanged,
    notFound: notFound.slice(0, 200),
    notFoundCount: notFound.length,
    errors: errors.slice(0, 200),
    errorCount: errors.length,
  };
}
