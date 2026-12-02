import { and, eq } from 'drizzle-orm';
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
