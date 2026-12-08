import { sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { MAX_PLAUSIBLE_SOLVE_MS, MIN_PLAUSIBLE_SOLVE_MS } from './answerTiming.ts';
import {
  analyzeQuestionStats,
  questionStatsPriority,
  type QuestionStatsFlag,
  type QuestionStatsInput,
  type QuestionStatsRow,
} from '../../lib/questionStats.ts';

export interface QuestionStatsQuery {
  subjectSlug?: 'math' | 'reading-writing';
  /** Only questions with at least this many first attempts (reported questions are always kept). */
  minAttempts?: number;
  flag?: QuestionStatsFlag | 'any';
  questionIds?: number[];
  sort?: 'priority' | 'accuracy' | 'attempts';
  limit?: number;
}

export interface QuestionStatsResult {
  totalQuestionsWithData: number;
  flaggedCounts: Record<QuestionStatsFlag, number>;
  rows: QuestionStatsRow[];
}

const STATS_ROW_LIMIT_MAX = 500;

/**
 * Per-question accuracy across students. Uses each student's FIRST attempt at a question only,
 * and leaves out admin accounts (their test answers would skew the numbers). All values are
 * bound parameters.
 */
export async function getQuestionStats(query: QuestionStatsQuery = {}): Promise<QuestionStatsResult> {
  const minAttempts = Math.max(1, Math.min(10_000, Math.floor(query.minAttempts ?? 1)));
  const limit = Math.max(1, Math.min(STATS_ROW_LIMIT_MAX, Math.floor(query.limit ?? 100)));
  const ids = query.questionIds?.filter((n) => Number.isInteger(n) && n > 0) ?? null;
  if (ids && ids.length === 0) {
    return { totalQuestionsWithData: 0, flaggedCounts: emptyFlagCounts(), rows: [] };
  }

  const filters: SQL[] = [sql`true`];
  if (query.subjectSlug) filters.push(sql`s.slug = ${query.subjectSlug}`);
  if (ids) filters.push(sql`q.id = ANY(${pgIntArray(ids)}::int[])`);
  const where = sql.join(filters, sql` AND `);
  const firstAttemptsFor = (idList: number[] | null) => sql`
    first_attempts AS (
      SELECT DISTINCT ON (qa.user_id, qa.question_id)
        qa.question_id, qa.selected_choice, qa.is_correct, qa.time_spent_ms
      FROM question_attempts qa
      JOIN users u ON u.id = qa.user_id
      WHERE u.role <> 'admin' ${idList ? sql`AND qa.question_id = ANY(${pgIntArray(idList)}::int[])` : sql``}
      ORDER BY qa.user_id, qa.question_id, qa.created_at ASC, qa.id ASC
    )`;

  const perQuestion = await db.execute(sql`
    WITH ${firstAttemptsFor(ids)},
    agg AS (
      SELECT question_id,
        count(*)::int AS attempts,
        count(*) FILTER (WHERE is_correct)::int AS correct,
        avg(time_spent_ms) FILTER (WHERE time_spent_ms BETWEEN ${MIN_PLAUSIBLE_SOLVE_MS} AND ${MAX_PLAUSIBLE_SOLVE_MS}) AS avg_ms,
        count(*) FILTER (WHERE selected_choice = 'A')::int AS a,
        count(*) FILTER (WHERE selected_choice = 'B')::int AS b,
        count(*) FILTER (WHERE selected_choice = 'C')::int AS c,
        count(*) FILTER (WHERE selected_choice = 'D')::int AS d
      FROM first_attempts GROUP BY question_id
    ),
    reports AS (
      SELECT question_id, count(*)::int AS open_reports
      FROM reported_questions WHERE status = 'open' GROUP BY question_id
    )
    SELECT q.id, q.code, q.difficulty, q.question_type, q.correct_choice, s.slug AS subject_slug, t.name AS topic_name,
      coalesce(agg.attempts, 0) AS attempts, coalesce(agg.correct, 0) AS correct, agg.avg_ms,
      coalesce(agg.a, 0) AS a, coalesce(agg.b, 0) AS b, coalesce(agg.c, 0) AS c, coalesce(agg.d, 0) AS d,
      coalesce(reports.open_reports, 0) AS open_reports
    FROM questions q
    JOIN subjects s ON s.id = q.subject_id
    JOIN topics t ON t.id = q.topic_id
    LEFT JOIN agg ON agg.question_id = q.id
    LEFT JOIN reports ON reports.question_id = q.id
    WHERE ${where}
      AND (coalesce(agg.attempts, 0) >= ${minAttempts} OR coalesce(reports.open_reports, 0) > 0)
  `);

  type Row = {
    id: number; code: string; difficulty: string; question_type: string; correct_choice: string; subject_slug: string; topic_name: string;
    attempts: number; correct: number; avg_ms: string | number | null; a: number; b: number; c: number; d: number;
    open_reports: number;
  };
  const rows = perQuestion.rows as Row[];
  if (rows.length === 0) return { totalQuestionsWithData: 0, flaggedCounts: emptyFlagCounts(), rows: [] };

  const qIds = rows.map((r) => Number(r.id));
  const wrongRes = await db.execute(sql`
    WITH ${firstAttemptsFor(qIds)}
    SELECT question_id, selected_choice AS answer, count(*)::int AS n
    FROM first_attempts
    WHERE NOT is_correct
    GROUP BY question_id, selected_choice
  `);
  const wrongByQ = new Map<number, Array<{ answer: string; count: number }>>();
  for (const w of wrongRes.rows as Array<{ question_id: number; answer: string; n: number }>) {
    const list = wrongByQ.get(Number(w.question_id)) ?? [];
    list.push({ answer: String(w.answer).slice(0, 40), count: Number(w.n) });
    wrongByQ.set(Number(w.question_id), list);
  }

  const analyzed = rows.map((r) => {
    const isMc = r.question_type !== 'student_produced_response';
    const input: QuestionStatsInput = {
      questionId: Number(r.id),
      code: r.code,
      difficulty: r.difficulty,
      questionType: r.question_type,
      correctAnswer: r.correct_choice,
      subjectSlug: r.subject_slug,
      topicName: r.topic_name,
      attempts: Number(r.attempts),
      correct: Number(r.correct),
      avgTimeSec: r.avg_ms === null ? null : Math.round(Number(r.avg_ms) / 100) / 10,
      wrongAnswers: wrongByQ.get(Number(r.id)) ?? [],
      ...(isMc ? { choiceCounts: { A: Number(r.a), B: Number(r.b), C: Number(r.c), D: Number(r.d) } } : {}),
      openReports: Number(r.open_reports),
    };
    return analyzeQuestionStats(input);
  });

  const flaggedCounts = emptyFlagCounts();
  for (const row of analyzed) for (const f of row.flags) flaggedCounts[f] += 1;

  const filtered = analyzed.filter((row) => {
    if (!query.flag) return true;
    if (query.flag === 'any') return row.flags.length > 0;
    return row.flags.includes(query.flag);
  });

  const sort = query.sort ?? 'priority';
  filtered.sort((a, b) => {
    if (sort === 'accuracy') return a.accuracyPct - b.accuracyPct || b.attempts - a.attempts;
    if (sort === 'attempts') return b.attempts - a.attempts || a.accuracyPct - b.accuracyPct;
    return questionStatsPriority(b) - questionStatsPriority(a) || b.attempts - a.attempts || a.accuracyPct - b.accuracyPct;
  });

  return { totalQuestionsWithData: analyzed.length, flaggedCounts, rows: filtered.slice(0, limit) };
}

/** Postgres array literal for a bound parameter (values are validated integers). */
function pgIntArray(values: number[]): string {
  return `{${values.filter((n) => Number.isSafeInteger(n)).join(',')}}`;
}

function emptyFlagCounts(): Record<QuestionStatsFlag, number> {
  return { possible_wrong_key: 0, harder_than_label: 0, easier_than_label: 0, open_reports: 0 };
}
