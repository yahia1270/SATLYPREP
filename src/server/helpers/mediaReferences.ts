import { eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { answerChoices, questions } from '../../db/schema.ts';

export type QuestionMediaKind = 'diagram' | 'desmos';

export interface MediaRefQuestion {
  id: number;
  isPublished: boolean;
  isPremium: boolean;
  approvalStatus?: string | null;
}

const PATH: Record<QuestionMediaKind, string> = {
  diagram: '/diagrams/',
  desmos: '/desmos-media/',
};

/** POSIX/JS-compatible regex matching `/diagrams/<id>` followed by a non-digit or end. */
export function buildMediaRefPattern(kind: QuestionMediaKind, id: number): string {
  if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid media id.');
  return `${PATH[kind]}${id}([^0-9]|$)`;
}

/**
 * Every question whose content references the stored file. Server-side lookup only: nothing the
 * browser sends decides which questions count.
 */
export async function findQuestionsReferencingMedia(
  kind: QuestionMediaKind,
  id: number
): Promise<MediaRefQuestion[]> {
  const pattern = buildMediaRefPattern(kind, id);
  const cols =
    kind === 'diagram'
      ? [questions.diagramUrl, questions.passageText, questions.promptText, questions.explanation]
      : [
          questions.desmosImageUrl,
          questions.desmosGuideMediaUrl,
          questions.desmosGuideText,
          questions.explanation,
        ];
  const select = {
    id: questions.id,
    isPublished: questions.isPublished,
    isPremium: questions.isPremium,
    approvalStatus: questions.approvalStatus,
  };
  const direct = await db
    .select(select)
    .from(questions)
    .where(or(...cols.map((c) => sql`${c} ~ ${pattern}`)));

  // Diagrams may also be embedded in answer choices / wrong-answer explanations.
  const choiceHits =
    kind === 'diagram'
      ? await db
          .select({ questionId: answerChoices.questionId })
          .from(answerChoices)
          .where(
            or(
              sql`${answerChoices.choiceText} ~ ${pattern}`,
              sql`${answerChoices.wrongExplanation} ~ ${pattern}`
            )
          )
      : [];
  const known = new Set(direct.map((q) => q.id));
  const extraIds = [...new Set(choiceHits.map((c) => c.questionId))].filter((q) => !known.has(q));
  const extra = extraIds.length
    ? await db.select(select).from(questions).where(inArray(questions.id, extraIds))
    : [];
  void eq;
  return [...direct, ...extra];
}

export async function loadMediaFile(
  kind: QuestionMediaKind,
  id: number
): Promise<{ mimeType: string; data: Buffer } | null> {
  const { questionDiagrams, desmosGuideMedia } = await import('../../db/schema.ts');
  if (kind === 'diagram') {
    const [row] = await db
      .select({ mimeType: questionDiagrams.mimeType, d: questionDiagrams.imageDataBase64 })
      .from(questionDiagrams)
      .where(eq(questionDiagrams.id, id))
      .limit(1);
    if (!row || !/^image\/(png|jpeg|webp)$/.test(row.mimeType)) return null;
    return { mimeType: row.mimeType, data: Buffer.from(row.d, 'base64') };
  }
  const [row] = await db
    .select({ mimeType: desmosGuideMedia.mimeType, d: desmosGuideMedia.dataBase64 })
    .from(desmosGuideMedia)
    .where(eq(desmosGuideMedia.id, id))
    .limit(1);
  if (!row || !/^(?:image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm))$/.test(row.mimeType)) return null;
  return { mimeType: row.mimeType, data: Buffer.from(row.d, 'base64') };
}
