import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { questionAttempts, questions, subjects, topics } from '../../db/schema.ts';
import { isPlausibleSolveTime } from './answerTiming.ts';
import {
  buildSkillReport,
  resolveExpectedTimeSec,
  resolveSkillLabel,
  type SkillAttemptInput,
  type SkillReport,
} from '../../lib/skillPacing.ts';

/** Only the most recent attempts count, so the report follows the student's current level. */
export const SKILL_REPORT_ATTEMPT_WINDOW = 1500;

export type SkillReportSubject = 'math' | 'reading-writing';

/**
 * Weak-area and pacing report for one student, from their own question_attempts only
 * (question bank, FLASH and full-length tests). Reads nothing about other students.
 */
export async function getSkillReport(
  userId: number,
  subjectSlug?: SkillReportSubject
): Promise<SkillReport> {
  const rows = await db
    .select({
      isCorrect: questionAttempts.isCorrect,
      timeSpentMs: questionAttempts.timeSpentMs,
      skillTag: questions.skillTag,
      expectedTimeSec: questions.expectedTimeSec,
      difficulty: questions.difficulty,
      topicName: topics.name,
      subjectSlug: subjects.slug,
    })
    .from(questionAttempts)
    .innerJoin(questions, eq(questionAttempts.questionId, questions.id))
    .innerJoin(topics, eq(questions.topicId, topics.id))
    .innerJoin(subjects, eq(questions.subjectId, subjects.id))
    .where(
      subjectSlug
        ? and(eq(questionAttempts.userId, userId), eq(subjects.slug, subjectSlug))
        : eq(questionAttempts.userId, userId)
    )
    .orderBy(desc(questionAttempts.createdAt))
    .limit(SKILL_REPORT_ATTEMPT_WINDOW);

  const inputs: SkillAttemptInput[] = [];
  for (const r of rows) {
    inputs.push({
      skill: resolveSkillLabel(r.skillTag, r.topicName),
      subjectSlug: r.subjectSlug,
      topicName: r.topicName,
      isCorrect: r.isCorrect,
      timeSpentSec: isPlausibleSolveTime(r.timeSpentMs) ? r.timeSpentMs / 1000 : null,
      expectedTimeSec: resolveExpectedTimeSec({
        expectedTimeSec: r.expectedTimeSec,
        subjectSlug: r.subjectSlug,
        difficulty: r.difficulty,
      }),
    });
  }
  return buildSkillReport(inputs);
}
