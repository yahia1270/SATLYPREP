import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { examAttempts, examModules, examQuestions } from '../../db/schema.ts';

/**
 * True when the student has an in-progress exam attempt whose exam contains this question.
 * Used to withhold Desmos solutions (and their media URLs) until the exam is finished.
 */
export async function isQuestionInActiveExam(userId: number, questionId: number): Promise<boolean> {
  const rows = await db
    .select({ id: examAttempts.id })
    .from(examAttempts)
    .innerJoin(examModules, eq(examModules.examId, examAttempts.examId))
    .innerJoin(examQuestions, eq(examQuestions.moduleId, examModules.id))
    .where(
      and(
        eq(examAttempts.userId, userId),
        eq(examAttempts.status, 'in_progress'),
        eq(examQuestions.questionId, questionId)
      )
    )
    .limit(1);
  return rows.length > 0;
}

/** Batch form: the subset of `questionIds` contained in an in-progress exam of this user. */
export async function getExamLockedQuestionIds(
  userId: number,
  questionIds: number[]
): Promise<Set<number>> {
  if (questionIds.length === 0) return new Set();
  const rows = await db
    .select({ questionId: examQuestions.questionId })
    .from(examAttempts)
    .innerJoin(examModules, eq(examModules.examId, examAttempts.examId))
    .innerJoin(examQuestions, eq(examQuestions.moduleId, examModules.id))
    .where(
      and(
        eq(examAttempts.userId, userId),
        eq(examAttempts.status, 'in_progress'),
        inArray(examQuestions.questionId, questionIds)
      )
    );
  return new Set(rows.map((r) => r.questionId));
}
