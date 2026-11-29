import { sql } from 'drizzle-orm';
import { questions } from '../../db/schema.ts';

/**
 * Shared SQL expression indicating whether a question has an admin-uploaded Desmos guide
 * (image/video URL or text), without selecting the URL or guide body itself in list queries.
 */
export const HAS_DESMOS_GUIDE_SQL = sql<boolean>`(${questions.desmosImageUrl} IS NOT NULL OR ${questions.desmosGuideMediaUrl} IS NOT NULL OR NULLIF(btrim(${questions.desmosGuideText}), '') IS NOT NULL)`;

/**
 * Explicit column selection for list, drill, exam, and practice-session queries.
 * Intentionally omits `desmos_image_url`, `desmos_guide_media_url`, `desmos_guide_text`,
 * and `desmos_guide_media_type` so they are only fetched on demand when a student
 * clicks "Show how to solve with Desmos" / opens the explanation.
 */
export const QUESTION_LIST_COLUMNS = {
  id: questions.id,
  code: questions.code,
  subjectId: questions.subjectId,
  domainId: questions.domainId,
  topicId: questions.topicId,
  subtopic: questions.subtopic,
  difficulty: questions.difficulty,
  questionType: questions.questionType,
  passageText: questions.passageText,
  promptText: questions.promptText,
  diagramUrl: questions.diagramUrl,
  correctChoice: questions.correctChoice,
  explanation: questions.explanation,
  hint: questions.hint,
  sourceInfo: questions.sourceInfo,
  isPublished: questions.isPublished,
  approvalStatus: questions.approvalStatus,
  isPremium: questions.isPremium,
  createdAt: questions.createdAt,
  updatedAt: questions.updatedAt,
  hasDesmosGuide: HAS_DESMOS_GUIDE_SQL,
};

/**
 * Minimal columns fetched only on demand when opening the Desmos solution guide.
 */
export const QUESTION_DESMOS_GUIDE_COLUMNS = {
  id: questions.id,
  code: questions.code,
  isPublished: questions.isPublished,
  approvalStatus: questions.approvalStatus,
  isPremium: questions.isPremium,
  desmosImageUrl: questions.desmosImageUrl,
  desmosGuideMediaUrl: questions.desmosGuideMediaUrl,
  desmosGuideMediaType: questions.desmosGuideMediaType,
  desmosGuideText: questions.desmosGuideText,
};
