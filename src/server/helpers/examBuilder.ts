import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { examModules, examQuestions, exams, questions, subjects } from '../../db/schema.ts';
import { questionTemplateKey } from '../../lib/questionTemplates.ts';

/** Required question counts per Digital SAT module. */
export const REQUIRED_MODULE_QUESTION_COUNT: Record<string, number> = {
  'reading-writing': 27,
  math: 22,
};

export const CANONICAL_EXAM_MODULES = [
  { section: 'reading-writing', moduleNumber: 1, variant: 'base', title: 'Reading & Writing — Module 1', durationMinutes: 32 },
  { section: 'reading-writing', moduleNumber: 2, variant: 'easier', title: 'Reading & Writing — Module 2 (Standard)', durationMinutes: 32 },
  { section: 'reading-writing', moduleNumber: 2, variant: 'harder', title: 'Reading & Writing — Module 2 (Upper Adaptive)', durationMinutes: 32 },
  { section: 'math', moduleNumber: 1, variant: 'base', title: 'Math — Module 1', durationMinutes: 35 },
  { section: 'math', moduleNumber: 2, variant: 'easier', title: 'Math — Module 2 (Standard)', durationMinutes: 35 },
  { section: 'math', moduleNumber: 2, variant: 'harder', title: 'Math — Module 2 (Upper Adaptive)', durationMinutes: 35 },
] as const;

export function requiredQuestionCountForModule(mod: { section: string; questionCount: number }) {
  return REQUIRED_MODULE_QUESTION_COUNT[mod.section] ?? mod.questionCount;
}

/** Difficulty preference order per module variant. Earlier = preferred. */
const VARIANT_DIFFICULTY_PREFERENCE: Record<string, string[]> = {
  harder: ['hard', 'boss', 'medium', 'easy'],
  easier: ['easy', 'medium', 'hard', 'boss'],
};

/** Target mix for the routing (Module 1 / "base") module. */
const BASE_MIX: Array<{ difficulty: string; share: number }> = [
  { difficulty: 'easy', share: 0.3 },
  { difficulty: 'medium', share: 0.4 },
  { difficulty: 'hard', share: 0.3 },
];

const DIFFICULTY_RANK: Record<string, number> = { easy: 0, medium: 1, hard: 2, boss: 3 };

export interface ModuleFillReport {
  moduleId: number;
  title: string;
  section: string;
  variant: string;
  required: number;
  before: number;
  added: number;
  after: number;
  short: number;
}

type Candidate = {
  id: number;
  difficulty: string;
  promptText: string;
  passageText: string | null;
  isPremium: boolean;
};

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Ranks candidates: unused-elsewhere first, then (for free exams) non-premium first, then a
 * fresh template group, then random. Difficulty filtering is done by the caller.
 */
function rankCandidates(
  pool: Candidate[],
  opts: { usedElsewhere: Set<number>; preferFree: boolean; usedTemplates: Set<string> }
): Candidate[] {
  return shuffle(pool)
    .map((q) => ({
      q,
      score:
        (opts.usedElsewhere.has(q.id) ? 4 : 0) +
        (opts.preferFree && q.isPremium ? 2 : 0) +
        (opts.usedTemplates.has(questionTemplateKey(q.promptText, q.passageText)) ? 1 : 0),
    }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.q);
}

function takeFrom(
  pool: Candidate[],
  n: number,
  taken: Set<number>,
  usedTemplates: Set<string>
): Candidate[] {
  const out: Candidate[] = [];
  // first pass: distinct template groups only
  for (const q of pool) {
    if (out.length >= n) break;
    if (taken.has(q.id)) continue;
    const key = questionTemplateKey(q.promptText, q.passageText);
    if (usedTemplates.has(key)) continue;
    out.push(q);
    taken.add(q.id);
    usedTemplates.add(key);
  }
  // second pass: allow template repeats if the bank is too small
  for (const q of pool) {
    if (out.length >= n) break;
    if (taken.has(q.id)) continue;
    out.push(q);
    taken.add(q.id);
    usedTemplates.add(questionTemplateKey(q.promptText, q.passageText));
  }
  return out;
}

/**
 * Tops up every module of an exam to its required question count from the published question
 * bank (creating any missing canonical modules first). Existing assignments are kept.
 */
export async function autoFillExamModules(examId: number): Promise<ModuleFillReport[]> {
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  if (!exam) throw new Error('Exam not found.');

  let mods = await db.select().from(examModules).where(eq(examModules.examId, examId));
  const defaultRoutingPct = mods[0]?.routingThresholdPct ?? 65;
  const existingKeys = new Set(mods.map((m) => `${m.section}|${m.moduleNumber}|${m.variant}`));
  const missingDefs = CANONICAL_EXAM_MODULES.filter(
    (d) => !existingKeys.has(`${d.section}|${d.moduleNumber}|${d.variant}`)
  );
  if (missingDefs.length > 0) {
    await db.insert(examModules).values(
      missingDefs.map((d) => ({
        examId,
        section: d.section,
        moduleNumber: d.moduleNumber,
        variant: d.variant,
        title: d.title,
        durationMinutes: d.durationMinutes,
        questionCount: REQUIRED_MODULE_QUESTION_COUNT[d.section],
        routingThresholdPct: defaultRoutingPct,
      }))
    );
    mods = await db.select().from(examModules).where(eq(examModules.examId, examId));
  }

  const allSubjects = await db.select().from(subjects);
  const subjectIdBySlug = new Map(allSubjects.map((s) => [s.slug, s.id]));

  const modIds = mods.map((m) => m.id);
  const existing =
    modIds.length > 0
      ? await db
          .select({
            moduleId: examQuestions.moduleId,
            questionId: examQuestions.questionId,
            questionOrder: examQuestions.questionOrder,
          })
          .from(examQuestions)
          .where(inArray(examQuestions.moduleId, modIds))
      : [];

  // Questions used by *other* exams are de-prioritised so tests don't overlap.
  const otherExamRows = await db
    .select({ questionId: examQuestions.questionId })
    .from(examQuestions)
    .innerJoin(examModules, eq(examQuestions.moduleId, examModules.id))
    .where(ne(examModules.examId, examId));
  const usedElsewhere = new Set(otherExamRows.map((r) => r.questionId));

  const taken = new Set(existing.map((r) => r.questionId));
  const reports: ModuleFillReport[] = [];

  const candidatesBySection = new Map<string, Candidate[]>();
  const loadCandidates = async (section: string) => {
    if (candidatesBySection.has(section)) return candidatesBySection.get(section)!;
    const subjectId = subjectIdBySlug.get(section);
    const rows = subjectId
      ? await db
          .select({
            id: questions.id,
            difficulty: questions.difficulty,
            promptText: questions.promptText,
            passageText: questions.passageText,
            isPremium: questions.isPremium,
          })
          .from(questions)
          .where(
            and(
              eq(questions.subjectId, subjectId),
              eq(questions.isPublished, true),
              eq(questions.approvalStatus, 'approved')
            )
          )
      : [];
    candidatesBySection.set(section, rows);
    return rows;
  };

  // Track template groups already used anywhere in this exam (per section).
  const usedTemplatesBySection = new Map<string, Set<string>>();

  // Fill Module 1 first, then harder, then easier, so each gets its preferred pool.
  const order = (v: string) => (v === 'base' ? 0 : v === 'harder' ? 1 : 2);
  const sortedMods = [...mods].sort(
    (a, b) => a.section.localeCompare(b.section) || order(a.variant) - order(b.variant)
  );

  for (const mod of sortedMods) {
    const required = requiredQuestionCountForModule(mod);
    const current = existing.filter((r) => r.moduleId === mod.id);
    const before = current.length;
    const need = Math.max(0, required - before);
    const pool = await loadCandidates(mod.section);
    if (!usedTemplatesBySection.has(mod.section)) {
      usedTemplatesBySection.set(mod.section, new Set());
    }
    const usedTemplates = usedTemplatesBySection.get(mod.section)!;
    const byId = new Map(pool.map((q) => [q.id, q]));
    for (const r of current) {
      const q = byId.get(r.questionId);
      if (q) usedTemplates.add(questionTemplateKey(q.promptText, q.passageText));
    }

    const rankOpts = { usedElsewhere, preferFree: !exam.isPremium, usedTemplates };
    let picked: Candidate[] = [];
    if (need > 0) {
      if (mod.variant === 'base') {
        for (const mix of BASE_MIX) {
          const tier = rankCandidates(
            pool.filter((q) => q.difficulty === mix.difficulty),
            rankOpts
          );
          picked.push(...takeFrom(tier, Math.round(need * mix.share), taken, usedTemplates));
        }
      } else {
        const pref = VARIANT_DIFFICULTY_PREFERENCE[mod.variant] ?? ['medium', 'easy', 'hard', 'boss'];
        for (const difficulty of pref) {
          if (picked.length >= need) break;
          const tier = rankCandidates(pool.filter((q) => q.difficulty === difficulty), rankOpts);
          picked.push(...takeFrom(tier, need - picked.length, taken, usedTemplates));
        }
      }
      // Anything still missing: take from the whole pool.
      if (picked.length < need) {
        picked.push(
          ...takeFrom(rankCandidates(pool, rankOpts), need - picked.length, taken, usedTemplates)
        );
      }
      picked = picked.slice(0, need);
      // Within the new block, order easy → hard like the real test.
      picked.sort(
        (a, b) => (DIFFICULTY_RANK[a.difficulty] ?? 1) - (DIFFICULTY_RANK[b.difficulty] ?? 1)
      );

      const startOrder = current.reduce((max, r) => Math.max(max, r.questionOrder), 0);
      if (picked.length > 0) {
        await db.insert(examQuestions).values(
          picked.map((q, i) => ({
            moduleId: mod.id,
            questionId: q.id,
            questionOrder: startOrder + i + 1,
          }))
        );
      }
    }

    if (mod.questionCount !== required) {
      await db.update(examModules).set({ questionCount: required }).where(eq(examModules.id, mod.id));
    }

    const after = before + picked.length;
    reports.push({
      moduleId: mod.id,
      title: mod.title,
      section: mod.section,
      variant: mod.variant,
      required,
      before,
      added: picked.length,
      after,
      short: Math.max(0, required - after),
    });
  }

  // Keep exams.totalQuestions in sync with the 4-module test-taker total (27+27+22+22 = 98 when full)
  const testRunTotal = reports
    .filter((r) => r.variant === 'base' || r.variant === 'harder')
    .reduce((sum, r) => sum + Math.min(r.after, r.required), 0);
  if (testRunTotal > 0 && exam.totalQuestions !== testRunTotal) {
    await db.update(exams).set({ totalQuestions: testRunTotal }).where(eq(exams.id, examId));
  }

  return reports;
}

/**
 * Returns modules of an exam that are missing or have fewer questions than required (27 RW / 22 Math).
 */
export async function getShortExamModules(examId: number) {
  const mods = await db.select().from(examModules).where(eq(examModules.examId, examId));
  if (mods.length === 0) return [{ moduleId: 0, title: 'Exam has no modules', required: 1, actual: 0 }];
  const counts = await db
    .select({ moduleId: examQuestions.moduleId, n: sql<number>`count(*)::int` })
    .from(examQuestions)
    .where(inArray(examQuestions.moduleId, mods.map((m) => m.id)))
    .groupBy(examQuestions.moduleId);
  const countMap = new Map(counts.map((c) => [c.moduleId, Number(c.n)]));

  const existingKeys = new Set(mods.map((m) => `${m.section}|${m.moduleNumber}|${m.variant}`));
  const missingModules = CANONICAL_EXAM_MODULES.filter(
    (d) => !existingKeys.has(`${d.section}|${d.moduleNumber}|${d.variant}`)
  ).map((d) => ({
    moduleId: 0,
    title: d.title,
    required: REQUIRED_MODULE_QUESTION_COUNT[d.section],
    actual: 0,
  }));

  const shortExisting = mods
    .map((m) => {
      const required = Math.max(m.questionCount, requiredQuestionCountForModule(m));
      return { moduleId: m.id, title: m.title, required, actual: countMap.get(m.id) ?? 0 };
    })
    .filter((m) => m.actual < m.required);

  return [...missingModules, ...shortExisting];
}

/** Exam ids (from the given list) whose every module is fully stocked. */
export async function filterCompleteExamIds(examIds: number[]): Promise<Set<number>> {
  const complete = new Set<number>();
  for (const id of examIds) {
    const short = await getShortExamModules(id);
    if (short.length === 0) complete.add(id);
  }
  return complete;
}

/**
 * Idempotently populates any existing exams that currently have 0 assigned questions when the
 * published Question Bank already has enough questions for a full 6-module SAT (81 RW, 66 Math).
 */
export async function backfillEmptyExamsIfReady(): Promise<void> {
  const allExams = await db.select({ id: exams.id }).from(exams).orderBy(exams.id);
  if (allExams.length === 0) return;

  const [rwSubject, mathSubject] = await Promise.all([
    db.select({ id: subjects.id }).from(subjects).where(eq(subjects.slug, 'reading-writing')).limit(1),
    db.select({ id: subjects.id }).from(subjects).where(eq(subjects.slug, 'math')).limit(1),
  ]);
  const rwSubjectId = rwSubject[0]?.id;
  const mathSubjectId = mathSubject[0]?.id;
  if (!rwSubjectId || !mathSubjectId) return;

  const [[rwCountRow], [mathCountRow]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(questions)
      .where(
        and(
          eq(questions.subjectId, rwSubjectId),
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, 'approved')
        )
      ),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(questions)
      .where(
        and(
          eq(questions.subjectId, mathSubjectId),
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, 'approved')
        )
      ),
  ]);

  if (Number(rwCountRow?.n ?? 0) < 81 || Number(mathCountRow?.n ?? 0) < 66) {
    return;
  }

  for (const ex of allExams) {
    const mods = await db
      .select({ id: examModules.id })
      .from(examModules)
      .where(eq(examModules.examId, ex.id));
    if (mods.length === 0) {
      await autoFillExamModules(ex.id);
      continue;
    }
    const [assigned] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(examQuestions)
      .where(inArray(examQuestions.moduleId, mods.map((m) => m.id)));
    if (Number(assigned?.n ?? 0) === 0) {
      await autoFillExamModules(ex.id);
    }
  }
}
