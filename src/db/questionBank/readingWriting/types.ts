export type RWDifficulty = 'easy' | 'medium' | 'hard';
export type ChoiceLabel = 'A' | 'B' | 'C' | 'D';

/**
 * Authoring shape for one Reading & Writing question.
 *
 * Formatting rules (matched to how MathText / parseExplanationSteps render):
 * - Blanks are written as "______" (six underscores), like the Digital SAT.
 * - Paragraph breaks use "\n\n"; bulleted notes use "• " at the start of a line.
 * - Never use a literal dollar sign: the renderer treats "$" as a math delimiter.
 * - `explanation` is an ordered list of steps; it is serialized as "Step 1: ...\n\nStep 2: ..."
 *   so the app's step-by-step explanation viewer splits it correctly.
 * - `hints` holds the "why this is wrong" note for each choice; leave the correct choice as ''.
 */
export interface RWQuestionDef {
  /** Unique suffix; combined with the topic prefix to build the final code (e.g. RW-WIC-001). */
  n: number;
  difficulty: RWDifficulty;
  passage: string;
  prompt: string;
  choices: [string, string, string, string];
  answer: ChoiceLabel;
  explanation: string[];
  hints: [string, string, string, string];
  subtopic?: string;
}

export interface RWTopicBank {
  domainSlug: string;
  topicSlug: string;
  codePrefix: string;
  questions: RWQuestionDef[];
}

/** Flat row shape accepted by POST /api/admin/questions/import (and the admin CSV importer). */
export interface RWImportRow {
  code: string;
  subjectSlug: 'reading-writing';
  domainSlug: string;
  topicSlug: string;
  difficulty: RWDifficulty;
  passageText: string;
  promptText: string;
  choiceA: string;
  choiceB: string;
  choiceC: string;
  choiceD: string;
  correctChoice: ChoiceLabel;
  explanation: string;
  hintA: string;
  hintB: string;
  hintC: string;
  hintD: string;
  isPublished: boolean;
  isPremium: boolean;
  subtopic: string;
  sourceInfo: string;
}
