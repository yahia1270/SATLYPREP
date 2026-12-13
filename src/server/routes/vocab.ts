import { Router } from 'express';
import { and, asc, count, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  vocabAttempts,
  vocabChoices,
  vocabCollections,
  vocabFlashcardReviews,
  vocabMatchingRounds,
  vocabQuestions,
  vocabSavedWords,
  vocabSessions,
  vocabStudentProgress,
  vocabUserSettings,
  vocabWords,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { upsertQuestionsForWord } from '../../db/vocabSeed.ts';
import { VOCAB_SEED_WORDS, type VocabSeedWordDef } from '../../db/vocabSeedData.ts';
import {
  AuthRequest,
  optionalAuth,
  requireAdmin,
  requireAuth,
} from '../../middleware/auth.ts';
import { parsePositiveIntId } from '../helpers/dbPermissions.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { getVocabSrsIntervals, setVocabSrsIntervals } from '../helpers/uiSettings.ts';
import {
  getVocabDashboardData,
  getVocabProgressAnalytics,
  getVocabUserSettings,
  listVocabWordsForUser,
} from '../helpers/vocabAnalytics.ts';
import {
  type AdminVocabQuestionDTO,
  type AdminVocabWordDTO,
  VOCAB_LANGUAGE_CODES,
  type VocabQuestionDTO,
  type VocabQuestionType,
  type VocabWordStatus,
  applyFlashcardRatingToProgress,
  applyGradedAnswerToProgress,
  computeMatchingRoundMetrics,
  slugifyVocabWord,
} from '../../lib/vocab.ts';

const router = Router();
const LEARN_BATCH_SIZE = 10;

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function hydrateSessionPayload(session: typeof vocabSessions.$inferSelect, userId: number) {
  const wordIds = Array.isArray(session.wordIdsJson) ? session.wordIdsJson : [];
  const questionIds = Array.isArray(session.questionIdsJson) ? session.questionIdsJson : [];

  const [words, questionRows, choiceRows, attemptRows] = await Promise.all([
    wordIds.length > 0 ? listVocabWordsForUser(userId, { wordIds }) : Promise.resolve([]),
    questionIds.length > 0
      ? db.select().from(vocabQuestions).where(inArray(vocabQuestions.id, questionIds))
      : Promise.resolve([]),
    questionIds.length > 0
      ? db
          .select()
          .from(vocabChoices)
          .where(inArray(vocabChoices.questionId, questionIds))
          .orderBy(asc(vocabChoices.label))
      : Promise.resolve([]),
    db
      .select()
      .from(vocabAttempts)
      .where(and(eq(vocabAttempts.sessionId, session.id), eq(vocabAttempts.userId, userId))),
  ]);

  const wordById = new Map(words.map((w) => [w.id, w]));
  const orderedWords = wordIds
    .map((id) => wordById.get(id))
    .filter((w): w is NonNullable<typeof w> => Boolean(w));

  const choicesByQ = new Map<number, typeof choiceRows>();
  for (const c of choiceRows) {
    const list = choicesByQ.get(c.questionId) ?? [];
    list.push(c);
    choicesByQ.set(c.questionId, list);
  }
  const attemptByQ = new Map(attemptRows.map((a) => [a.questionId, a]));
  const qById = new Map(questionRows.map((q) => [q.id, q]));

  const questions: VocabQuestionDTO[] = [];
  for (const qId of questionIds) {
    const q = qById.get(qId);
    if (!q) continue;
    const w = wordById.get(q.wordId);
    const qChoices = choicesByQ.get(q.id) ?? [];
    const attempt = attemptByQ.get(q.id);

    const choiceExplanations: Record<string, string> = {};
    if (attempt) {
      for (const ch of qChoices) {
        choiceExplanations[ch.label] = ch.explanation;
      }
    }

    // Security & integrity: never send correctChoice or explanations for unanswered questions
    questions.push({
      id: q.id,
      wordId: q.wordId,
      word: w?.word ?? '',
      partOfSpeech: w?.partOfSpeech ?? '',
      questionType: q.questionType as VocabQuestionType,
      promptText: q.promptText,
      passageText: q.passageText,
      choices: qChoices.map((ch) => ({
        label: ch.label as 'A' | 'B' | 'C' | 'D',
        choiceText: ch.choiceText,
      })),
      attempt: attempt
        ? {
            selectedChoice: attempt.selectedChoice,
            isCorrect: attempt.isCorrect,
            correctChoice: q.correctChoice,
            explanation: q.explanation,
            choiceExplanations,
          }
        : null,
    });
  }

  return {
    session: {
      id: session.id,
      sessionType: session.sessionType,
      quizMode: session.quizMode,
      scope: session.scope,
      collectionId: session.collectionId,
      batchNumber: session.batchNumber,
      stage: session.stage,
      currentWordIndex: session.currentWordIndex,
      totalQuestions: session.totalQuestions,
      answeredCount: session.answeredCount,
      correctCount: session.correctCount,
      status: session.status,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
    },
    words: orderedWords,
    questions,
  };
}

// Public / optional overview so signed-out visitors see curriculum preview and SRS intervals
router.get('/overview', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const srsIntervals = await getVocabSrsIntervals();
    const words = await listVocabWordsForUser(req.dbUser?.id ?? null);
    const totalLearnBatches = Math.max(1, Math.ceil(words.length / LEARN_BATCH_SIZE));
    res.json({
      totalWords: words.length,
      totalLearnBatches,
      srsIntervals,
      sampleWords: words.slice(0, 4),
    });
  } catch (error) {
    console.error('Error in GET /api/vocab/overview:', error);
    res.status(500).json({ error: 'Failed to load vocabulary overview.' });
  }
});

// Dashboard KPIs & Today's Review summary
router.get('/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const data = await getVocabDashboardData(req.dbUser!.id);
    res.json(data);
  } catch (error) {
    console.error('Error in GET /api/vocab/dashboard:', error);
    res.status(500).json({ error: 'Failed to load vocabulary dashboard.' });
  }
});

// Student vocabulary preferences (daily goal & preferred translation language)
router.patch('/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      dailyGoal: z.number().int().min(1).max(100).optional(),
      preferredLanguage: z.enum(VOCAB_LANGUAGE_CODES).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid vocabulary settings payload.' });
    }

    const userId = req.dbUser!.id;
    const current = await getVocabUserSettings(userId);
    const dailyGoal = parsed.data.dailyGoal ?? current.dailyGoal;
    const preferredLanguage = parsed.data.preferredLanguage ?? current.preferredLanguage;

    await db
      .insert(vocabUserSettings)
      .values({
        userId,
        dailyGoal,
        preferredLanguage,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: vocabUserSettings.userId,
        set: {
          dailyGoal,
          preferredLanguage,
          updatedAt: new Date(),
        },
      });

    res.json({ settings: { dailyGoal, preferredLanguage } });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/settings:', error);
    res.status(500).json({ error: 'Failed to save vocabulary settings.' });
  }
});

// Read-only curated vocabulary catalog (students cannot upload or create words)
router.get('/words', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status = (['all', 'new', 'learning', 'due', 'mastered'].includes(statusRaw)
      ? statusRaw
      : 'all') as 'all' | 'new' | 'learning' | 'due' | 'mastered';
    const savedOnly = req.query.savedOnly === 'true';
    const collectionId = req.query.collectionId
      ? parsePositiveIntId(String(req.query.collectionId))
      : null;

    const userId = req.dbUser?.id ?? null;
    const [words, collections] = await Promise.all([
      listVocabWordsForUser(userId, { search, status, savedOnly, collectionId }),
      userId
        ? db
            .select()
            .from(vocabCollections)
            .where(eq(vocabCollections.userId, userId))
            .orderBy(asc(vocabCollections.name))
        : Promise.resolve([]),
    ]);

    let collectionCounts = new Map<number, number>();
    if (userId && collections.length > 0) {
      const savedRows = await db
        .select({ collectionId: vocabSavedWords.collectionId })
        .from(vocabSavedWords)
        .where(eq(vocabSavedWords.userId, userId));
      for (const row of savedRows) {
        if (row.collectionId) {
          collectionCounts.set(row.collectionId, (collectionCounts.get(row.collectionId) ?? 0) + 1);
        }
      }
    }

    res.json({
      words,
      collections: collections.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        wordCount: collectionCounts.get(c.id) ?? 0,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/vocab/words:', error);
    res.status(500).json({ error: 'Failed to load vocabulary words.' });
  }
});

router.get('/words/:wordId', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const wordId = parsePositiveIntId(req.params.wordId);
    if (!wordId) return res.status(400).json({ error: 'Invalid word ID.' });

    const items = await listVocabWordsForUser(req.dbUser?.id ?? null, { wordIds: [wordId] });
    if (items.length === 0) {
      return res.status(404).json({ error: 'Vocabulary word not found.' });
    }
    res.json({ word: items[0] });
  } catch (error) {
    console.error('Error in GET /api/vocab/words/:wordId:', error);
    res.status(500).json({ error: 'Failed to load vocabulary word.' });
  }
});

// Learn Mode: 10-word structured session (study deck -> context MCQ quiz)
router.post('/learn/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      batchNumber: z.number().int().min(1).max(100).optional(),
      forceNew: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid learn session parameters.' });
    }

    const userId = req.dbUser!.id;

    // Resume an existing in-progress Learn session unless user explicitly selects a batch or forceNew
    if (!parsed.data.forceNew && !parsed.data.batchNumber) {
      const [active] = await db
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
        .limit(1);

      if (active) {
        const hydrated = await hydrateSessionPayload(active, userId);
        return res.json(hydrated);
      }
    }

    const allWords = await db
      .select({ id: vocabWords.id, sortOrder: vocabWords.sortOrder })
      .from(vocabWords)
      .where(eq(vocabWords.isPublished, true))
      .orderBy(asc(vocabWords.sortOrder), asc(vocabWords.id));

    if (allWords.length === 0) {
      return res.status(404).json({ error: 'No vocabulary words available.' });
    }

    const totalBatches = Math.max(1, Math.ceil(allWords.length / LEARN_BATCH_SIZE));
    let targetBatch = parsed.data.batchNumber;

    if (!targetBatch) {
      const progressRows = await db
        .select({
          wordId: vocabStudentProgress.wordId,
          learnedInSession: vocabStudentProgress.learnedInSession,
          status: vocabStudentProgress.status,
        })
        .from(vocabStudentProgress)
        .where(eq(vocabStudentProgress.userId, userId));

      const learnedIds = new Set(
        progressRows
          .filter((p) => p.learnedInSession || p.status !== 'new')
          .map((p) => p.wordId)
      );

      targetBatch = 1;
      for (let b = 1; b <= totalBatches; b++) {
        const slice = allWords.slice((b - 1) * LEARN_BATCH_SIZE, b * LEARN_BATCH_SIZE);
        if (slice.some((w) => !learnedIds.has(w.id))) {
          targetBatch = b;
          break;
        }
      }
    }

    const clampedBatch = Math.min(totalBatches, Math.max(1, targetBatch));
    const batchWords = allWords.slice(
      (clampedBatch - 1) * LEARN_BATCH_SIZE,
      clampedBatch * LEARN_BATCH_SIZE
    );
    const wordIds = batchWords.map((w) => w.id);

    // Fetch predefined context/usage MCQs for this 10-word batch
    const ctxQuestions = await db
      .select({ id: vocabQuestions.id, wordId: vocabQuestions.wordId })
      .from(vocabQuestions)
      .where(
        and(
          inArray(vocabQuestions.wordId, wordIds),
          eq(vocabQuestions.questionType, 'context'),
          eq(vocabQuestions.isPublished, true)
        )
      );

    const qByWord = new Map(ctxQuestions.map((q) => [q.wordId, q.id]));
    const questionIds = wordIds
      .map((wId) => qByWord.get(wId))
      .filter((qId): qId is number => typeof qId === 'number');

    const [created] = await db
      .insert(vocabSessions)
      .values({
        userId,
        sessionType: 'learn',
        quizMode: 'context',
        scope: 'all',
        batchNumber: clampedBatch,
        wordIdsJson: wordIds,
        questionIdsJson: questionIds,
        stage: 'study',
        currentWordIndex: 0,
        totalQuestions: questionIds.length,
        answeredCount: 0,
        correctCount: 0,
        status: 'in_progress',
      })
      .returning();

    const hydrated = await hydrateSessionPayload(created, userId);
    res.status(201).json(hydrated);
  } catch (error) {
    console.error('Error in POST /api/vocab/learn/start:', error);
    res.status(500).json({ error: 'Failed to start Learn session.' });
  }
});

router.get('/learn/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) return res.status(400).json({ error: 'Invalid session ID.' });

    const [session] = await db
      .select()
      .from(vocabSessions)
      .where(and(eq(vocabSessions.id, sessionId), eq(vocabSessions.userId, req.dbUser!.id)))
      .limit(1);

    if (!session) return res.status(404).json({ error: 'Learn session not found.' });
    res.json(await hydrateSessionPayload(session, req.dbUser!.id));
  } catch (error) {
    console.error('Error in GET /api/vocab/learn/:sessionId:', error);
    res.status(500).json({ error: 'Failed to load Learn session.' });
  }
});

router.patch('/learn/:sessionId/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) return res.status(400).json({ error: 'Invalid session ID.' });

    const schema = z.object({
      currentWordIndex: z.number().int().min(0).max(20).optional(),
      stage: z.enum(['study', 'quiz']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid learn progress update.' });
    }

    const userId = req.dbUser!.id;
    const [session] = await db
      .select()
      .from(vocabSessions)
      .where(and(eq(vocabSessions.id, sessionId), eq(vocabSessions.userId, userId)))
      .limit(1);

    if (!session) return res.status(404).json({ error: 'Learn session not found.' });

    const nextIndex = parsed.data.currentWordIndex ?? session.currentWordIndex;
    const nextStage = parsed.data.stage ?? session.stage;

    const [updated] = await db
      .update(vocabSessions)
      .set({
        currentWordIndex: Math.min(Math.max(0, nextIndex), Math.max(0, session.wordIdsJson.length - 1)),
        stage: session.status === 'completed' ? 'completed' : nextStage,
      })
      .where(and(eq(vocabSessions.id, sessionId), eq(vocabSessions.userId, userId)))
      .returning();

    // When entering the context quiz stage, mark words as introduced ('learning' if still 'new')
    if (parsed.data.stage === 'quiz' && session.wordIdsJson.length > 0) {
      const existingProgress = await db
        .select()
        .from(vocabStudentProgress)
        .where(
          and(
            eq(vocabStudentProgress.userId, userId),
            inArray(vocabStudentProgress.wordId, session.wordIdsJson)
          )
        );
      const existingByWord = new Map(existingProgress.map((p) => [p.wordId, p]));
      const now = new Date();
      for (const wId of session.wordIdsJson) {
        const cur = existingByWord.get(wId);
        if (!cur) {
          await db.insert(vocabStudentProgress).values({
            userId,
            wordId: wId,
            status: 'learning',
            learnedInSession: true,
            nextReviewAt: now,
            updatedAt: now,
          });
        } else if (!cur.learnedInSession || cur.status === 'new') {
          await db
            .update(vocabStudentProgress)
            .set({
              learnedInSession: true,
              status: cur.status === 'new' ? 'learning' : cur.status,
              nextReviewAt: cur.nextReviewAt ?? now,
              updatedAt: now,
            })
            .where(eq(vocabStudentProgress.id, cur.id));
        }
      }
    }

    res.json({ session: updated });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/learn/:sessionId/progress:', error);
    res.status(500).json({ error: 'Failed to update learn session progress.' });
  }
});

// Practice Mode: 4 predefined quiz types
router.post('/practice/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      mode: z.enum(['definition', 'recognition', 'sentence_completion', 'synonym_antonym']),
      scope: z.enum(['all', 'due', 'saved', 'learning', 'collection']).default('all'),
      collectionId: z.number().int().positive().nullable().optional(),
      count: z.number().int().min(5).max(25).default(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid practice session configuration.' });
    }

    const userId = req.dbUser!.id;
    const { mode, scope, collectionId, count: targetCount } = parsed.data;

    if (scope === 'collection') {
      if (!collectionId) {
        return res.status(400).json({ error: 'Select a collection to practice.' });
      }
      const [col] = await db
        .select({ id: vocabCollections.id })
        .from(vocabCollections)
        .where(and(eq(vocabCollections.id, collectionId), eq(vocabCollections.userId, userId)))
        .limit(1);
      if (!col) {
        return res.status(404).json({ error: 'Collection not found.' });
      }
    }

    const filterOpts: Parameters<typeof listVocabWordsForUser>[1] = {};
    if (scope === 'due') filterOpts.status = 'due';
    else if (scope === 'learning') filterOpts.status = 'learning';
    else if (scope === 'saved') filterOpts.savedOnly = true;
    else if (scope === 'collection' && collectionId) {
      filterOpts.savedOnly = true;
      filterOpts.collectionId = collectionId;
    }

    const eligibleWords = await listVocabWordsForUser(userId, filterOpts);
    if (eligibleWords.length === 0) {
      return res.status(400).json({
        error:
          scope === 'due'
            ? 'No vocabulary words are due for review right now. Try "All Words" or study more cards.'
            : scope === 'saved' || scope === 'collection'
              ? 'No saved vocabulary words match this selection yet.'
              : 'No vocabulary words currently in learning status.',
        code: 'EMPTY_SCOPE',
      });
    }

    const pickedWords = shuffleArray(eligibleWords).slice(0, targetCount);
    const wordIds = pickedWords.map((w) => w.id);

    const candidateQuestions = await db
      .select({ id: vocabQuestions.id, wordId: vocabQuestions.wordId })
      .from(vocabQuestions)
      .where(
        and(
          inArray(vocabQuestions.wordId, wordIds),
          eq(vocabQuestions.questionType, mode),
          eq(vocabQuestions.isPublished, true)
        )
      );

    const qByWord = new Map(candidateQuestions.map((q) => [q.wordId, q.id]));
    const questionIds = shuffleArray(
      wordIds.map((wId) => qByWord.get(wId)).filter((id): id is number => typeof id === 'number')
    );

    if (questionIds.length === 0) {
      return res.status(400).json({ error: 'No predefined questions found for this mode.' });
    }

    const [created] = await db
      .insert(vocabSessions)
      .values({
        userId,
        sessionType: 'practice',
        quizMode: mode,
        scope,
        collectionId: scope === 'collection' ? (collectionId ?? null) : null,
        batchNumber: 1,
        wordIdsJson: wordIds,
        questionIdsJson: questionIds,
        stage: 'quiz',
        currentWordIndex: 0,
        totalQuestions: questionIds.length,
        answeredCount: 0,
        correctCount: 0,
        status: 'in_progress',
      })
      .returning();

    res.status(201).json(await hydrateSessionPayload(created, userId));
  } catch (error) {
    console.error('Error in POST /api/vocab/practice/start:', error);
    res.status(500).json({ error: 'Failed to start Practice quiz.' });
  }
});

router.get('/practice/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) return res.status(400).json({ error: 'Invalid session ID.' });

    const [session] = await db
      .select()
      .from(vocabSessions)
      .where(and(eq(vocabSessions.id, sessionId), eq(vocabSessions.userId, req.dbUser!.id)))
      .limit(1);

    if (!session) return res.status(404).json({ error: 'Practice session not found.' });
    res.json(await hydrateSessionPayload(session, req.dbUser!.id));
  } catch (error) {
    console.error('Error in GET /api/vocab/practice/:sessionId:', error);
    res.status(500).json({ error: 'Failed to load Practice session.' });
  }
});

// Shared server-side grading for Learn & Practice MCQs
router.post('/sessions/:sessionId/answer', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) return res.status(400).json({ error: 'Invalid session ID.' });

    const schema = z.object({
      questionId: z.number().int().positive(),
      selectedChoice: z.enum(['A', 'B', 'C', 'D']),
      timeSpentMs: z.number().int().min(0).max(600_000).default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid answer submission.' });
    }

    const userId = req.dbUser!.id;
    const { questionId, selectedChoice, timeSpentMs } = parsed.data;

    const [session] = await db
      .select()
      .from(vocabSessions)
      .where(and(eq(vocabSessions.id, sessionId), eq(vocabSessions.userId, userId)))
      .limit(1);

    if (!session) return res.status(404).json({ error: 'Vocabulary session not found.' });
    if (!session.questionIdsJson.includes(questionId)) {
      return res.status(400).json({ error: 'Question does not belong to this session.' });
    }

    const [question] = await db
      .select()
      .from(vocabQuestions)
      .where(eq(vocabQuestions.id, questionId))
      .limit(1);
    if (!question) return res.status(404).json({ error: 'Question not found.' });

    const choices = await db
      .select()
      .from(vocabChoices)
      .where(eq(vocabChoices.questionId, questionId));
    const choiceExplanations: Record<string, string> = {};
    for (const c of choices) {
      choiceExplanations[c.label] = c.explanation;
    }

    // Check if already answered in this session (idempotent return without double counting)
    const [existingAttempt] = await db
      .select()
      .from(vocabAttempts)
      .where(
        and(eq(vocabAttempts.sessionId, sessionId), eq(vocabAttempts.questionId, questionId))
      )
      .limit(1);

    if (existingAttempt) {
      return res.json({
        isCorrect: existingAttempt.isCorrect,
        selectedChoice: existingAttempt.selectedChoice,
        correctChoice: question.correctChoice,
        explanation: question.explanation,
        choiceExplanations,
        session: {
          answeredCount: session.answeredCount,
          correctCount: session.correctCount,
          totalQuestions: session.totalQuestions,
          status: session.status,
          stage: session.stage,
        },
      });
    }

    const isCorrect = selectedChoice === question.correctChoice;
    const srsIntervals = await getVocabSrsIntervals();
    const now = new Date();

    await db.insert(vocabAttempts).values({
      userId,
      sessionId,
      questionId,
      wordId: question.wordId,
      questionType: question.questionType,
      selectedChoice,
      isCorrect,
      timeSpentMs,
    });

    // Update student progress for this word
    const [existingProgress] = await db
      .select()
      .from(vocabStudentProgress)
      .where(
        and(
          eq(vocabStudentProgress.userId, userId),
          eq(vocabStudentProgress.wordId, question.wordId)
        )
      )
      .limit(1);

    const nextProgress = applyGradedAnswerToProgress(
      existingProgress
        ? {
            status: existingProgress.status as VocabWordStatus,
            learnedInSession: existingProgress.learnedInSession,
            reviewsCount: existingProgress.reviewsCount,
            practiceAttempts: existingProgress.practiceAttempts,
            correctCount: existingProgress.correctCount,
            incorrectCount: existingProgress.incorrectCount,
            consecutiveCorrect: existingProgress.consecutiveCorrect,
            srsIntervalMinutes: existingProgress.srsIntervalMinutes,
            srsEaseFactorPct: existingProgress.srsEaseFactorPct,
            lastDifficultyRating: existingProgress.lastDifficultyRating as
              | 'again'
              | 'hard'
              | 'good'
              | 'easy'
              | null,
            lastReviewedAt: existingProgress.lastReviewedAt,
            nextReviewAt: existingProgress.nextReviewAt,
            masteredAt: existingProgress.masteredAt,
          }
        : null,
      isCorrect,
      now,
      srsIntervals
    );

    if (existingProgress) {
      await db
        .update(vocabStudentProgress)
        .set({
          status: nextProgress.status,
          learnedInSession:
            existingProgress.learnedInSession || session.sessionType === 'learn',
          practiceAttempts: nextProgress.practiceAttempts,
          correctCount: nextProgress.correctCount,
          incorrectCount: nextProgress.incorrectCount,
          consecutiveCorrect: nextProgress.consecutiveCorrect,
          srsIntervalMinutes: nextProgress.srsIntervalMinutes,
          lastReviewedAt: nextProgress.lastReviewedAt,
          nextReviewAt: nextProgress.nextReviewAt,
          masteredAt: nextProgress.masteredAt,
          updatedAt: now,
        })
        .where(eq(vocabStudentProgress.id, existingProgress.id));
    } else {
      await db.insert(vocabStudentProgress).values({
        userId,
        wordId: question.wordId,
        status: nextProgress.status,
        learnedInSession: session.sessionType === 'learn',
        reviewsCount: 0,
        practiceAttempts: nextProgress.practiceAttempts,
        correctCount: nextProgress.correctCount,
        incorrectCount: nextProgress.incorrectCount,
        consecutiveCorrect: nextProgress.consecutiveCorrect,
        srsIntervalMinutes: nextProgress.srsIntervalMinutes,
        srsEaseFactorPct: nextProgress.srsEaseFactorPct,
        lastReviewedAt: nextProgress.lastReviewedAt,
        nextReviewAt: nextProgress.nextReviewAt,
        masteredAt: nextProgress.masteredAt,
        updatedAt: now,
      });
    }

    const nextAnswered = session.answeredCount + 1;
    const nextCorrect = session.correctCount + (isCorrect ? 1 : 0);
    const isComplete = nextAnswered >= session.totalQuestions;

    const [updatedSession] = await db
      .update(vocabSessions)
      .set({
        answeredCount: nextAnswered,
        correctCount: nextCorrect,
        status: isComplete ? 'completed' : 'in_progress',
        stage: isComplete ? 'completed' : 'quiz',
        completedAt: isComplete ? now : null,
      })
      .where(eq(vocabSessions.id, sessionId))
      .returning();

    res.json({
      isCorrect,
      selectedChoice,
      correctChoice: question.correctChoice,
      explanation: question.explanation,
      choiceExplanations,
      wordStatus: nextProgress.status,
      session: {
        answeredCount: updatedSession.answeredCount,
        correctCount: updatedSession.correctCount,
        totalQuestions: updatedSession.totalQuestions,
        status: updatedSession.status,
        stage: updatedSession.stage,
      },
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/sessions/:sessionId/answer:', error);
    res.status(500).json({ error: 'Failed to grade vocabulary answer.' });
  }
});

// Flashcards queue + SRS rating
router.get('/flashcards', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser!.id;
    const scopeRaw = typeof req.query.scope === 'string' ? req.query.scope : 'due';
    const scope = (['due', 'learning', 'saved', 'all', 'collection'].includes(scopeRaw)
      ? scopeRaw
      : 'due') as 'due' | 'learning' | 'saved' | 'all' | 'collection';
    const collectionId = req.query.collectionId
      ? parsePositiveIntId(String(req.query.collectionId))
      : null;

    const filterOpts: Parameters<typeof listVocabWordsForUser>[1] = {};
    if (scope === 'due') filterOpts.status = 'due';
    else if (scope === 'learning') filterOpts.status = 'learning';
    else if (scope === 'saved') filterOpts.savedOnly = true;
    else if (scope === 'collection' && collectionId) {
      filterOpts.savedOnly = true;
      filterOpts.collectionId = collectionId;
    }

    const [cards, srsIntervals] = await Promise.all([
      listVocabWordsForUser(userId, filterOpts),
      getVocabSrsIntervals(),
    ]);

    // Prioritize due words earliest-due-first, then remaining
    const sorted = [...cards].sort((a, b) => {
      if (a.progress.isDue !== b.progress.isDue) return a.progress.isDue ? -1 : 1;
      const aDue = a.progress.nextReviewAt ? new Date(a.progress.nextReviewAt).getTime() : 0;
      const bDue = b.progress.nextReviewAt ? new Date(b.progress.nextReviewAt).getTime() : 0;
      if (aDue !== bDue) return aDue - bDue;
      return a.sortOrder - b.sortOrder;
    });

    res.json({ cards: sorted, srsIntervals });
  } catch (error) {
    console.error('Error in GET /api/vocab/flashcards:', error);
    res.status(500).json({ error: 'Failed to load flashcards.' });
  }
});

router.post('/flashcards/:wordId/rate', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const wordId = parsePositiveIntId(req.params.wordId);
    if (!wordId) return res.status(400).json({ error: 'Invalid word ID.' });

    const schema = z.object({
      rating: z.enum(['again', 'hard', 'good', 'easy']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid flashcard rating.' });
    }

    const [wordRow] = await db
      .select({ id: vocabWords.id })
      .from(vocabWords)
      .where(and(eq(vocabWords.id, wordId), eq(vocabWords.isPublished, true)))
      .limit(1);
    if (!wordRow) return res.status(404).json({ error: 'Vocabulary word not found.' });

    const userId = req.dbUser!.id;
    const srsIntervals = await getVocabSrsIntervals();
    const now = new Date();

    const [existingProgress] = await db
      .select()
      .from(vocabStudentProgress)
      .where(and(eq(vocabStudentProgress.userId, userId), eq(vocabStudentProgress.wordId, wordId)))
      .limit(1);

    const { next, previousIntervalMinutes, nextIntervalMinutes } = applyFlashcardRatingToProgress(
      existingProgress
        ? {
            status: existingProgress.status as VocabWordStatus,
            learnedInSession: existingProgress.learnedInSession,
            reviewsCount: existingProgress.reviewsCount,
            practiceAttempts: existingProgress.practiceAttempts,
            correctCount: existingProgress.correctCount,
            incorrectCount: existingProgress.incorrectCount,
            consecutiveCorrect: existingProgress.consecutiveCorrect,
            srsIntervalMinutes: existingProgress.srsIntervalMinutes,
            srsEaseFactorPct: existingProgress.srsEaseFactorPct,
            lastDifficultyRating: existingProgress.lastDifficultyRating as
              | 'again'
              | 'hard'
              | 'good'
              | 'easy'
              | null,
            lastReviewedAt: existingProgress.lastReviewedAt,
            nextReviewAt: existingProgress.nextReviewAt,
            masteredAt: existingProgress.masteredAt,
          }
        : null,
      parsed.data.rating,
      now,
      srsIntervals
    );

    if (existingProgress) {
      await db
        .update(vocabStudentProgress)
        .set({
          status: next.status,
          reviewsCount: next.reviewsCount,
          consecutiveCorrect: next.consecutiveCorrect,
          srsIntervalMinutes: next.srsIntervalMinutes,
          srsEaseFactorPct: next.srsEaseFactorPct,
          lastDifficultyRating: next.lastDifficultyRating,
          lastReviewedAt: next.lastReviewedAt,
          nextReviewAt: next.nextReviewAt,
          masteredAt: next.masteredAt,
          updatedAt: now,
        })
        .where(eq(vocabStudentProgress.id, existingProgress.id));
    } else {
      await db.insert(vocabStudentProgress).values({
        userId,
        wordId,
        status: next.status,
        learnedInSession: false,
        reviewsCount: next.reviewsCount,
        practiceAttempts: 0,
        correctCount: 0,
        incorrectCount: 0,
        consecutiveCorrect: 0,
        srsIntervalMinutes: next.srsIntervalMinutes,
        srsEaseFactorPct: next.srsEaseFactorPct,
        lastDifficultyRating: next.lastDifficultyRating,
        lastReviewedAt: next.lastReviewedAt,
        nextReviewAt: next.nextReviewAt,
        masteredAt: null,
        updatedAt: now,
      });
    }

    await db.insert(vocabFlashcardReviews).values({
      userId,
      wordId,
      rating: parsed.data.rating,
      previousIntervalMinutes,
      nextIntervalMinutes,
      scheduledNextReviewAt: next.nextReviewAt!,
      reviewedAt: now,
    });

    res.json({
      wordId,
      rating: parsed.data.rating,
      status: next.status,
      reviewsCount: next.reviewsCount,
      nextIntervalMinutes,
      nextReviewAt: next.nextReviewAt!.toISOString(),
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/flashcards/:wordId/rate:', error);
    res.status(500).json({ error: 'Failed to save flashcard review.' });
  }
});

// Matching Game: generate randomized pairs (5-10) & persist round completion
router.post('/matching/start', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      matchType: z.enum(['definition', 'synonym']).default('definition'),
      pairCount: z.number().int().min(5).max(10).default(8),
      scope: z.enum(['all', 'saved', 'learning', 'due']).default('all'),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid matching game settings.' });
    }

    const userId = req.dbUser!.id;
    const { matchType, pairCount, scope } = parsed.data;
    const filterOpts: Parameters<typeof listVocabWordsForUser>[1] = {};
    if (scope === 'saved') filterOpts.savedOnly = true;
    else if (scope === 'learning') filterOpts.status = 'learning';
    else if (scope === 'due') filterOpts.status = 'due';

    let pool = await listVocabWordsForUser(userId, filterOpts);
    if (pool.length < 5) {
      // Fallback to all words if scoped filter has fewer than 5 pairs
      pool = await listVocabWordsForUser(userId);
    }

    const shuffled = shuffleArray(pool);
    const selectedPairs: Array<{ wordId: number; word: string; target: string }> = [];
    const seenTargets = new Set<string>();

    for (const w of shuffled) {
      if (selectedPairs.length >= pairCount) break;
      if (matchType === 'synonym') {
        const syn = w.synonyms.find((s) => !seenTargets.has(s.toLowerCase()));
        if (!syn) continue;
        seenTargets.add(syn.toLowerCase());
        selectedPairs.push({ wordId: w.id, word: w.word, target: syn });
      } else {
        const def = w.definitionEn;
        if (seenTargets.has(def.toLowerCase())) continue;
        seenTargets.add(def.toLowerCase());
        selectedPairs.push({ wordId: w.id, word: w.word, target: def });
      }
    }

    if (selectedPairs.length < 5) {
      return res.status(400).json({ error: 'Not enough vocabulary pairs available.' });
    }

    const leftCards = shuffleArray(
      selectedPairs.map((p) => ({ wordId: p.wordId, label: p.word }))
    );
    const rightCards = shuffleArray(
      selectedPairs.map((p) => ({ wordId: p.wordId, label: p.target }))
    );

    res.json({
      matchType,
      pairCount: selectedPairs.length,
      leftCards,
      rightCards,
      wordIds: selectedPairs.map((p) => p.wordId),
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/matching/start:', error);
    res.status(500).json({ error: 'Failed to start Matching Game.' });
  }
});

router.post('/matching/complete', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      matchType: z.enum(['definition', 'synonym']),
      pairCount: z.number().int().min(5).max(10),
      matchedPairs: z.number().int().min(1).max(10),
      mistakesCount: z.number().int().min(0).max(200),
      timedMode: z.boolean().default(false),
      elapsedSeconds: z.number().int().min(0).max(3600).default(0),
      wordIds: z.array(z.number().int().positive()).max(10).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid matching round completion payload.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;
    const { accuracyPct, score } = computeMatchingRoundMetrics({
      pairCount: d.pairCount,
      matchedPairs: d.matchedPairs,
      mistakesCount: d.mistakesCount,
      elapsedSeconds: d.elapsedSeconds,
      timedMode: d.timedMode,
    });

    const [saved] = await db
      .insert(vocabMatchingRounds)
      .values({
        userId,
        matchType: d.matchType,
        pairCount: d.pairCount,
        matchedPairs: Math.min(d.pairCount, d.matchedPairs),
        mistakesCount: d.mistakesCount,
        score,
        accuracyPct,
        timedMode: d.timedMode,
        elapsedSeconds: d.elapsedSeconds,
        wordIdsJson: d.wordIds,
      })
      .returning();

    res.status(201).json({
      round: {
        id: saved.id,
        matchType: saved.matchType,
        pairCount: saved.pairCount,
        matchedPairs: saved.matchedPairs,
        mistakesCount: saved.mistakesCount,
        score: saved.score,
        accuracyPct: saved.accuracyPct,
        timedMode: saved.timedMode,
        elapsedSeconds: saved.elapsedSeconds,
        completedAt: saved.completedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/matching/complete:', error);
    res.status(500).json({ error: 'Failed to save Matching Game results.' });
  }
});

router.get('/matching/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const rounds = await db
      .select()
      .from(vocabMatchingRounds)
      .where(eq(vocabMatchingRounds.userId, req.dbUser!.id))
      .orderBy(desc(vocabMatchingRounds.completedAt))
      .limit(10);

    res.json({
      rounds: rounds.map((r) => ({
        id: r.id,
        matchType: r.matchType,
        pairCount: r.pairCount,
        matchedPairs: r.matchedPairs,
        mistakesCount: r.mistakesCount,
        score: r.score,
        accuracyPct: r.accuracyPct,
        timedMode: r.timedMode,
        elapsedSeconds: r.elapsedSeconds,
        completedAt: r.completedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/vocab/matching/history:', error);
    res.status(500).json({ error: 'Failed to load matching game history.' });
  }
});

// My Words & Personal Collections (Strictly saving/organizing existing curated words — NO student word upload)
router.get('/collections', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser!.id;
    const [cols, savedRows] = await Promise.all([
      db
        .select()
        .from(vocabCollections)
        .where(eq(vocabCollections.userId, userId))
        .orderBy(asc(vocabCollections.name)),
      db
        .select({ collectionId: vocabSavedWords.collectionId })
        .from(vocabSavedWords)
        .where(eq(vocabSavedWords.userId, userId)),
    ]);

    const counts = new Map<number, number>();
    for (const s of savedRows) {
      if (s.collectionId) counts.set(s.collectionId, (counts.get(s.collectionId) ?? 0) + 1);
    }

    res.json({
      collections: cols.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        wordCount: counts.get(c.id) ?? 0,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/vocab/collections:', error);
    res.status(500).json({ error: 'Failed to load collections.' });
  }
});

router.post('/collections', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      name: z.string().trim().min(1).max(60),
      description: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Collection name must be 1–60 characters.' });
    }

    const userId = req.dbUser!.id;
    const existing = await db
      .select({ id: vocabCollections.id })
      .from(vocabCollections)
      .where(
        and(
          eq(vocabCollections.userId, userId),
          sql`lower(${vocabCollections.name}) = lower(${parsed.data.name})`
        )
      )
      .limit(1);

    if (existing.length > 0) {
      return res.status(409).json({ error: 'A collection with this name already exists.' });
    }

    const [created] = await db
      .insert(vocabCollections)
      .values({
        userId,
        name: parsed.data.name,
        description: parsed.data.description ?? '',
      })
      .returning();

    res.status(201).json({
      collection: {
        id: created.id,
        name: created.name,
        description: created.description,
        wordCount: 0,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/collections:', error);
    res.status(500).json({ error: 'Failed to create collection.' });
  }
});

router.patch('/collections/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid collection ID.' });

    const schema = z.object({
      name: z.string().trim().min(1).max(60),
      description: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid collection update.' });
    }

    const userId = req.dbUser!.id;
    const [updated] = await db
      .update(vocabCollections)
      .set({
        name: parsed.data.name,
        description: parsed.data.description ?? '',
        updatedAt: new Date(),
      })
      .where(and(eq(vocabCollections.id, id), eq(vocabCollections.userId, userId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Collection not found.' });
    res.json({
      collection: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/collections/:id:', error);
    res.status(500).json({ error: 'Failed to update collection.' });
  }
});

router.delete('/collections/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid collection ID.' });

    const deleted = await db
      .delete(vocabCollections)
      .where(and(eq(vocabCollections.id, id), eq(vocabCollections.userId, req.dbUser!.id)))
      .returning({ id: vocabCollections.id });

    if (deleted.length === 0) return res.status(404).json({ error: 'Collection not found.' });
    res.json({ deleted: true, id });
  } catch (error) {
    console.error('Error in DELETE /api/vocab/collections/:id:', error);
    res.status(500).json({ error: 'Failed to delete collection.' });
  }
});

router.post('/saved', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      wordId: z.number().int().positive(),
      collectionId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid save request.' });
    }

    const userId = req.dbUser!.id;
    const { wordId, collectionId } = parsed.data;

    // Verify word exists in curated SatlyPrep catalog (students cannot create words)
    const [wordExists] = await db
      .select({ id: vocabWords.id })
      .from(vocabWords)
      .where(and(eq(vocabWords.id, wordId), eq(vocabWords.isPublished, true)))
      .limit(1);
    if (!wordExists) return res.status(404).json({ error: 'Vocabulary word not found.' });

    if (collectionId) {
      const [col] = await db
        .select({ id: vocabCollections.id })
        .from(vocabCollections)
        .where(and(eq(vocabCollections.id, collectionId), eq(vocabCollections.userId, userId)))
        .limit(1);
      if (!col) return res.status(404).json({ error: 'Collection not found.' });
    }

    await db
      .insert(vocabSavedWords)
      .values({
        userId,
        wordId,
        collectionId: collectionId ?? null,
      })
      .onConflictDoUpdate({
        target: [vocabSavedWords.userId, vocabSavedWords.wordId],
        set: {
          collectionId: collectionId ?? null,
        },
      });

    res.json({ saved: true, wordId, collectionId: collectionId ?? null });
  } catch (error) {
    console.error('Error in POST /api/vocab/saved:', error);
    res.status(500).json({ error: 'Failed to save vocabulary word.' });
  }
});

router.delete('/saved/:wordId', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const wordId = parsePositiveIntId(req.params.wordId);
    if (!wordId) return res.status(400).json({ error: 'Invalid word ID.' });

    await db
      .delete(vocabSavedWords)
      .where(and(eq(vocabSavedWords.userId, req.dbUser!.id), eq(vocabSavedWords.wordId, wordId)));

    res.json({ saved: false, wordId });
  } catch (error) {
    console.error('Error in DELETE /api/vocab/saved/:wordId:', error);
    res.status(500).json({ error: 'Failed to remove saved word.' });
  }
});

// Progress analytics
router.get('/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const analytics = await getVocabProgressAnalytics(req.dbUser!.id);
    res.json(analytics);
  } catch (error) {
    console.error('Error in GET /api/vocab/progress:', error);
    res.status(500).json({ error: 'Failed to load vocabulary analytics.' });
  }
});

// Admin-only SRS interval configuration
router.get('/admin/srs-settings', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const intervals = await getVocabSrsIntervals();
    res.json({ srsIntervals: intervals });
  } catch (error) {
    console.error('Error in GET /api/vocab/admin/srs-settings:', error);
    res.status(500).json({ error: 'Failed to load SRS settings.' });
  }
});

router.patch('/admin/srs-settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      againMinutes: z.number().int().min(1).max(1440).optional(),
      hardMinutes: z.number().int().min(60).max(43200).optional(),
      goodMinutes: z.number().int().min(120).max(129600).optional(),
      easyMinutes: z.number().int().min(240).max(259200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid SRS interval configuration.' });
    }
    const current = await getVocabSrsIntervals();
    const updated = await setVocabSrsIntervals(
      { ...current, ...parsed.data },
      req.dbUser!.email
    );
    res.json({ srsIntervals: updated });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/admin/srs-settings:', error);
    res.status(500).json({ error: 'Failed to save SRS settings.' });
  }
});

// ============================================================================
// Admin-Only Vocabulary Bank Management Routes
// ============================================================================

const ADMIN_POS_VALUES = ['verb', 'adjective', 'noun', 'adverb'] as const;
const ADMIN_DIFFICULTY_VALUES = ['foundation', 'core', 'advanced'] as const;
const ADMIN_TRANSLATION_KEYS = ['ar', 'es', 'it', 'hi', 'fr', 'de', 'tr', 'pt'] as const;
const CHOICE_LABELS = ['A', 'B', 'C', 'D'] as const;

function sanitizeAdminTranslations(
  raw: Record<string, string | undefined> | null | undefined
): Record<(typeof ADMIN_TRANSLATION_KEYS)[number], string> {
  const out: Record<(typeof ADMIN_TRANSLATION_KEYS)[number], string> = {
    ar: '',
    es: '',
    it: '',
    hi: '',
    fr: '',
    de: '',
    tr: '',
    pt: '',
  };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ADMIN_TRANSLATION_KEYS) {
    const val = raw[key];
    if (typeof val === 'string') {
      out[key] = val.trim().slice(0, 300);
    }
  }
  return out;
}

function sanitizeTermList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
          .slice(0, 20)
      )
    );
  }
  if (typeof raw === 'string') {
    return Array.from(
      new Set(
        raw
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20)
      )
    );
  }
  return [];
}

function deriveSentenceCompletionPrompt(
  word: string,
  exampleSentence: string,
  customPrompt?: string | null
): string {
  const trimmedCustom = (customPrompt ?? '').trim();
  if (trimmedCustom) {
    return trimmedCustom.includes('______') ? trimmedCustom : `${trimmedCustom} (______)`;
  }
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (escaped) {
    const boundaryRe = new RegExp(`\\b${escaped}[a-z]*\\b`, 'i');
    if (boundaryRe.test(exampleSentence)) {
      return exampleSentence.replace(boundaryRe, '______');
    }
  }
  return `Which word best completes the idea: ______ ("${exampleSentence}")`;
}

function buildSeedDefFromRow(
  row: typeof vocabWords.$inferSelect,
  overrides?: {
    sentenceCompletionPrompt?: string | null;
    contextPassage?: string | null;
    contextQuestionPrompt?: string | null;
  }
): VocabSeedWordDef {
  const translations = sanitizeAdminTranslations(row.translationsJson);
  const pos = (ADMIN_POS_VALUES as readonly string[]).includes(row.partOfSpeech)
    ? (row.partOfSpeech as VocabSeedWordDef['partOfSpeech'])
    : 'verb';
  const diff = (ADMIN_DIFFICULTY_VALUES as readonly string[]).includes(row.difficulty)
    ? (row.difficulty as VocabSeedWordDef['difficulty'])
    : 'core';
  const seedMatch = VOCAB_SEED_WORDS.find((s) => s.slug === row.slug);

  return {
    slug: row.slug,
    word: row.word,
    partOfSpeech: pos,
    definitionEn: row.definitionEn,
    translations,
    exampleSentence: row.exampleSentence,
    sentenceCompletionPrompt: deriveSentenceCompletionPrompt(
      row.word,
      row.exampleSentence,
      overrides?.sentenceCompletionPrompt ?? seedMatch?.sentenceCompletionPrompt
    ),
    contextPassage:
      (overrides?.contextPassage ?? '').trim() ||
      seedMatch?.contextPassage ||
      row.exampleSentence,
    contextQuestionPrompt:
      (overrides?.contextQuestionPrompt ?? '').trim() ||
      seedMatch?.contextQuestionPrompt ||
      `As used in the passage, what does "${row.word}" most nearly mean?`,
    synonyms: Array.isArray(row.synonymsJson) ? row.synonymsJson : [],
    antonyms: Array.isArray(row.antonymsJson) ? row.antonymsJson : [],
    wordRoot: row.wordRoot ?? '',
    difficulty: diff,
  };
}

async function loadDbDistractorPool(): Promise<VocabSeedWordDef[]> {
  const rows = await db
    .select()
    .from(vocabWords)
    .orderBy(asc(vocabWords.sortOrder), asc(vocabWords.id));
  const map = new Map<string, VocabSeedWordDef>();
  for (const row of rows) {
    map.set(row.slug, buildSeedDefFromRow(row));
  }
  for (const seed of VOCAB_SEED_WORDS) {
    if (!map.has(seed.slug)) {
      map.set(seed.slug, seed);
    }
  }
  return Array.from(map.values());
}

function toAdminWordDTO(
  row: typeof vocabWords.$inferSelect,
  questionCount: number
): AdminVocabWordDTO {
  return {
    id: row.id,
    slug: row.slug,
    word: row.word,
    partOfSpeech: row.partOfSpeech,
    definitionEn: row.definitionEn,
    translations: sanitizeAdminTranslations(row.translationsJson),
    exampleSentence: row.exampleSentence,
    synonyms: Array.isArray(row.synonymsJson) ? row.synonymsJson : [],
    antonyms: Array.isArray(row.antonymsJson) ? row.antonymsJson : [],
    wordRoot: row.wordRoot ?? '',
    difficulty: row.difficulty,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    questionCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function loadAdminQuestionsForWord(wordId: number): Promise<AdminVocabQuestionDTO[]> {
  const qRows = await db
    .select()
    .from(vocabQuestions)
    .where(eq(vocabQuestions.wordId, wordId))
    .orderBy(asc(vocabQuestions.id));
  if (qRows.length === 0) return [];

  const qIds = qRows.map((q) => q.id);
  const cRows = await db
    .select()
    .from(vocabChoices)
    .where(inArray(vocabChoices.questionId, qIds))
    .orderBy(asc(vocabChoices.label), asc(vocabChoices.id));

  const choiceMap = new Map<number, typeof cRows>();
  for (const c of cRows) {
    const arr = choiceMap.get(c.questionId) ?? [];
    arr.push(c);
    choiceMap.set(c.questionId, arr);
  }

  return qRows.map((q) => ({
    id: q.id,
    wordId: q.wordId,
    code: q.code,
    questionType: q.questionType as VocabQuestionType,
    promptText: q.promptText,
    passageText: q.passageText,
    correctChoice: (CHOICE_LABELS as readonly string[]).includes(q.correctChoice)
      ? (q.correctChoice as 'A' | 'B' | 'C' | 'D')
      : 'A',
    explanation: q.explanation,
    isPublished: q.isPublished,
    choices: (choiceMap.get(q.id) ?? []).map((c) => ({
      id: c.id,
      label: (CHOICE_LABELS as readonly string[]).includes(c.label)
        ? (c.label as 'A' | 'B' | 'C' | 'D')
        : 'A',
      choiceText: c.choiceText,
      explanation: c.explanation,
    })),
  }));
}

const adminWordBodySchema = z.object({
  word: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(100).optional(),
  partOfSpeech: z.enum(ADMIN_POS_VALUES),
  definitionEn: z.string().trim().min(3).max(500),
  translations: z.record(z.string(), z.string().max(300)).optional(),
  exampleSentence: z.string().trim().min(5).max(800),
  synonyms: z.union([z.array(z.string().max(80)), z.string().max(500)]).optional(),
  antonyms: z.union([z.array(z.string().max(80)), z.string().max(500)]).optional(),
  wordRoot: z.string().trim().max(300).optional(),
  difficulty: z.enum(ADMIN_DIFFICULTY_VALUES).default('core'),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  isPublished: z.boolean().default(true),
  sentenceCompletionPrompt: z.string().trim().max(800).optional(),
  contextPassage: z.string().trim().max(1500).optional(),
  contextQuestionPrompt: z.string().trim().max(500).optional(),
});

router.get('/admin/words', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await ensureSeeded();
    const [wordRows, qCounts] = await Promise.all([
      db.select().from(vocabWords).orderBy(asc(vocabWords.sortOrder), asc(vocabWords.id)),
      db
        .select({ wordId: vocabQuestions.wordId, total: count() })
        .from(vocabQuestions)
        .groupBy(vocabQuestions.wordId),
    ]);
    const countMap = new Map<number, number>(qCounts.map((r) => [r.wordId, Number(r.total)]));
    res.json({
      words: wordRows.map((row) => toAdminWordDTO(row, countMap.get(row.id) ?? 0)),
    });
  } catch (error) {
    console.error('Error in GET /api/vocab/admin/words:', error);
    res.status(500).json({ error: 'Failed to load vocabulary bank.' });
  }
});

router.patch('/admin/words/reorder', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      wordIds: z.array(z.number().int().positive()).min(1).max(5000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid word order payload.' });
    }

    const orderedIds = Array.from(new Set(parsed.data.wordIds));
    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: vocabWords.id })
        .from(vocabWords)
        .orderBy(asc(vocabWords.sortOrder), asc(vocabWords.id));
      const remainingIds = existing.map((r) => r.id).filter((id) => !orderedIds.includes(id));
      const finalOrder = [...orderedIds, ...remainingIds];

      for (let idx = 0; idx < finalOrder.length; idx++) {
        await tx
          .update(vocabWords)
          .set({ sortOrder: idx + 1, updatedAt: new Date() })
          .where(eq(vocabWords.id, finalOrder[idx]));
      }
    });

    await logSecurityEvent({
      eventType: 'admin_vocab_words_reordered',
      severity: 'info',
      req,
      endpoint: '/api/vocab/admin/words/reorder',
      details: { count: orderedIds.length },
    });

    res.json({ ok: true, count: orderedIds.length });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/admin/words/reorder:', error);
    res.status(500).json({ error: 'Failed to reorder vocabulary words.' });
  }
});

router.post('/admin/words/import', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      words: z.array(adminWordBodySchema).min(1).max(250),
      overwriteExisting: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid import payload. Check required columns (word, partOfSpeech, definitionEn, exampleSentence).',
        issues: parsed.error.issues.slice(0, 5),
      });
    }

    const [{ maxSort }] = await db
      .select({ maxSort: sql<number>`coalesce(max(${vocabWords.sortOrder}), 0)` })
      .from(vocabWords);
    let nextSort = Number(maxSort) + 1;

    const existingRows = await db.select().from(vocabWords);
    const bySlug = new Map(existingRows.map((r) => [r.slug.toLowerCase(), r]));
    const byWord = new Map(existingRows.map((r) => [r.word.toLowerCase(), r]));

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];
    const importedEntries: Array<{
      row: typeof vocabWords.$inferSelect;
      overrides: {
        sentenceCompletionPrompt?: string;
        contextPassage?: string;
        contextQuestionPrompt?: string;
      };
      index: number;
    }> = [];

    for (let i = 0; i < parsed.data.words.length; i++) {
      const item = parsed.data.words[i];
      const cleanWord = item.word.trim();
      const slug = slugifyVocabWord(item.slug || cleanWord);
      if (!slug) {
        errors.push(`Row ${i + 1}: "${cleanWord}" did not produce a valid slug.`);
        skipped++;
        continue;
      }

      const existing = bySlug.get(slug) ?? byWord.get(cleanWord.toLowerCase());
      const synonyms = sanitizeTermList(item.synonyms);
      const antonyms = sanitizeTermList(item.antonyms);
      const translations = sanitizeAdminTranslations(item.translations);

      if (existing) {
        if (!parsed.data.overwriteExisting) {
          skipped++;
          continue;
        }
        const [updatedRow] = await db
          .update(vocabWords)
          .set({
            word: cleanWord,
            partOfSpeech: item.partOfSpeech,
            definitionEn: item.definitionEn.trim(),
            translationsJson: translations,
            exampleSentence: item.exampleSentence.trim(),
            synonymsJson: synonyms,
            antonymsJson: antonyms,
            wordRoot: (item.wordRoot ?? '').trim(),
            difficulty: item.difficulty,
            isPublished: item.isPublished,
            updatedAt: new Date(),
          })
          .where(eq(vocabWords.id, existing.id))
          .returning();

        bySlug.set(updatedRow.slug.toLowerCase(), updatedRow);
        byWord.set(updatedRow.word.toLowerCase(), updatedRow);
        updated++;
        importedEntries.push({
          row: updatedRow,
          overrides: {
            sentenceCompletionPrompt: item.sentenceCompletionPrompt,
            contextPassage: item.contextPassage,
            contextQuestionPrompt: item.contextQuestionPrompt,
          },
          index: i,
        });
      } else {
        const sortOrder = item.sortOrder && item.sortOrder > 0 ? item.sortOrder : nextSort++;
        const [insertedRow] = await db
          .insert(vocabWords)
          .values({
            slug,
            word: cleanWord,
            partOfSpeech: item.partOfSpeech,
            definitionEn: item.definitionEn.trim(),
            translationsJson: translations,
            exampleSentence: item.exampleSentence.trim(),
            synonymsJson: synonyms,
            antonymsJson: antonyms,
            wordRoot: (item.wordRoot ?? '').trim(),
            difficulty: item.difficulty,
            sortOrder,
            isPublished: item.isPublished,
          })
          .returning();

        bySlug.set(insertedRow.slug.toLowerCase(), insertedRow);
        byWord.set(insertedRow.word.toLowerCase(), insertedRow);
        created++;
        importedEntries.push({
          row: insertedRow,
          overrides: {
            sentenceCompletionPrompt: item.sentenceCompletionPrompt,
            contextPassage: item.contextPassage,
            contextQuestionPrompt: item.contextQuestionPrompt,
          },
          index: i,
        });
      }
    }

    if (importedEntries.length > 0) {
      const distractorPool = await loadDbDistractorPool();
      for (const entry of importedEntries) {
        const def = buildSeedDefFromRow(entry.row, entry.overrides);
        await upsertQuestionsForWord({
          wordId: entry.row.id,
          def,
          index: entry.index,
          distractorPool,
          overwriteExisting: parsed.data.overwriteExisting,
          isPublished: entry.row.isPublished,
        });
      }
    }

    await logSecurityEvent({
      eventType: 'admin_vocab_words_imported',
      severity: 'info',
      req,
      endpoint: '/api/vocab/admin/words/import',
      details: { created, updated, skipped, total: parsed.data.words.length },
    });

    res.json({
      created,
      updated,
      skipped,
      total: parsed.data.words.length,
      errors,
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/admin/words/import:', error);
    res.status(500).json({ error: 'Failed to import vocabulary words.' });
  }
});

router.get('/admin/words/:wordId', requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureSeeded();
    const wordId = parsePositiveIntId(req.params.wordId);
    if (!wordId) return res.status(400).json({ error: 'Invalid word ID.' });

    const [row] = await db
      .select()
      .from(vocabWords)
      .where(eq(vocabWords.id, wordId))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Vocabulary word not found.' });

    const questions = await loadAdminQuestionsForWord(row.id);
    res.json({
      word: toAdminWordDTO(row, questions.length),
      questions,
    });
  } catch (error) {
    console.error('Error in GET /api/vocab/admin/words/:wordId:', error);
    res.status(500).json({ error: 'Failed to load vocabulary word details.' });
  }
});

router.post('/admin/words', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const parsed = adminWordBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid vocabulary word fields.',
        issues: parsed.error.issues.slice(0, 5),
      });
    }

    const cleanWord = parsed.data.word.trim();
    const slug = slugifyVocabWord(parsed.data.slug || cleanWord);
    if (!slug) {
      return res.status(400).json({ error: 'Word must contain alphanumeric characters.' });
    }

    const [duplicate] = await db
      .select({ id: vocabWords.id, word: vocabWords.word, slug: vocabWords.slug })
      .from(vocabWords)
      .where(
        sql`lower(${vocabWords.word}) = lower(${cleanWord}) OR ${vocabWords.slug} = ${slug}`
      )
      .limit(1);
    if (duplicate) {
      return res.status(409).json({
        error: `A vocabulary word matching "${duplicate.word}" (${duplicate.slug}) already exists.`,
      });
    }

    const [{ maxSort }] = await db
      .select({ maxSort: sql<number>`coalesce(max(${vocabWords.sortOrder}), 0)` })
      .from(vocabWords);
    const sortOrder =
      parsed.data.sortOrder && parsed.data.sortOrder > 0
        ? parsed.data.sortOrder
        : Number(maxSort) + 1;

    const translations = sanitizeAdminTranslations(parsed.data.translations);
    const synonyms = sanitizeTermList(parsed.data.synonyms);
    const antonyms = sanitizeTermList(parsed.data.antonyms);

    const [created] = await db
      .insert(vocabWords)
      .values({
        slug,
        word: cleanWord,
        partOfSpeech: parsed.data.partOfSpeech,
        definitionEn: parsed.data.definitionEn.trim(),
        translationsJson: translations,
        exampleSentence: parsed.data.exampleSentence.trim(),
        synonymsJson: synonyms,
        antonymsJson: antonyms,
        wordRoot: (parsed.data.wordRoot ?? '').trim(),
        difficulty: parsed.data.difficulty,
        sortOrder,
        isPublished: parsed.data.isPublished,
      })
      .returning();

    const distractorPool = await loadDbDistractorPool();
    const def = buildSeedDefFromRow(created, {
      sentenceCompletionPrompt: parsed.data.sentenceCompletionPrompt,
      contextPassage: parsed.data.contextPassage,
      contextQuestionPrompt: parsed.data.contextQuestionPrompt,
    });
    await upsertQuestionsForWord({
      wordId: created.id,
      def,
      index: sortOrder,
      distractorPool,
      overwriteExisting: false,
      isPublished: created.isPublished,
    });

    const questions = await loadAdminQuestionsForWord(created.id);

    await logSecurityEvent({
      eventType: 'admin_vocab_word_created',
      severity: 'info',
      req,
      endpoint: '/api/vocab/admin/words',
      details: { wordId: created.id, word: created.word },
    });

    res.status(201).json({
      word: toAdminWordDTO(created, questions.length),
      questions,
    });
  } catch (error) {
    console.error('Error in POST /api/vocab/admin/words:', error);
    res.status(500).json({ error: 'Failed to create vocabulary word.' });
  }
});

router.patch('/admin/words/:wordId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const wordId = parsePositiveIntId(req.params.wordId);
    if (!wordId) return res.status(400).json({ error: 'Invalid word ID.' });

    const patchSchema = adminWordBodySchema.partial().extend({
      regenerateQuestions: z.boolean().optional(),
    });
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid vocabulary word update.',
        issues: parsed.error.issues.slice(0, 5),
      });
    }

    const [existing] = await db
      .select()
      .from(vocabWords)
      .where(eq(vocabWords.id, wordId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Vocabulary word not found.' });

    const nextWord = parsed.data.word !== undefined ? parsed.data.word.trim() : existing.word;
    const nextSlug =
      parsed.data.slug !== undefined
        ? slugifyVocabWord(parsed.data.slug)
        : existing.slug;
    if (!nextSlug) {
      return res.status(400).json({ error: 'Slug must contain alphanumeric characters.' });
    }

    const [collision] = await db
      .select({ id: vocabWords.id, word: vocabWords.word })
      .from(vocabWords)
      .where(
        and(
          ne(vocabWords.id, wordId),
          sql`lower(${vocabWords.word}) = lower(${nextWord}) OR ${vocabWords.slug} = ${nextSlug}`
        )
      )
      .limit(1);
    if (collision) {
      return res.status(409).json({
        error: `Another vocabulary word ("${collision.word}") already uses this word or slug.`,
      });
    }

    const nextTranslations =
      parsed.data.translations !== undefined
        ? sanitizeAdminTranslations({ ...existing.translationsJson, ...parsed.data.translations })
        : sanitizeAdminTranslations(existing.translationsJson);
    const nextSynonyms =
      parsed.data.synonyms !== undefined
        ? sanitizeTermList(parsed.data.synonyms)
        : Array.isArray(existing.synonymsJson)
          ? existing.synonymsJson
          : [];
    const nextAntonyms =
      parsed.data.antonyms !== undefined
        ? sanitizeTermList(parsed.data.antonyms)
        : Array.isArray(existing.antonymsJson)
          ? existing.antonymsJson
          : [];
    const nextPublished =
      parsed.data.isPublished !== undefined ? parsed.data.isPublished : existing.isPublished;

    const [updated] = await db
      .update(vocabWords)
      .set({
        word: nextWord,
        slug: nextSlug,
        partOfSpeech: parsed.data.partOfSpeech ?? existing.partOfSpeech,
        definitionEn:
          parsed.data.definitionEn !== undefined
            ? parsed.data.definitionEn.trim()
            : existing.definitionEn,
        translationsJson: nextTranslations,
        exampleSentence:
          parsed.data.exampleSentence !== undefined
            ? parsed.data.exampleSentence.trim()
            : existing.exampleSentence,
        synonymsJson: nextSynonyms,
        antonymsJson: nextAntonyms,
        wordRoot:
          parsed.data.wordRoot !== undefined
            ? parsed.data.wordRoot.trim()
            : existing.wordRoot,
        difficulty: parsed.data.difficulty ?? existing.difficulty,
        sortOrder: parsed.data.sortOrder ?? existing.sortOrder,
        isPublished: nextPublished,
        updatedAt: new Date(),
      })
      .where(eq(vocabWords.id, wordId))
      .returning();

    if (parsed.data.isPublished !== undefined && parsed.data.isPublished !== existing.isPublished) {
      await db
        .update(vocabQuestions)
        .set({ isPublished: nextPublished })
        .where(eq(vocabQuestions.wordId, wordId));
    }

    if (parsed.data.regenerateQuestions) {
      const distractorPool = await loadDbDistractorPool();
      const def = buildSeedDefFromRow(updated, {
        sentenceCompletionPrompt: parsed.data.sentenceCompletionPrompt,
        contextPassage: parsed.data.contextPassage,
        contextQuestionPrompt: parsed.data.contextQuestionPrompt,
      });
      await upsertQuestionsForWord({
        wordId: updated.id,
        def,
        index: updated.sortOrder,
        distractorPool,
        overwriteExisting: true,
        isPublished: updated.isPublished,
      });
    }

    const questions = await loadAdminQuestionsForWord(updated.id);

    await logSecurityEvent({
      eventType: 'admin_vocab_word_updated',
      severity: 'info',
      req,
      endpoint: `/api/vocab/admin/words/${wordId}`,
      details: {
        wordId: updated.id,
        word: updated.word,
        regenerateQuestions: Boolean(parsed.data.regenerateQuestions),
      },
    });

    res.json({
      word: toAdminWordDTO(updated, questions.length),
      questions,
    });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/admin/words/:wordId:', error);
    res.status(500).json({ error: 'Failed to update vocabulary word.' });
  }
});

router.delete('/admin/words/:wordId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const wordId = parsePositiveIntId(req.params.wordId);
    if (!wordId) return res.status(400).json({ error: 'Invalid word ID.' });

    const [deleted] = await db
      .delete(vocabWords)
      .where(eq(vocabWords.id, wordId))
      .returning({ id: vocabWords.id, word: vocabWords.word });
    if (!deleted) return res.status(404).json({ error: 'Vocabulary word not found.' });

    await logSecurityEvent({
      eventType: 'admin_vocab_word_deleted',
      severity: 'warning',
      req,
      endpoint: `/api/vocab/admin/words/${wordId}`,
      details: { wordId: deleted.id, word: deleted.word },
    });

    res.json({ deleted: true, id: deleted.id });
  } catch (error) {
    console.error('Error in DELETE /api/vocab/admin/words/:wordId:', error);
    res.status(500).json({ error: 'Failed to delete vocabulary word.' });
  }
});

router.patch('/admin/questions/:questionId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const questionId = parsePositiveIntId(req.params.questionId);
    if (!questionId) return res.status(400).json({ error: 'Invalid question ID.' });

    const schema = z.object({
      promptText: z.string().trim().min(3).max(800),
      passageText: z.string().trim().max(1500).nullable().optional(),
      correctChoice: z.enum(CHOICE_LABELS),
      explanation: z.string().trim().min(3).max(1200),
      isPublished: z.boolean().optional(),
      choices: z
        .array(
          z.object({
            label: z.enum(CHOICE_LABELS),
            choiceText: z.string().trim().min(1).max(400),
            explanation: z.string().trim().max(600).default(''),
          })
        )
        .length(4)
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid question update payload.',
        issues: parsed.error.issues.slice(0, 5),
      });
    }

    if (parsed.data.choices) {
      const labels = new Set(parsed.data.choices.map((c) => c.label));
      if (labels.size !== 4) {
        return res.status(400).json({ error: 'All four choice labels (A, B, C, D) are required.' });
      }
    }

    const updatedQuestion = await db.transaction(async (tx) => {
      const [existingQ] = await tx
        .select()
        .from(vocabQuestions)
        .where(eq(vocabQuestions.id, questionId))
        .limit(1);
      if (!existingQ) return null;

      const [nextQ] = await tx
        .update(vocabQuestions)
        .set({
          promptText: parsed.data.promptText.trim(),
          passageText:
            parsed.data.passageText === undefined
              ? existingQ.passageText
              : parsed.data.passageText?.trim() || null,
          correctChoice: parsed.data.correctChoice,
          explanation: parsed.data.explanation.trim(),
          isPublished:
            parsed.data.isPublished !== undefined ? parsed.data.isPublished : existingQ.isPublished,
        })
        .where(eq(vocabQuestions.id, questionId))
        .returning();

      if (parsed.data.choices) {
        for (const ch of parsed.data.choices) {
          await tx
            .insert(vocabChoices)
            .values({
              questionId,
              label: ch.label,
              choiceText: ch.choiceText.trim(),
              explanation: ch.explanation.trim(),
            })
            .onConflictDoUpdate({
              target: [vocabChoices.questionId, vocabChoices.label],
              set: {
                choiceText: ch.choiceText.trim(),
                explanation: ch.explanation.trim(),
              },
            });
        }
      }

      const cRows = await tx
        .select()
        .from(vocabChoices)
        .where(eq(vocabChoices.questionId, questionId))
        .orderBy(asc(vocabChoices.label), asc(vocabChoices.id));

      return {
        id: nextQ.id,
        wordId: nextQ.wordId,
        code: nextQ.code,
        questionType: nextQ.questionType as VocabQuestionType,
        promptText: nextQ.promptText,
        passageText: nextQ.passageText,
        correctChoice: nextQ.correctChoice as 'A' | 'B' | 'C' | 'D',
        explanation: nextQ.explanation,
        isPublished: nextQ.isPublished,
        choices: cRows.map((c) => ({
          id: c.id,
          label: c.label as 'A' | 'B' | 'C' | 'D',
          choiceText: c.choiceText,
          explanation: c.explanation,
        })),
      } satisfies AdminVocabQuestionDTO;
    });

    if (!updatedQuestion) return res.status(404).json({ error: 'Vocabulary question not found.' });

    await logSecurityEvent({
      eventType: 'admin_vocab_question_updated',
      severity: 'info',
      req,
      endpoint: `/api/vocab/admin/questions/${questionId}`,
      details: { questionId, wordId: updatedQuestion.wordId },
    });

    res.json({ question: updatedQuestion });
  } catch (error) {
    console.error('Error in PATCH /api/vocab/admin/questions/:questionId:', error);
    res.status(500).json({ error: 'Failed to update vocabulary question.' });
  }
});

export default router;
