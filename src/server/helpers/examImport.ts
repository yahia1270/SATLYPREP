/**
 * Full-length test import: turns a flat list of question rows (JSON or CSV, same columns as the
 * Question Bank import) into the 6 adaptive modules of a Digital SAT practice test.
 */
import {
  QUESTION_APPROVAL_WAITING,
  normalizeApprovalStatus,
} from '../../lib/questionApproval.ts';
import { SPR_QUESTION_TYPE } from '../../lib/studentProducedResponse.ts';

export type ExamModuleKey =
  | 'reading-writing-1'
  | 'reading-writing-2-easier'
  | 'reading-writing-2-harder'
  | 'math-1'
  | 'math-2-easier'
  | 'math-2-harder';

export const EXAM_MODULE_DEFS: Array<{
  key: ExamModuleKey;
  section: 'reading-writing' | 'math';
  moduleNumber: 1 | 2;
  variant: 'base' | 'easier' | 'harder';
  title: string;
  durationMinutes: number;
  required: number;
}> = [
  { key: 'reading-writing-1', section: 'reading-writing', moduleNumber: 1, variant: 'base', title: 'Reading & Writing — Module 1', durationMinutes: 32, required: 27 },
  { key: 'reading-writing-2-easier', section: 'reading-writing', moduleNumber: 2, variant: 'easier', title: 'Reading & Writing — Module 2 (Standard)', durationMinutes: 32, required: 27 },
  { key: 'reading-writing-2-harder', section: 'reading-writing', moduleNumber: 2, variant: 'harder', title: 'Reading & Writing — Module 2 (Upper Adaptive)', durationMinutes: 32, required: 27 },
  { key: 'math-1', section: 'math', moduleNumber: 1, variant: 'base', title: 'Math — Module 1', durationMinutes: 35, required: 22 },
  { key: 'math-2-easier', section: 'math', moduleNumber: 2, variant: 'easier', title: 'Math — Module 2 (Standard)', durationMinutes: 35, required: 22 },
  { key: 'math-2-harder', section: 'math', moduleNumber: 2, variant: 'harder', title: 'Math — Module 2 (Upper Adaptive)', durationMinutes: 35, required: 22 },
];

/**
 * Works out which module a row belongs to, from (in order) an explicit `module` column,
 * the `subtopic` label ("RW Module 2 (Harder)", "Math Module 1"…), or the code pattern
 * (RW-M1-…, RW-M2E-…, RW-M2-… / RW-M2H-…, M-M1-…, M-M2E-…, M-M2-…).
 */
export function resolveExamModuleKey(row: Record<string, unknown>): ExamModuleKey | null {
  const section = String(row.subjectSlug ?? '').trim() === 'math' ? 'math' : 'reading-writing';
  const parseLabel = (raw: unknown): ExamModuleKey | null => {
    const label = String(raw ?? '').toLowerCase().trim();
    if (!label) return null;
    if (/(module\s*1|^m?1$|\bm1\b)/.test(label)) return `${section}-1` as ExamModuleKey;
    if (/(module\s*2|^m?2|\bm2)/.test(label)) {
      if (/(easier|standard|lower|easy|\bm2e\b|2e\b)/.test(label)) return `${section}-2-easier` as ExamModuleKey;
      if (/(harder|upper|hard|\bm2h\b|2h\b)/.test(label)) return `${section}-2-harder` as ExamModuleKey;
    }
    return null;
  };
  const fromModule = parseLabel(row.module);
  if (fromModule) return fromModule;
  const fromSubtopic = parseLabel(row.subtopic);
  if (fromSubtopic) return fromSubtopic;

  const code = String(row.code ?? '').toUpperCase();
  if (/(^|-)M1-/.test(code)) return `${section}-1` as ExamModuleKey;
  if (/(^|-)M2E-/.test(code)) return `${section}-2-easier` as ExamModuleKey;
  if (/(^|-)M2H?-/.test(code)) return `${section}-2-harder` as ExamModuleKey;
  return null;
}

const strOrUndef = (v: unknown): string | undefined => {
  if (v === null || v === undefined) return undefined;
  const s = String(v);
  return s.trim() === '' ? undefined : s;
};
const boolOr = (v: unknown, fallback: boolean): boolean => {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return fallback;
};

/** Converts a template row into the Question Bank import row shape. */
export function normalizeExamImportRow(row: Record<string, unknown>, codePrefix: string) {
  const typeRaw = String(row.questionType ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const isSpr = ['student_produced_response', 'spr', 'grid_in', 'gridin', 'free_response'].includes(typeRaw);

  let correctChoice = strOrUndef(row.correctChoice);
  let acceptedAnswers: string | undefined;
  if (isSpr) {
    const acc = row.acceptedAnswers;
    acceptedAnswers = Array.isArray(acc)
      ? acc.map((a) => String(a).trim()).filter(Boolean).join('|')
      : strOrUndef(acc) ?? strOrUndef(row.correctAnswer) ?? correctChoice;
    correctChoice = undefined;
  } else if (correctChoice) {
    correctChoice = correctChoice.trim().toUpperCase();
  }

  const rawApproval = row.approvalStatus ?? (row.waitingForApproval ? QUESTION_APPROVAL_WAITING : undefined);
  const approvalStatus = normalizeApprovalStatus(rawApproval, 'approved');
  const code = `${codePrefix}${String(row.code ?? '').trim()}`;
  return {
    code,
    subjectSlug: strOrUndef(row.subjectSlug)?.trim(),
    domainSlug: strOrUndef(row.domainSlug)?.trim(),
    topicSlug: strOrUndef(row.topicSlug)?.trim(),
    difficulty: strOrUndef(row.difficulty)?.trim().toLowerCase(),
    questionType: isSpr ? SPR_QUESTION_TYPE : 'multiple_choice',
    passageText: strOrUndef(row.passageText),
    promptText: strOrUndef(row.promptText),
    choiceA: isSpr ? undefined : strOrUndef(row.choiceA),
    choiceB: isSpr ? undefined : strOrUndef(row.choiceB),
    choiceC: isSpr ? undefined : strOrUndef(row.choiceC),
    choiceD: isSpr ? undefined : strOrUndef(row.choiceD),
    correctChoice,
    acceptedAnswers,
    explanation: strOrUndef(row.explanation),
    hint:
      strOrUndef(row.hint) ??
      strOrUndef(row.sprHint) ??
      strOrUndef(row.spr_hint) ??
      (isSpr ? strOrUndef(row.hintA) ?? strOrUndef(row.wrongExplanationA) : undefined),
    hintA: strOrUndef(row.hintA),
    hintB: strOrUndef(row.hintB),
    hintC: strOrUndef(row.hintC),
    hintD: strOrUndef(row.hintD),
    // Exam questions default to unpublished so they stay out of the Question Bank.
    isPublished: approvalStatus === QUESTION_APPROVAL_WAITING ? false : boolOr(row.isPublished, false),
    approvalStatus,
    isPremium: boolOr(row.isPremium, false),
    diagramUrl: strOrUndef(row.diagramUrl),
    subtopic: strOrUndef(row.subtopic),
    desmosGuideText: strOrUndef(row.desmosGuideText),
    desmosImageUrl: strOrUndef(row.desmosImageUrl) ?? strOrUndef(row.desmos_image_url) ?? strOrUndef(row.desmosGuideMediaUrl),
    desmosGuideMediaUrl: strOrUndef(row.desmosGuideMediaUrl) ?? strOrUndef(row.desmosImageUrl) ?? strOrUndef(row.desmos_image_url),
    desmosGuideMediaType:
      row.desmosGuideMediaType === 'image' || row.desmosGuideMediaType === 'video'
        ? row.desmosGuideMediaType
        : undefined,
  };
}

/**
 * Default code prefix from a title: word initials plus any numbers, skipping generic words.
 * "SatlyPrep March-Style Adaptive Mock v3" → "MSAMV3-". Keeps imported codes unique per test.
 */
export function defaultCodePrefixFromTitle(title: string): string {
  const skip = new Set(['SATLYPREP', 'SATLY', 'SAT', 'THE', 'FULL', 'PRACTICE', 'TEST', 'DIGITAL']);
  const core = title
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((w) => w && !skip.has(w))
    .map((w) => (/^[A-Z]*\d+$/.test(w) ? w : w[0]))
    .join('')
    .slice(0, 12);
  return core ? `${core}-` : 'EXAM-';
}
