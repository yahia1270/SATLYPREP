import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  vocabAttempts,
  vocabCollections,
  vocabFlashcardReviews,
  vocabMatchingRounds,
  vocabSavedWords,
  vocabSessions,
  vocabStudentProgress,
  vocabUserSettings,
  vocabWords,
} from '../../db/schema.ts';
import {
  type VocabDashboardDTO,
  type VocabFlashcardRating,
  type VocabLanguageCode,
  type VocabProgressAnalyticsDTO,
  type VocabWordDTO,
  type VocabWordStatus,
  VOCAB_LANGUAGE_CODES,
} from '../../lib/vocab.ts';
import { getVocabSrsIntervals } from './uiSettings.ts';

const LEARN_BATCH_SIZE = 10;

export async function getVocabUserSettings(userId: number): Promise<{
  dailyGoal: number;
  preferredLanguage: VocabLanguageCode;
}> {
  const [row] = await db
    .select()
    .from(vocabUserSettings)
    .where(eq(vocabUserSettings.userId, userId))
    .limit(1);

  if (!row) {
    return { dailyGoal: 10, preferredLanguage: 'ar' };
  }

  const lang = VOCAB_LANGUAGE_CODES.includes(row.preferredLanguage as VocabLanguageCode)
    ? (row.preferredLanguage as VocabLanguageCode)
    : 'ar';

  return {
    dailyGoal: Math.max(1, Math.min(100, row.dailyGoal || 10)),
    preferredLanguage: lang,
  };
}

export async function computeVocabStreak(userId: number): Promise<number> {
  const [attemptDays, reviewDays, matchingDays] = await Promise.all([
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${vocabAttempts.createdAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`,
      })
      .from(vocabAttempts)
      .where(eq(vocabAttempts.userId, userId))
      .groupBy(sql`date_trunc('day', ${vocabAttempts.createdAt} AT TIME ZONE 'UTC')`),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${vocabFlashcardReviews.reviewedAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`,
      })
      .from(vocabFlashcardReviews)
      .where(eq(vocabFlashcardReviews.userId, userId))
      .groupBy(sql`date_trunc('day', ${vocabFlashcardReviews.reviewedAt} AT TIME ZONE 'UTC')`),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${vocabMatchingRounds.completedAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`,
      })
      .from(vocabMatchingRounds)
      .where(eq(vocabMatchingRounds.userId, userId))
      .groupBy(sql`date_trunc('day', ${vocabMatchingRounds.completedAt} AT TIME ZONE 'UTC')`),
  ]);

  const daySet = new Set<string>();
  for (const r of attemptDays) if (r.day) daySet.add(r.day);
  for (const r of reviewDays) if (r.day) daySet.add(r.day);
  for (const r of matchingDays) if (r.day) daySet.add(r.day);

  if (daySet.size === 0) return 0;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const yesterday = new Date(now);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  let cursor: Date;
  if (daySet.has(todayStr)) {
    cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  } else if (daySet.has(yesterdayStr)) {
    cursor = new Date(
      Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate())
    );
  } else {
    return 0;
  }

  let streak = 0;
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (daySet.has(key)) {
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export async function getVocabTodayActivityCount(userId: number): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [attemptsRes, reviewsRes, matchingRes] = await Promise.all([
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(vocabAttempts)
      .where(and(eq(vocabAttempts.userId, userId), sql`${vocabAttempts.createdAt} >= ${startOfDay}`)),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(vocabFlashcardReviews)
      .where(
        and(
          eq(vocabFlashcardReviews.userId, userId),
          sql`${vocabFlashcardReviews.reviewedAt} >= ${startOfDay}`
        )
      ),
    db
      .select({ pairs: sql<number>`coalesce(sum(${vocabMatchingRounds.matchedPairs}), 0)::int` })
      .from(vocabMatchingRounds)
      .where(
        and(
          eq(vocabMatchingRounds.userId, userId),
          sql`${vocabMatchingRounds.completedAt} >= ${startOfDay}`
        )
      ),
  ]);

  return (
    Number(attemptsRes[0]?.cnt ?? 0) +
    Number(reviewsRes[0]?.cnt ?? 0) +
    Number(matchingRes[0]?.pairs ?? 0)
  );
}

export async function listVocabWordsForUser(
  userId: number | null,
  options: {
    search?: string;
    status?: 'all' | 'new' | 'learning' | 'due' | 'mastered';
    savedOnly?: boolean;
    collectionId?: number | null;
    wordIds?: number[];
  } = {}
): Promise<VocabWordDTO[]> {
  const wordRows = await db
    .select()
    .from(vocabWords)
    .where(
      options.wordIds && options.wordIds.length > 0
        ? and(eq(vocabWords.isPublished, true), inArray(vocabWords.id, options.wordIds))
        : eq(vocabWords.isPublished, true)
    )
    .orderBy(asc(vocabWords.sortOrder), asc(vocabWords.id));

  const progressMap = new Map<number, typeof vocabStudentProgress.$inferSelect>();
  const savedMap = new Map<
    number,
    { collectionId: number | null; collectionName: string | null }
  >();

  if (userId) {
    const [progressRows, savedRows, collectionRows] = await Promise.all([
      db
        .select()
        .from(vocabStudentProgress)
        .where(eq(vocabStudentProgress.userId, userId)),
      db.select().from(vocabSavedWords).where(eq(vocabSavedWords.userId, userId)),
      db.select().from(vocabCollections).where(eq(vocabCollections.userId, userId)),
    ]);

    const colNameById = new Map(collectionRows.map((c) => [c.id, c.name]));
    for (const p of progressRows) {
      progressMap.set(p.wordId, p);
    }
    for (const s of savedRows) {
      savedMap.set(s.wordId, {
        collectionId: s.collectionId ?? null,
        collectionName: s.collectionId ? (colNameById.get(s.collectionId) ?? null) : null,
      });
    }
  }

  const nowMs = Date.now();
  const q = (options.search || '').trim().toLowerCase();

  const mapped: VocabWordDTO[] = wordRows.map((w) => {
    const p = progressMap.get(w.id);
    const s = savedMap.get(w.id);
    const nextReviewMs = p?.nextReviewAt ? new Date(p.nextReviewAt).getTime() : null;
    const isDue = Boolean(nextReviewMs !== null && nextReviewMs <= nowMs);
    const status = (p?.status as VocabWordStatus | undefined) ?? 'new';

    return {
      id: w.id,
      slug: w.slug,
      word: w.word,
      partOfSpeech: w.partOfSpeech,
      definitionEn: w.definitionEn,
      translations: (w.translationsJson as Record<string, string>) || {},
      exampleSentence: w.exampleSentence,
      synonyms: Array.isArray(w.synonymsJson) ? w.synonymsJson : [],
      antonyms: Array.isArray(w.antonymsJson) ? w.antonymsJson : [],
      wordRoot: w.wordRoot,
      difficulty: w.difficulty,
      sortOrder: w.sortOrder,
      progress: {
        status,
        learnedInSession: Boolean(p?.learnedInSession),
        reviewsCount: p?.reviewsCount ?? 0,
        practiceAttempts: p?.practiceAttempts ?? 0,
        correctCount: p?.correctCount ?? 0,
        incorrectCount: p?.incorrectCount ?? 0,
        srsIntervalMinutes: p?.srsIntervalMinutes ?? 0,
        lastDifficultyRating:
          (p?.lastDifficultyRating as VocabFlashcardRating | null | undefined) ?? null,
        lastReviewedAt: p?.lastReviewedAt ? new Date(p.lastReviewedAt).toISOString() : null,
        nextReviewAt: p?.nextReviewAt ? new Date(p.nextReviewAt).toISOString() : null,
        isDue,
      },
      saved: {
        isSaved: Boolean(s),
        collectionId: s?.collectionId ?? null,
        collectionName: s?.collectionName ?? null,
      },
    };
  });

  return mapped.filter((item) => {
    if (options.savedOnly && !item.saved.isSaved) return false;
    if (
      options.collectionId !== undefined &&
      options.collectionId !== null &&
      item.saved.collectionId !== options.collectionId
    ) {
      return false;
    }
    if (options.status && options.status !== 'all') {
      if (options.status === 'due') {
        if (!item.progress.isDue) return false;
      } else if (item.progress.status !== options.status) {
        return false;
      }
    }
    if (q) {
      const translationHit = Object.values(item.translations).some((val) =>
        val.toLowerCase().includes(q)
      );
      const hit =
        item.word.toLowerCase().includes(q) ||
        item.definitionEn.toLowerCase().includes(q) ||
        item.wordRoot.toLowerCase().includes(q) ||
        item.synonyms.some((syn) => syn.toLowerCase().includes(q)) ||
        item.antonyms.some((ant) => ant.toLowerCase().includes(q)) ||
        translationHit;
      if (!hit) return false;
    }
    return true;
  });
}

export async function getVocabDashboardData(userId: number): Promise<VocabDashboardDTO> {
  const [
    settings,
    srsIntervals,
    wordRows,
    progressRows,
    attemptAgg,
    savedCountRes,
    activeLearnRows,
    dailyStreak,
    todayActivityCount,
  ] = await Promise.all([
    getVocabUserSettings(userId),
    getVocabSrsIntervals(),
    db
      .select({ id: vocabWords.id, sortOrder: vocabWords.sortOrder })
      .from(vocabWords)
      .where(eq(vocabWords.isPublished, true))
      .orderBy(asc(vocabWords.sortOrder), asc(vocabWords.id)),
    db.select().from(vocabStudentProgress).where(eq(vocabStudentProgress.userId, userId)),
    db
      .select({
        total: sql<number>`count(*)::int`,
        correct: sql<number>`coalesce(sum(case when ${vocabAttempts.isCorrect} then 1 else 0 end), 0)::int`,
      })
      .from(vocabAttempts)
      .where(eq(vocabAttempts.userId, userId)),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(vocabSavedWords)
      .where(eq(vocabSavedWords.userId, userId)),
    db
      .select()
      .from(vocabSessions)
      .where(
        and(
          eq(vocabSessions.userId, userId),
          eq(vocabSessions.sessionType, 'learn'),
          eq(vocabSessions.status, 'in_progress')
        )
      )
      .orderBy(desc(vocabSessions.startedAt))
      .limit(1),
    computeVocabStreak(userId),
    getVocabTodayActivityCount(userId),
  ]);

  const totalWords = wordRows.length;
  const totalLearnBatches = Math.max(1, Math.ceil(totalWords / LEARN_BATCH_SIZE));
  const nowMs = Date.now();

  let wordsLearned = 0;
  let wordsLearning = 0;
  let wordsDueForReview = 0;
  const learnedWordIds = new Set<number>();

  for (const p of progressRows) {
    if (p.status === 'mastered') wordsLearned += 1;
    else if (p.status === 'learning') wordsLearning += 1;
    if (p.learnedInSession || p.status !== 'new') {
      learnedWordIds.add(p.wordId);
    }
    if (p.nextReviewAt && new Date(p.nextReviewAt).getTime() <= nowMs) {
      wordsDueForReview += 1;
    }
  }

  let nextLearnBatchNumber = 1;
  for (let b = 1; b <= totalLearnBatches; b++) {
    const slice = wordRows.slice((b - 1) * LEARN_BATCH_SIZE, b * LEARN_BATCH_SIZE);
    if (slice.some((w) => !learnedWordIds.has(w.id))) {
      nextLearnBatchNumber = b;
      break;
    }
  }

  const totalAttempts = Number(attemptAgg[0]?.total ?? 0);
  const totalCorrect = Number(attemptAgg[0]?.correct ?? 0);
  const overallAccuracy =
    totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;

  const dailyGoal = settings.dailyGoal;
  const dailyGoalProgressPct = Math.min(100, Math.round((todayActivityCount / dailyGoal) * 100));

  return {
    settings,
    srsIntervals,
    stats: {
      totalWords,
      wordsLearned,
      wordsLearning,
      wordsDueForReview,
      dailyStreak,
      overallAccuracy,
      todayActivityCount,
      dailyGoal,
      dailyGoalProgressPct,
      savedWordsCount: Number(savedCountRes[0]?.cnt ?? 0),
    },
    activeLearnSessionId: activeLearnRows[0]?.id ?? null,
    nextLearnBatchNumber,
    totalLearnBatches,
  };
}

const MODE_LABELS: Record<string, string> = {
  context: 'Learn Context Quiz',
  definition: 'Definition Quiz',
  recognition: 'Word Recognition',
  sentence_completion: 'Sentence Completion',
  synonym_antonym: 'Synonyms & Antonyms',
};

export async function getVocabProgressAnalytics(
  userId: number
): Promise<VocabProgressAnalyticsDTO> {
  const [
    settings,
    totalWordsRes,
    progressRows,
    attemptsRows,
    flashcardRows,
    matchingRows,
    recentSessions,
    dailyStreak,
    todayActivityCount,
  ] = await Promise.all([
    getVocabUserSettings(userId),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(vocabWords)
      .where(eq(vocabWords.isPublished, true)),
    db.select().from(vocabStudentProgress).where(eq(vocabStudentProgress.userId, userId)),
    db
      .select()
      .from(vocabAttempts)
      .where(eq(vocabAttempts.userId, userId))
      .orderBy(desc(vocabAttempts.createdAt)),
    db
      .select()
      .from(vocabFlashcardReviews)
      .where(eq(vocabFlashcardReviews.userId, userId))
      .orderBy(desc(vocabFlashcardReviews.reviewedAt)),
    db
      .select()
      .from(vocabMatchingRounds)
      .where(eq(vocabMatchingRounds.userId, userId))
      .orderBy(desc(vocabMatchingRounds.completedAt)),
    db
      .select()
      .from(vocabSessions)
      .where(eq(vocabSessions.userId, userId))
      .orderBy(desc(vocabSessions.startedAt))
      .limit(15),
    computeVocabStreak(userId),
    getVocabTodayActivityCount(userId),
  ]);

  const totalWords = Number(totalWordsRes[0]?.cnt ?? 0);
  const nowMs = Date.now();

  let wordsMastered = 0;
  let wordsLearning = 0;
  let wordsDue = 0;
  let totalStudied = 0;

  for (const p of progressRows) {
    if (p.status === 'mastered') {
      wordsMastered += 1;
      totalStudied += 1;
    } else if (p.status === 'learning') {
      wordsLearning += 1;
      totalStudied += 1;
    } else if (p.learnedInSession || p.reviewsCount > 0 || p.practiceAttempts > 0) {
      totalStudied += 1;
    }
    if (p.nextReviewAt && new Date(p.nextReviewAt).getTime() <= nowMs) {
      wordsDue += 1;
    }
  }

  const totalPracticeAttempts = attemptsRows.length;
  const totalPracticeCorrect = attemptsRows.filter((a) => a.isCorrect).length;
  const overallAccuracy =
    totalPracticeAttempts > 0
      ? Math.round((totalPracticeCorrect / totalPracticeAttempts) * 100)
      : null;

  const modeStats = new Map<string, { attempts: number; correct: number }>();
  for (const key of Object.keys(MODE_LABELS)) {
    modeStats.set(key, { attempts: 0, correct: 0 });
  }
  for (const a of attemptsRows) {
    const cur = modeStats.get(a.questionType) ?? { attempts: 0, correct: 0 };
    cur.attempts += 1;
    if (a.isCorrect) cur.correct += 1;
    modeStats.set(a.questionType, cur);
  }

  const modeBreakdown = Object.entries(MODE_LABELS).map(([mode, label]) => {
    const s = modeStats.get(mode) ?? { attempts: 0, correct: 0 };
    return {
      mode,
      label,
      attempts: s.attempts,
      correct: s.correct,
      accuracyPct: s.attempts > 0 ? Math.round((s.correct / s.attempts) * 100) : null,
    };
  });

  // Daily activity for last 14 UTC days
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);
  const dailyMap = new Map<
    string,
    { practiceAttempts: number; practiceCorrect: number; flashcardReviews: number; matchingRounds: number }
  >();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(todayUtc);
    d.setUTCDate(d.getUTCDate() - i);
    dailyMap.set(d.toISOString().slice(0, 10), {
      practiceAttempts: 0,
      practiceCorrect: 0,
      flashcardReviews: 0,
      matchingRounds: 0,
    });
  }

  for (const a of attemptsRows) {
    const key = new Date(a.createdAt).toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.practiceAttempts += 1;
      if (a.isCorrect) bucket.practiceCorrect += 1;
    }
  }
  for (const r of flashcardRows) {
    const key = new Date(r.reviewedAt).toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.flashcardReviews += 1;
  }
  for (const m of matchingRows) {
    const key = new Date(m.completedAt).toISOString().slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) bucket.matchingRounds += 1;
  }

  const dailyActivity = Array.from(dailyMap.entries()).map(([date, v]) => ({
    date,
    practiceAttempts: v.practiceAttempts,
    flashcardReviews: v.flashcardReviews,
    matchingRounds: v.matchingRounds,
    totalActions: v.practiceAttempts + v.flashcardReviews + v.matchingRounds,
    accuracyPct:
      v.practiceAttempts > 0
        ? Math.round((v.practiceCorrect / v.practiceAttempts) * 100)
        : null,
  }));

  // Weekly activity for last 8 weeks (UTC Monday starts)
  const getWeekStart = (dateInput: Date): string => {
    const d = new Date(Date.UTC(dateInput.getUTCFullYear(), dateInput.getUTCMonth(), dateInput.getUTCDate()));
    const day = d.getUTCDay();
    const diffToMon = (day + 6) % 7;
    d.setUTCDate(d.getUTCDate() - diffToMon);
    return d.toISOString().slice(0, 10);
  };

  const weeklyMap = new Map<
    string,
    { practiceAttempts: number; flashcardReviews: number; matchingRounds: number }
  >();
  const currentWeekDate = new Date(getWeekStart(todayUtc));
  for (let i = 7; i >= 0; i--) {
    const d = new Date(currentWeekDate);
    d.setUTCDate(d.getUTCDate() - i * 7);
    weeklyMap.set(d.toISOString().slice(0, 10), {
      practiceAttempts: 0,
      flashcardReviews: 0,
      matchingRounds: 0,
    });
  }
  for (const a of attemptsRows) {
    const wk = getWeekStart(new Date(a.createdAt));
    const bucket = weeklyMap.get(wk);
    if (bucket) bucket.practiceAttempts += 1;
  }
  for (const r of flashcardRows) {
    const wk = getWeekStart(new Date(r.reviewedAt));
    const bucket = weeklyMap.get(wk);
    if (bucket) bucket.flashcardReviews += 1;
  }
  for (const m of matchingRows) {
    const wk = getWeekStart(new Date(m.completedAt));
    const bucket = weeklyMap.get(wk);
    if (bucket) bucket.matchingRounds += 1;
  }

  const weeklyActivity = Array.from(weeklyMap.entries()).map(([weekStart, v]) => ({
    weekStart,
    label: weekStart.slice(5),
    practiceAttempts: v.practiceAttempts,
    flashcardReviews: v.flashcardReviews,
    matchingRounds: v.matchingRounds,
    totalActions: v.practiceAttempts + v.flashcardReviews + v.matchingRounds,
  }));

  // Word name map for recent flashcard history
  const recentFlashcards = flashcardRows.slice(0, 12);
  const flashcardWordIds = Array.from(new Set(recentFlashcards.map((r) => r.wordId)));
  const wordNameMap = new Map<number, string>();
  if (flashcardWordIds.length > 0) {
    const words = await db
      .select({ id: vocabWords.id, word: vocabWords.word })
      .from(vocabWords)
      .where(inArray(vocabWords.id, flashcardWordIds));
    for (const w of words) wordNameMap.set(w.id, w.word);
  }

  const recentHistory: VocabProgressAnalyticsDTO['recentHistory'] = [
    ...recentSessions.map((s) => ({
      id: `session-${s.id}`,
      kind: (s.sessionType === 'learn' ? 'learn' : 'practice') as 'learn' | 'practice',
      title:
        s.sessionType === 'learn'
          ? `Learn Session · Batch ${s.batchNumber}`
          : MODE_LABELS[s.quizMode] || 'Vocabulary Practice',
      detail: `${s.answeredCount}/${s.totalQuestions} answered · ${s.correctCount} correct`,
      accuracyPct:
        s.answeredCount > 0 ? Math.round((s.correctCount / s.answeredCount) * 100) : null,
      createdAt: new Date(s.completedAt || s.startedAt).toISOString(),
    })),
    ...matchingRows.slice(0, 10).map((m) => ({
      id: `matching-${m.id}`,
      kind: 'matching' as const,
      title: `Matching Game (${m.matchType === 'synonym' ? 'Words ↔ Synonyms' : 'Words ↔ Definitions'})`,
      detail: `${m.matchedPairs}/${m.pairCount} pairs · ${m.score} pts${m.timedMode ? ` · ${m.elapsedSeconds}s` : ''}`,
      accuracyPct: m.accuracyPct,
      createdAt: new Date(m.completedAt).toISOString(),
    })),
    ...recentFlashcards.map((r) => ({
      id: `flashcard-${r.id}`,
      kind: 'flashcard' as const,
      title: `Flashcard · ${wordNameMap.get(r.wordId) || 'Word'}`,
      detail: `Rated "${r.rating.toUpperCase()}"`,
      accuracyPct: null,
      createdAt: new Date(r.reviewedAt).toISOString(),
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 20);

  return {
    summary: {
      totalWords,
      totalStudied,
      wordsMastered,
      wordsLearning,
      wordsDue,
      overallAccuracy,
      totalPracticeAttempts,
      totalPracticeCorrect,
      totalFlashcardReviews: flashcardRows.length,
      totalMatchingRounds: matchingRows.length,
      dailyStreak,
      dailyGoal: settings.dailyGoal,
    todayActivityCount,
    },
    modeBreakdown,
    dailyActivity,
    weeklyActivity,
    recentHistory,
  };
}
