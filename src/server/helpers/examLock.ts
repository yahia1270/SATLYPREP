import { getExamLockedQuestionIds } from './dbPermissions.ts';

/** True when the student has an in-progress exam containing this question. */
export async function isQuestionInActiveExam(userId: number, questionId: number): Promise<boolean> {
  return (await getExamLockedQuestionIds(userId)).has(questionId);
}

/** The subset of `questionIds` that sit in an in-progress exam of this student. */
export async function getExamLockedAmong(userId: number, questionIds: number[]): Promise<Set<number>> {
  if (questionIds.length === 0) return new Set();
  const locked = await getExamLockedQuestionIds(userId);
  return new Set(questionIds.filter((id) => locked.has(id)));
}
