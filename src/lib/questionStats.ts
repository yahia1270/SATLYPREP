/**
 * Per-question accuracy statistics for admins: spots likely wrong answer keys and difficulty
 * labels that don't match how students actually do. Pure functions, unit-tested.
 *
 * Inputs are FIRST attempts only (one per student per question), so retries after seeing the
 * explanation don't inflate accuracy.
 */

export type StatsDifficulty = 'easy' | 'medium' | 'hard' | 'boss';

export interface QuestionStatsInput {
  questionId: number;
  code: string;
  difficulty: string;
  questionType: string;
  /** The keyed answer ("A"-"D", or accepted grid-in answers). Admin-only data. */
  correctAnswer: string;
  subjectSlug: string;
  topicName: string;
  attempts: number;
  correct: number;
  avgTimeSec: number | null;
  /** Wrong answers given by students, most common first (choice letter or grid-in value). */
  wrongAnswers: Array<{ answer: string; count: number }>;
  /** Multiple choice only: how many students picked each letter. */
  choiceCounts?: Partial<Record<'A' | 'B' | 'C' | 'D', number>>;
  openReports: number;
}

export type QuestionStatsFlag = 'possible_wrong_key' | 'harder_than_label' | 'easier_than_label' | 'open_reports';

export interface QuestionStatsRow extends QuestionStatsInput {
  accuracyPct: number;
  topWrongAnswer: string | null;
  topWrongAnswerPct: number | null;
  suggestedDifficulty: 'easy' | 'medium' | 'hard' | null;
  flags: QuestionStatsFlag[];
}

/** Below this many first attempts, accuracy is too noisy to flag anything. */
export const MIN_ATTEMPTS_FOR_FLAGS = 10;

// Accuracy bands the labels should roughly match (official SAT: easy questions are answered
// correctly by most students, hard ones by a minority).
const EASY_MIN_PCT = 50; // an "easy" question most students miss is mislabeled
const MEDIUM_MIN_PCT = 25;
const MEDIUM_MAX_PCT = 92;
const HARD_MAX_PCT = 85; // a "hard" question nearly everyone gets is mislabeled

const WRONG_KEY_TOP_WRONG_MIN_PCT = 35;
const WRONG_KEY_MC_ACCURACY_BELOW_PCT = 20; // below random guessing on 4 choices

export function suggestDifficultyFromAccuracy(accuracyPct: number): 'easy' | 'medium' | 'hard' {
  if (accuracyPct >= 75) return 'easy';
  if (accuracyPct >= 45) return 'medium';
  return 'hard';
}

export function analyzeQuestionStats(input: QuestionStatsInput): QuestionStatsRow {
  const attempts = Math.max(0, input.attempts);
  const accuracyPct = attempts > 0 ? Math.round((input.correct / attempts) * 100) : 0;
  const wrong = [...input.wrongAnswers].sort((a, b) => b.count - a.count || a.answer.localeCompare(b.answer));
  const top = wrong[0] ?? null;
  const topWrongAnswerPct = top && attempts > 0 ? Math.round((top.count / attempts) * 100) : null;
  const enough = attempts >= MIN_ATTEMPTS_FOR_FLAGS;
  const flags: QuestionStatsFlag[] = [];

  if (enough) {
    const isMc = input.questionType !== 'student_produced_response';
    const popularWrong =
      top !== null && top.count > input.correct && top.count * 100 >= WRONG_KEY_TOP_WRONG_MIN_PCT * attempts;
    // Below random guessing; hard questions with strong distractors can legitimately be there.
    const isHardLabel = input.difficulty === 'hard' || input.difficulty === 'boss';
    const belowChance =
      isMc && !isHardLabel && input.correct * 100 < WRONG_KEY_MC_ACCURACY_BELOW_PCT * attempts;
    if (popularWrong || belowChance) flags.push('possible_wrong_key');

    const d = input.difficulty;
    if ((d === 'easy' && accuracyPct < EASY_MIN_PCT) || (d === 'medium' && accuracyPct < MEDIUM_MIN_PCT)) {
      flags.push('harder_than_label');
    }
    if (((d === 'hard' || d === 'boss') && accuracyPct > HARD_MAX_PCT) || (d === 'medium' && accuracyPct > MEDIUM_MAX_PCT)) {
      flags.push('easier_than_label');
    }
  }
  if (input.openReports > 0) flags.push('open_reports');

  return {
    ...input,
    wrongAnswers: wrong.slice(0, 5),
    accuracyPct,
    topWrongAnswer: top?.answer ?? null,
    topWrongAnswerPct,
    suggestedDifficulty: enough ? suggestDifficultyFromAccuracy(accuracyPct) : null,
    flags,
  };
}

const flagWeight: Record<QuestionStatsFlag, number> = {
  possible_wrong_key: 100,
  open_reports: 40,
  harder_than_label: 20,
  easier_than_label: 20,
};

/** Most urgent first: likely wrong keys, then reported, then difficulty mismatches. */
export function questionStatsPriority(row: QuestionStatsRow): number {
  return row.flags.reduce((sum, f) => sum + flagWeight[f], 0) + Math.min(row.openReports, 10) * 2;
}

export const QUESTION_STATS_FLAG_LABELS: Record<QuestionStatsFlag, string> = {
  possible_wrong_key: 'Possible wrong answer key',
  harder_than_label: 'Harder than its label',
  easier_than_label: 'Easier than its label',
  open_reports: 'Open student reports',
};
