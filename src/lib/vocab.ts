export type VocabSubTab =
  | 'dashboard'
  | 'learn'
  | 'practice'
  | 'flashcards'
  | 'matching'
  | 'my-words'
  | 'progress';

export type VocabLanguageCode =
  | 'none'
  | 'ar'
  | 'es'
  | 'it'
  | 'hi'
  | 'fr'
  | 'de'
  | 'tr'
  | 'pt';

export interface VocabLanguageOption {
  code: VocabLanguageCode;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const VOCAB_LANGUAGES: readonly VocabLanguageOption[] = [
  { code: 'none', label: 'English Only', nativeLabel: 'English Only', dir: 'ltr' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', dir: 'ltr' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano', dir: 'ltr' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', dir: 'ltr' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', dir: 'ltr' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', dir: 'ltr' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', dir: 'ltr' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', dir: 'ltr' },
] as const;

export const VOCAB_LANGUAGE_CODES = VOCAB_LANGUAGES.map((l) => l.code) as [
  VocabLanguageCode,
  ...VocabLanguageCode[],
];

export function getVocabLanguageMeta(code: string | null | undefined): VocabLanguageOption {
  const found = VOCAB_LANGUAGES.find((l) => l.code === code);
  return found ?? VOCAB_LANGUAGES[1];
}

export type VocabWordStatus = 'new' | 'learning' | 'mastered';
export type VocabFlashcardRating = 'again' | 'hard' | 'good' | 'easy';
export type VocabQuestionType =
  | 'context'
  | 'definition'
  | 'recognition'
  | 'sentence_completion'
  | 'synonym_antonym';

export type VocabPracticeQuizMode =
  | 'definition'
  | 'recognition'
  | 'sentence_completion'
  | 'synonym_antonym';

export type VocabScope = 'all' | 'due' | 'saved' | 'learning' | 'collection';

export interface VocabSrsIntervals {
  againMinutes: number;
  hardMinutes: number;
  goodMinutes: number;
  easyMinutes: number;
}

export const DEFAULT_VOCAB_SRS_INTERVALS: VocabSrsIntervals = {
  againMinutes: 10,
  hardMinutes: 1440, // 1 day
  goodMinutes: 4320, // 3 days
  easyMinutes: 10080, // 7 days
};

export function sanitizeVocabSrsIntervals(raw: unknown): VocabSrsIntervals {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  return {
    againMinutes: clamp(obj.againMinutes, DEFAULT_VOCAB_SRS_INTERVALS.againMinutes, 1, 1440),
    hardMinutes: clamp(obj.hardMinutes, DEFAULT_VOCAB_SRS_INTERVALS.hardMinutes, 60, 43200),
    goodMinutes: clamp(obj.goodMinutes, DEFAULT_VOCAB_SRS_INTERVALS.goodMinutes, 120, 129600),
    easyMinutes: clamp(obj.easyMinutes, DEFAULT_VOCAB_SRS_INTERVALS.easyMinutes, 240, 259200),
  };
}

export function formatSrsIntervalLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return 'Now';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  if (minutes < 1440) {
    const hours = Math.round(minutes / 60);
    return `${hours} hr${hours === 1 ? '' : 's'}`;
  }
  const days = Math.round(minutes / 1440);
  return `${days} day${days === 1 ? '' : 's'}`;
}

export interface WordProgressSnapshot {
  status: VocabWordStatus;
  learnedInSession: boolean;
  reviewsCount: number;
  practiceAttempts: number;
  correctCount: number;
  incorrectCount: number;
  consecutiveCorrect: number;
  srsIntervalMinutes: number;
  srsEaseFactorPct: number;
  lastDifficultyRating: VocabFlashcardRating | null;
  lastReviewedAt: Date | null;
  nextReviewAt: Date | null;
  masteredAt: Date | null;
}

export function applyGradedAnswerToProgress(
  prev: Partial<WordProgressSnapshot> | null | undefined,
  isCorrect: boolean,
  now = new Date(),
  intervals: VocabSrsIntervals = DEFAULT_VOCAB_SRS_INTERVALS
): WordProgressSnapshot {
  const practiceAttempts = (prev?.practiceAttempts ?? 0) + 1;
  const correctCount = (prev?.correctCount ?? 0) + (isCorrect ? 1 : 0);
  const incorrectCount = (prev?.incorrectCount ?? 0) + (isCorrect ? 0 : 1);
  const consecutiveCorrect = isCorrect ? (prev?.consecutiveCorrect ?? 0) + 1 : 0;
  const accuracy = practiceAttempts > 0 ? correctCount / practiceAttempts : 0;

  let status: VocabWordStatus = prev?.status ?? 'new';
  let masteredAt: Date | null = prev?.masteredAt ?? null;
  let srsIntervalMinutes = prev?.srsIntervalMinutes ?? 0;

  // Mastery strictly requires graded practice/learn accuracy (never flashcard flips).
  if (isCorrect) {
    if (correctCount >= 2 && consecutiveCorrect >= 2 && accuracy >= 0.75) {
      status = 'mastered';
      masteredAt = masteredAt ?? now;
      srsIntervalMinutes = Math.max(srsIntervalMinutes, intervals.easyMinutes);
    } else {
      status = 'learning';
      srsIntervalMinutes = Math.max(srsIntervalMinutes, intervals.hardMinutes);
    }
  } else {
    status = 'learning';
    masteredAt = null;
    srsIntervalMinutes = intervals.againMinutes;
  }

  const nextReviewAt = new Date(now.getTime() + srsIntervalMinutes * 60_000);

  return {
    status,
    learnedInSession: prev?.learnedInSession ?? false,
    reviewsCount: prev?.reviewsCount ?? 0,
    practiceAttempts,
    correctCount,
    incorrectCount,
    consecutiveCorrect,
    srsIntervalMinutes,
    srsEaseFactorPct: prev?.srsEaseFactorPct ?? 250,
    lastDifficultyRating: prev?.lastDifficultyRating ?? null,
    lastReviewedAt: now,
    nextReviewAt,
    masteredAt,
  };
}

export function applyFlashcardRatingToProgress(
  prev: Partial<WordProgressSnapshot> | null | undefined,
  rating: VocabFlashcardRating,
  now = new Date(),
  intervals: VocabSrsIntervals = DEFAULT_VOCAB_SRS_INTERVALS
): {
  next: WordProgressSnapshot;
  previousIntervalMinutes: number;
  nextIntervalMinutes: number;
} {
  const previousIntervalMinutes = prev?.srsIntervalMinutes ?? 0;
  const baseEase = prev?.srsEaseFactorPct ?? 250;

  let nextEase = baseEase;
  let nextIntervalMinutes: number;

  if (rating === 'again') {
    nextEase = Math.max(130, baseEase - 20);
    nextIntervalMinutes = intervals.againMinutes;
  } else if (rating === 'hard') {
    nextEase = Math.max(130, baseEase - 10);
    nextIntervalMinutes =
      previousIntervalMinutes >= intervals.hardMinutes
        ? Math.max(intervals.hardMinutes, Math.round(previousIntervalMinutes * 1.2))
        : intervals.hardMinutes;
  } else if (rating === 'good') {
    nextIntervalMinutes =
      previousIntervalMinutes >= intervals.goodMinutes
        ? Math.round((previousIntervalMinutes * baseEase) / 100)
        : intervals.goodMinutes;
  } else {
    nextEase = Math.min(320, baseEase + 15);
    nextIntervalMinutes =
      previousIntervalMinutes >= intervals.easyMinutes
        ? Math.round((previousIntervalMinutes * nextEase) / 100)
        : intervals.easyMinutes;
  }

  const scheduledNextReviewAt = new Date(now.getTime() + nextIntervalMinutes * 60_000);

  // Important rule: flipping or rating flashcards does NOT automatically mark a word as mastered.
  // If already mastered via practice/learn grading, 'again' brings it back to 'learning'.
  let status: VocabWordStatus = prev?.status ?? 'new';
  let masteredAt: Date | null = prev?.masteredAt ?? null;
  if (status === 'new') {
    status = 'learning';
  } else if (status === 'mastered' && rating === 'again') {
    status = 'learning';
    masteredAt = null;
  }

  return {
    previousIntervalMinutes,
    nextIntervalMinutes,
    next: {
      status,
      learnedInSession: prev?.learnedInSession ?? false,
      reviewsCount: (prev?.reviewsCount ?? 0) + 1,
      practiceAttempts: prev?.practiceAttempts ?? 0,
      correctCount: prev?.correctCount ?? 0,
      incorrectCount: prev?.incorrectCount ?? 0,
      consecutiveCorrect: rating === 'again' ? 0 : (prev?.consecutiveCorrect ?? 0),
      srsIntervalMinutes: nextIntervalMinutes,
      srsEaseFactorPct: nextEase,
      lastDifficultyRating: rating,
      lastReviewedAt: now,
      nextReviewAt: scheduledNextReviewAt,
      masteredAt,
    },
  };
}

export function computeMatchingRoundMetrics(input: {
  pairCount: number;
  matchedPairs: number;
  mistakesCount: number;
  elapsedSeconds: number;
  timedMode: boolean;
}): { accuracyPct: number; score: number } {
  const totalClicks = Math.max(1, input.matchedPairs + input.mistakesCount);
  const accuracyPct = Math.round((input.matchedPairs / totalClicks) * 100);
  const basePoints = input.matchedPairs * 100;
  const penalty = input.mistakesCount * 20;
  const speedBonus =
    input.timedMode && input.matchedPairs === input.pairCount
      ? Math.max(0, Math.round((input.pairCount * 12 - input.elapsedSeconds) * 4))
      : 0;
  const score = Math.max(0, basePoints - penalty + speedBonus);
  return { accuracyPct, score };
}

export interface VocabWordDTO {
  id: number;
  slug: string;
  word: string;
  partOfSpeech: string;
  definitionEn: string;
  translations: Record<string, string>;
  exampleSentence: string;
  synonyms: string[];
  antonyms: string[];
  wordRoot: string;
  difficulty: string;
  sortOrder: number;
  progress: {
    status: VocabWordStatus;
    learnedInSession: boolean;
    reviewsCount: number;
    practiceAttempts: number;
    correctCount: number;
    incorrectCount: number;
    srsIntervalMinutes: number;
    lastDifficultyRating: VocabFlashcardRating | null;
    lastReviewedAt: string | null;
    nextReviewAt: string | null;
    isDue: boolean;
  };
  saved: {
    isSaved: boolean;
    collectionId: number | null;
    collectionName: string | null;
  };
}

export interface VocabQuestionChoiceDTO {
  label: 'A' | 'B' | 'C' | 'D';
  choiceText: string;
}

export interface VocabQuestionDTO {
  id: number;
  wordId: number;
  word: string;
  partOfSpeech: string;
  questionType: VocabQuestionType;
  promptText: string;
  passageText: string | null;
  choices: VocabQuestionChoiceDTO[];
  attempt?: {
    selectedChoice: string;
    isCorrect: boolean;
    correctChoice: string;
    explanation: string;
    choiceExplanations: Record<string, string>;
  } | null;
}

export interface VocabCollectionDTO {
  id: number;
  name: string;
  description: string;
  wordCount: number;
  createdAt: string;
}

export interface VocabDashboardDTO {
  settings: {
    dailyGoal: number;
    preferredLanguage: VocabLanguageCode;
  };
  srsIntervals: VocabSrsIntervals;
  stats: {
    totalWords: number;
    wordsLearned: number;
    wordsLearning: number;
    wordsDueForReview: number;
    dailyStreak: number;
    overallAccuracy: number | null;
    todayActivityCount: number;
    dailyGoal: number;
    dailyGoalProgressPct: number;
    savedWordsCount: number;
  };
  activeLearnSessionId: number | null;
  nextLearnBatchNumber: number;
  totalLearnBatches: number;
}

export interface VocabProgressAnalyticsDTO {
  summary: {
    totalWords: number;
    totalStudied: number;
    wordsMastered: number;
    wordsLearning: number;
    wordsDue: number;
    overallAccuracy: number | null;
    totalPracticeAttempts: number;
    totalPracticeCorrect: number;
    totalFlashcardReviews: number;
    totalMatchingRounds: number;
    dailyStreak: number;
    dailyGoal: number;
    todayActivityCount: number;
  };
  modeBreakdown: Array<{
    mode: string;
    label: string;
    attempts: number;
    correct: number;
    accuracyPct: number | null;
  }>;
  dailyActivity: Array<{
    date: string;
    practiceAttempts: number;
    flashcardReviews: number;
    matchingRounds: number;
    totalActions: number;
    accuracyPct: number | null;
  }>;
  weeklyActivity: Array<{
    weekStart: string;
    label: string;
    practiceAttempts: number;
    flashcardReviews: number;
    matchingRounds: number;
    totalActions: number;
  }>;
  recentHistory: Array<{
    id: string;
    kind: 'practice' | 'learn' | 'flashcard' | 'matching';
    title: string;
    detail: string;
    accuracyPct: number | null;
    createdAt: string;
  }>;
}

export function slugifyVocabWord(word: string): string {
  return word
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface AdminVocabWordDTO {
  id: number;
  slug: string;
  word: string;
  partOfSpeech: string;
  definitionEn: string;
  translations: Record<string, string>;
  exampleSentence: string;
  synonyms: string[];
  antonyms: string[];
  wordRoot: string;
  difficulty: string;
  sortOrder: number;
  isPublished: boolean;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminVocabQuestionChoiceDTO {
  id: number;
  label: 'A' | 'B' | 'C' | 'D';
  choiceText: string;
  explanation: string;
}

export interface AdminVocabQuestionDTO {
  id: number;
  wordId: number;
  code: string;
  questionType: VocabQuestionType;
  promptText: string;
  passageText: string | null;
  correctChoice: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  isPublished: boolean;
  choices: AdminVocabQuestionChoiceDTO[];
}

