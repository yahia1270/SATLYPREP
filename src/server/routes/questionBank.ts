import { Router, type Response } from 'express';
import { and, count, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  answerChoices,
  bookmarks,
  dailyQuestions,
  desmosGuideMedia,
  domains,
  examAnswers,
  examAttempts,
  exams,
  practiceSessions,
  questionAnnotations,
  questionDiagrams,
  questionAttempts,
  questions,
  reportedQuestions,
  rushSessionAnswers,
  rushSessions,
  subjects,
  topics,
  users,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { formatExplanationPayload } from '../../lib/explanationSteps.ts';
import { pickDistinctTemplates, questionTemplateKey } from '../../lib/questionTemplates.ts';
import { AuthRequest, optionalAuth, requireAuth } from '../../middleware/auth.ts';
import {
  computeStudyStreak,
  getQuestionIdsServedToday,
  getUserDailyUsage,
  getUserFullAnalytics,
} from '../helpers/analytics.ts';
import { evaluateReferralQualificationForUser } from '../helpers/referralRewards.ts';
import {
  canAccessQuestion,
  getExamLockedQuestionIds,
  getPermittedAnswerQuestionIds,
  hasPremiumEntitlement,
  isAdminUser,
  isSessionQuestionIdValid,
  parsePositiveIntId,
  sendExamQuestionLocked,
} from '../helpers/dbPermissions.ts';
import {
  createAuditedRateLimiter,
  trackQuestionExtractionVolume,
} from '../helpers/securityAudit.ts';
import { plausibleTimeAvg, resolveServerTimedMs } from '../helpers/answerTiming.ts';

import {
  QUESTION_DESMOS_GUIDE_COLUMNS,
  QUESTION_LIST_COLUMNS,
} from '../helpers/questionColumns.ts';
import {
  isPlausibleSubmittedResponse,
  isQuestionResponseCorrect,
  isSprQuestionType,
} from '../../lib/studentProducedResponse.ts';
import { buildSprHint } from '../../lib/sprHint.ts';

const router = Router();

const MAX_PRACTICE_BATCH = 50;
const DEFAULT_ALL_TOPICS_BATCH = 25;
const DEFAULT_REVIEW_PAGE_LIMIT = 25;
const MAX_REVIEW_PAGE_LIMIT = 50;

const catalogReadLimiter = createAuditedRateLimiter({
  bucket: 'qb:catalog',
  windowMs: 60_000,
  maxAttempts: 60,
  message: 'Too many Question Bank catalog requests. Please wait a moment.',
});

const sessionStartLimiter = createAuditedRateLimiter({
  bucket: 'qb:session-start',
  windowMs: 5 * 60_000,
  maxAttempts: 15,
  message: 'Too many practice sessions started recently. Please wait a few minutes.',
});

const answerActionLimiter = createAuditedRateLimiter({
  bucket: 'qb:answer',
  windowMs: 60_000,
  maxAttempts: 60,
  message: 'Too many answer requests. Please slow down briefly.',
});

const reviewReadLimiter = createAuditedRateLimiter({
  bucket: 'qb:review',
  windowMs: 60_000,
  maxAttempts: 40,
  message: 'Too many saved/mistake review requests. Please wait a moment.',
});

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_REVIEW_PAGE_LIMIT).default(DEFAULT_REVIEW_PAGE_LIMIT),
});

/**
 * Media authorization: a stored figure / Desmos solution file has no access rules of its own; it
 * inherits them from the question(s) that reference it by URL. Unreferenced (orphaned) or draft-only
 * media is admin-only. Unauthorized requests get 404 so ids can't be probed for existence.
 */
type MediaRefQuestion = { id: number; isPublished: boolean; approvalStatus: string | null; isPremium: boolean };

async function questionsReferencingMedia(kind: 'diagram' | 'desmos', id: number): Promise<MediaRefQuestion[]> {
  const prefix = kind === 'diagram' ? '/api/question-bank/diagrams/' : '/api/question-bank/desmos-media/';
  // The id must end where the URL's id ends (so /diagrams/1 never matches /diagrams/12).
  const pattern = `${prefix}${id}([^0-9]|$)`;
  const cols = {
    id: questions.id,
    isPublished: questions.isPublished,
    approvalStatus: questions.approvalStatus,
    isPremium: questions.isPremium,
  };
  if (kind === 'diagram') {
    return db
      .select(cols)
      .from(questions)
      .where(
        or(
          sql`${questions.diagramUrl} ~ ${pattern}`,
          sql`${questions.promptText} ~ ${pattern}`,
          sql`${questions.passageText} ~ ${pattern}`,
          sql`exists (select 1 from ${answerChoices} where ${answerChoices.questionId} = ${questions.id} and ${answerChoices.choiceText} ~ ${pattern})`
        )
      );
  }
  return db
    .select(cols)
    .from(questions)
    .where(
      or(
        sql`${questions.desmosGuideMediaUrl} ~ ${pattern}`,
        sql`${questions.desmosImageUrl} ~ ${pattern}`,
        sql`${questions.desmosGuideText} ~ ${pattern}`
      )
    );
}

const mediaNotFound = (res: Response) => res.status(404).json({ error: 'Not found.' });

router.get('/diagrams/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid diagram ID.' });

    // Figures are part of the question itself: visible to whoever may see the question. Free
    // published questions are shown to guests (daily question), so their figures stay public.
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    let publiclyVisible = false;
    if (!isAdmin) {
      const refs = await questionsReferencingMedia('diagram', id);
      publiclyVisible = refs.some((q) => canAccessQuestion(q, { isAdmin: false, hasPremium: false }));
      let allowed = publiclyVisible;
      if (!allowed && req.dbUser && refs.length > 0) {
        const hasPremium = await hasPremiumEntitlement(req.dbUser.id, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
        allowed = refs.some((q) => canAccessQuestion(q, { isAdmin: false, hasPremium }));
      }
      if (!allowed) return mediaNotFound(res);
    }
    const [row] = await db
      .select({ mimeType: questionDiagrams.mimeType, imageDataBase64: questionDiagrams.imageDataBase64 })
      .from(questionDiagrams)
      .where(eq(questionDiagrams.id, id))
      .limit(1);
    if (!row || !/^image\/(png|jpeg|webp)$/.test(row.mimeType)) {
      return res.status(404).json({ error: 'Diagram not found.' });
    }
    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    // Restricted figures must never be stored by shared caches/CDNs.
    res.setHeader('Cache-Control', publiclyVisible ? 'public, max-age=86400' : 'private, max-age=3600');
    if (!publiclyVisible) res.setHeader('Vary', 'Cookie');
    return res.send(Buffer.from(row.imageDataBase64, 'base64'));
  } catch (error) {
    console.error('Error serving question diagram:', error);
    return res.status(500).json({ error: 'Failed to load diagram.' });
  }
});

router.get('/desmos-media/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid media ID.' });

    // Desmos media are worked solutions: same rules as GET /questions/:id/desmos-guide
    // (signed in, question accessible incl. Premium, and not part of an exam in progress).
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!isAdmin) {
      const userId = req.dbUser!.id;
      const refs = await questionsReferencingMedia('desmos', id);
      if (refs.length === 0) return mediaNotFound(res);
      const [hasPremium, locked] = await Promise.all([
        hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified),
        getExamLockedQuestionIds(userId),
      ]);
      const allowed = refs.some((q) => canAccessQuestion(q, { isAdmin: false, hasPremium }) && !locked.has(q.id));
      if (!allowed) return mediaNotFound(res);
    }
    const [row] = await db
      .select({
        mimeType: desmosGuideMedia.mimeType,
        dataBase64: desmosGuideMedia.dataBase64,
      })
      .from(desmosGuideMedia)
      .where(eq(desmosGuideMedia.id, id))
      .limit(1);

    if (
      !row ||
      !/^(?:image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm))$/.test(row.mimeType)
    ) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    const buffer = Buffer.from(row.dataBase64, 'base64');
    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Vary', 'Cookie');
    res.setHeader('Accept-Ranges', 'bytes');

    const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
    if (rangeHeader && buffer.length > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), buffer.length - 1) : buffer.length - 1;
        if (
          Number.isInteger(start) &&
          Number.isInteger(end) &&
          start >= 0 &&
          start <= end &&
          end < buffer.length
        ) {
          const chunk = buffer.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${buffer.length}`);
          res.setHeader('Content-Length', chunk.length);
          return res.send(chunk);
        }
        res.status(416);
        res.setHeader('Content-Range', `bytes */${buffer.length}`);
        return res.end();
      }
    }

    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (error) {
    console.error('Error serving Desmos guide media:', error);
    return res.status(500).json({ error: 'Failed to load Desmos guide media.' });
  }
});

/** Published question counts per subject and difficulty (used to hide empty filter options). */
router.get('/difficulty-counts', catalogReadLimiter, async (_req, res) => {
  try {
    const rows = await db
      .select({ slug: subjects.slug, difficulty: questions.difficulty, n: count() })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .where(and(eq(questions.isPublished, true), eq(questions.approvalStatus, 'approved')))
      .groupBy(subjects.slug, questions.difficulty);
    const out: Record<string, Record<string, number>> = { mixed: {} };
    for (const r of rows) {
      out[r.slug] = out[r.slug] || {};
      out[r.slug][r.difficulty] = Number(r.n);
      out.mixed[r.difficulty] = (out.mixed[r.difficulty] || 0) + Number(r.n);
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ counts: out });
  } catch (error) {
    console.error('Error in GET /api/question-bank/difficulty-counts:', error);
    res.status(500).json({ error: 'Failed to load difficulty counts.' });
  }
});

router.get('/overview', optionalAuth, catalogReadLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser?.id ?? null;
    // Independent lookups: run them together instead of one after another.
    const [analytics, allSubjects, allTopics, attemptRowsOrNull, examCountRows] = await Promise.all([
      getUserFullAnalytics(userId),
      db.select().from(subjects),
      db.select().from(topics).orderBy(topics.sortOrder),
      userId
        ? db
            .select({
              isCorrect: questionAttempts.isCorrect,
              createdAt: questionAttempts.createdAt,
              difficulty: questions.difficulty,
            })
            .from(questionAttempts)
            .innerJoin(questions, eq(questionAttempts.questionId, questions.id))
            .where(eq(questionAttempts.userId, userId))
        : Promise.resolve(null),
      db.select({ value: count() }).from(exams).where(eq(exams.isPublished, true)),
    ]);
    const rwSubj = allSubjects.find((s) => s.slug === 'reading-writing');
    const mathSubj = allSubjects.find((s) => s.slug === 'math');

    let activityTrend: Array<{
      date: string;
      label: string;
      wrongBoss: number;
      wrongHard: number;
      wrongMedium: number;
      wrongEasy: number;
      correctBoss: number;
      correctHard: number;
      correctMedium: number;
      correctEasy: number;
    }> = [];

    let rwTopicAccuracy: Array<{
      topicId: number;
      topicName: string;
      attempts: number;
      accuracyPct: number | null;
    }> = [];
    let mathTopicAccuracy: Array<{
      topicId: number;
      topicName: string;
      attempts: number;
      accuracyPct: number | null;
    }> = [];

    if (userId && attemptRowsOrNull) {
      const attemptRows = attemptRowsOrNull;

      const buckets = new Map<
        string,
        {
          wrongBoss: number;
          wrongHard: number;
          wrongMedium: number;
          wrongEasy: number;
          correctBoss: number;
          correctHard: number;
          correctMedium: number;
          correctEasy: number;
        }
      >();

      for (const row of attemptRows) {
        const dateKey = row.createdAt.toISOString().slice(0, 10);
        const b = buckets.get(dateKey) || {
          wrongBoss: 0,
          wrongHard: 0,
          wrongMedium: 0,
          wrongEasy: 0,
          correctBoss: 0,
          correctHard: 0,
          correctMedium: 0,
          correctEasy: 0,
        };
        if (row.isCorrect) {
          if (row.difficulty === 'boss') b.correctBoss += 1;
          else if (row.difficulty === 'hard') b.correctHard += 1;
          else if (row.difficulty === 'medium') b.correctMedium += 1;
          else b.correctEasy += 1;
        } else {
          if (row.difficulty === 'boss') b.wrongBoss += 1;
          else if (row.difficulty === 'hard') b.wrongHard += 1;
          else if (row.difficulty === 'medium') b.wrongMedium += 1;
          else b.wrongEasy += 1;
        }
        buckets.set(dateKey, b);
      }

      activityTrend = Array.from(buckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-14)
        .map(([date, val]) => ({
          date,
          label: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          }),
          ...val,
        }));

      const topicMap = new Map(analytics.topicBreakdown.map((t) => [t.topicId, t]));
      rwTopicAccuracy = allTopics
        .filter((t) => t.subjectId === rwSubj?.id)
        .map((t) => {
          const stats = topicMap.get(t.id);
          return {
            topicId: t.id,
            topicName: t.name,
            attempts: stats?.attempts ?? 0,
            accuracyPct: stats?.accuracyPct ?? null,
          };
        });
      mathTopicAccuracy = allTopics
        .filter((t) => t.subjectId === mathSubj?.id)
        .map((t) => {
          const stats = topicMap.get(t.id);
          return {
            topicId: t.id,
            topicName: t.name,
            attempts: stats?.attempts ?? 0,
            accuracyPct: stats?.accuracyPct ?? null,
          };
        });
    } else {
      rwTopicAccuracy = allTopics
        .filter((t) => t.subjectId === rwSubj?.id)
        .map((t) => ({ topicId: t.id, topicName: t.name, attempts: 0, accuracyPct: null }));
      mathTopicAccuracy = allTopics
        .filter((t) => t.subjectId === mathSubj?.id)
        .map((t) => ({ topicId: t.id, topicName: t.name, attempts: 0, accuracyPct: null }));
    }

    const publishedExamCount = examCountRows[0]?.value ?? 0;

    res.json({
      publishedExamCount: Number(publishedExamCount),
      subjects: analytics.subjectSummaries,
      questionAnalytics: {
        questionsAttempted: analytics.totalAttempted,
        correctCount: analytics.correctCount,
        incorrectCount: analytics.incorrectCount,
        currentAccuracy: analytics.overallAccuracy,
        savedQuestions: analytics.savedQuestions,
        studyStreak: analytics.studyStreak,
      },
      activityTrend,
      rwTopicAccuracy,
      mathTopicAccuracy,
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/overview:', error);
    res.status(500).json({ error: 'Failed to load Question Bank overview.' });
  }
});

const subjectQuerySchema = z.object({
  difficulty: z.enum(['all', 'mixed', 'easy', 'medium', 'hard', 'boss']).default('all'),
  completion: z.enum(['all', 'completed', 'uncompleted', 'incorrect', 'bookmarked']).default('all'),
  order: z
    .enum([
      'random',
      'sequential',
      'recent',
      'least_practiced',
      'most_practiced',
      'lowest_accuracy',
      'highest_accuracy',
    ])
    .default('random'),
  questionType: z
    .enum(['all', 'multiple_choice', 'student_produced_response', 'free_response'])
    .default('all')
    // "free_response" is the old name for grid-in questions.
    .transform((v) => (v === 'free_response' ? 'student_produced_response' : v)),
});

router.get('/subject/:slug', optionalAuth, catalogReadLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const slug = req.params.slug;
    if (slug !== 'reading-writing' && slug !== 'math') {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    const queryParsed = subjectQuerySchema.safeParse({
      difficulty: req.query.difficulty || 'all',
      completion: req.query.completion || 'all',
      order: req.query.order || 'random',
      questionType: req.query.questionType || 'all',
    });
    if (!queryParsed.success) {
      return res.status(400).json({ error: 'Invalid subject filter parameters.' });
    }

    let domainIdFilter: number | null = null;
    if (req.query.domainId !== undefined && String(req.query.domainId).trim() !== '') {
      domainIdFilter = parsePositiveIntId(req.query.domainId);
      if (!domainIdFilter) {
        return res.status(400).json({ error: 'Invalid domainId filter.' });
      }
    }

    let topicIdFilter: number | null = null;
    if (req.query.topicId !== undefined && String(req.query.topicId).trim() !== '') {
      topicIdFilter = parsePositiveIntId(req.query.topicId);
      if (!topicIdFilter) {
        return res.status(400).json({ error: 'Invalid topicId filter.' });
      }
    }

    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.slug, slug))
      .limit(1);

    if (!subject) {
      return res.status(404).json({ error: 'Subject not found.' });
    }

    const {
      difficulty: difficultyFilter,
      completion: completionFilter,
      order: orderFilter,
      questionType: questionTypeFilter,
    } = queryParsed.data;

    const subjectDomains = await db
      .select()
      .from(domains)
      .where(eq(domains.subjectId, subject.id))
      .orderBy(domains.sortOrder);

    const subjectTopics = await db
      .select()
      .from(topics)
      .where(eq(topics.subjectId, subject.id))
      .orderBy(topics.sortOrder);

    const rawSubjectQuestions = await db
      .select({
        id: questions.id,
        subjectId: questions.subjectId,
        domainId: questions.domainId,
        topicId: questions.topicId,
        difficulty: questions.difficulty,
        questionType: questions.questionType,
        isPublished: questions.isPublished,
        approvalStatus: questions.approvalStatus,
        isPremium: questions.isPremium,
      })
      .from(questions)
      .where(
        and(
          eq(questions.subjectId, subject.id),
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, 'approved')
        )
      );

    const userId = req.dbUser?.id ?? null;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = req.dbUser
      ? await hasPremiumEntitlement(req.dbUser.id, req.dbUser, req.twoFactorVerified, req.adminGateVerified)
      : false;
    const subjectQuestions = rawSubjectQuestions.filter((q) =>
      canAccessQuestion(q, { isAdmin, hasPremium })
    );

    let userAttempts: Array<{
      questionId: number;
      isCorrect: boolean;
      createdAt: Date;
    }> = [];
    let userBookmarkSet = new Set<number>();

    if (userId) {
      userAttempts = await db
        .select({
          questionId: questionAttempts.questionId,
          isCorrect: questionAttempts.isCorrect,
          createdAt: questionAttempts.createdAt,
        })
        .from(questionAttempts)
        .where(eq(questionAttempts.userId, userId))
        .orderBy(desc(questionAttempts.createdAt));

      const bmRows = await db
        .select({ questionId: bookmarks.questionId })
        .from(bookmarks)
        .where(eq(bookmarks.userId, userId));
      userBookmarkSet = new Set(bmRows.map((b) => b.questionId));
    }

    const attemptsByQuestion = new Map<number, { total: number; correct: number; lastCorrect: boolean | null }>();
    for (const a of userAttempts) {
      const curr = attemptsByQuestion.get(a.questionId) || {
        total: 0,
        correct: 0,
        lastCorrect: a.isCorrect,
      };
      curr.total += 1;
      if (a.isCorrect) curr.correct += 1;
      attemptsByQuestion.set(a.questionId, curr);
    }

    const matchesFilters = (q: (typeof subjectQuestions)[number]) => {
      if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
      if (domainIdFilter && q.domainId !== domainIdFilter) return false;
      if (topicIdFilter && q.topicId !== topicIdFilter) return false;
      if (questionTypeFilter !== 'all' && q.questionType !== questionTypeFilter) return false;

      const att = attemptsByQuestion.get(q.id);
      if (completionFilter === 'completed' && !att) return false;
      if (completionFilter === 'uncompleted' && att) return false;
      if (completionFilter === 'incorrect' && (!att || att.lastCorrect !== false)) return false;
      if (completionFilter === 'bookmarked' && !userBookmarkSet.has(q.id)) return false;
      return true;
    };

    const scopedSubjectQuestions = subjectQuestions.filter((q) => {
      if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
      if (questionTypeFilter !== 'all' && q.questionType !== questionTypeFilter) return false;
      return true;
    });

    const filteredQuestions = subjectQuestions.filter(matchesFilters);
    const filteredCountByTopic = new Map<number, number>();
    for (const q of filteredQuestions) {
      filteredCountByTopic.set(q.topicId, (filteredCountByTopic.get(q.topicId) || 0) + 1);
    }

    const topicRows = subjectTopics.map((t) => {
      const allTopicQs = subjectQuestions.filter((q) => q.topicId === t.id);
      const tQs = scopedSubjectQuestions.filter((q) => q.topicId === t.id);
      const tIds = new Set(tQs.map((q) => q.id));
      const tAttempts = userAttempts.filter((a) => tIds.has(a.questionId));
      const uniqueSolved = new Set(tAttempts.map((a) => a.questionId)).size;
      const correctAttempts = tAttempts.filter((a) => a.isCorrect).length;
      const accuracyPct =
        tAttempts.length > 0 ? Math.round((correctAttempts / tAttempts.length) * 100) : null;

      return {
        id: t.id,
        slug: t.slug,
        name: t.name,
        description: t.description,
        domainId: t.domainId,
        sortOrder: t.sortOrder,
        totalQuestions: tQs.length,
        filteredAvailableCount: filteredCountByTopic.get(t.id) || 0,
        uniqueSolved,
        completionPct: tQs.length > 0 ? Math.round((uniqueSolved / tQs.length) * 100) : 0,
        attempts: tAttempts.length,
        accuracyPct,
        difficultyDistribution: {
          easy: allTopicQs.filter((q) => q.difficulty === 'easy').length,
          medium: allTopicQs.filter((q) => q.difficulty === 'medium').length,
          hard: allTopicQs.filter((q) => q.difficulty === 'hard').length,
          boss: allTopicQs.filter((q) => q.difficulty === 'boss').length,
        },
      };
    });

    const domainsPayload = subjectDomains.map((d) => {
      const domTopics = topicRows.filter((t) => t.domainId === d.id);
      return {
        ...d,
        topics: domTopics,
      };
    });

    const scopedIds = new Set(scopedSubjectQuestions.map((q) => q.id));
    const totalSubjectQuestions = scopedSubjectQuestions.length;
    const totalUniqueSolved = new Set(
      userAttempts
        .filter((a) => scopedIds.has(a.questionId))
        .map((a) => a.questionId)
    ).size;

    // Per-option question counts so the UI can hide filter options with no questions
    // (e.g. "Boss" when no question has that difficulty).
    const filterOptionCounts = {
      difficulty: {
        easy: subjectQuestions.filter((q) => q.difficulty === 'easy').length,
        medium: subjectQuestions.filter((q) => q.difficulty === 'medium').length,
        hard: subjectQuestions.filter((q) => q.difficulty === 'hard').length,
        boss: subjectQuestions.filter((q) => q.difficulty === 'boss').length,
      },
      questionType: {
        multiple_choice: subjectQuestions.filter((q) => q.questionType !== 'student_produced_response').length,
        student_produced_response: subjectQuestions.filter(
          (q) => q.questionType === 'student_produced_response'
        ).length,
      },
    };

    res.json({
      subject,
      filterOptionCounts,
      totalQuestions: totalSubjectQuestions,
      filteredAvailableCount: filteredQuestions.length,
      uniqueSolved: totalUniqueSolved,
      completionPct:
        totalSubjectQuestions > 0
          ? Math.round((totalUniqueSolved / totalSubjectQuestions) * 100)
          : 0,
      appliedFilters: {
        difficulty: difficultyFilter,
        completion: completionFilter,
        order: orderFilter,
        domainId: domainIdFilter,
        topicId: topicIdFilter,
        questionType: questionTypeFilter,
      },
      domains: domainsPayload,
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/subject/:slug:', error);
    res.status(500).json({ error: 'Failed to load subject question bank.' });
  }
});

const startPracticeSchema = z.object({
  subjectSlug: z.enum(['reading-writing', 'math']).optional(),
  mode: z.enum(['dynamic', 'all_topics', 'custom', 'mistakes', 'saved']),
  topicIds: z.array(z.number().int().positive()).max(100).optional(),
  difficulty: z.enum(['all', 'mixed', 'easy', 'medium', 'hard', 'boss']).optional(),
  completion: z.enum(['all', 'completed', 'uncompleted', 'incorrect', 'bookmarked']).optional(),
  order: z
    .enum([
      'random',
      'sequential',
      'recent',
      'least_practiced',
      'most_practiced',
      'lowest_accuracy',
      'highest_accuracy',
    ])
    .optional(),
  quantity: z.number().int().min(1).max(MAX_PRACTICE_BATCH).optional(),
  questionIds: z.array(z.number().int().positive()).max(MAX_PRACTICE_BATCH).optional(),
  questionType: z
    .enum(['all', 'multiple_choice', 'student_produced_response', 'free_response'])
    .optional(),
});

router.post('/practice/start', requireAuth, sessionStartLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser!.id;
    const parsed = startPracticeSchema.safeParse(req.body);
    if (!parsed.success) {
      const fieldErrors = parsed.error.issues.map((issue) => {
        const field = String(issue.path[0] ?? 'request');
        let message: string;
        if (field === 'quantity' || field === 'questionIds') {
          message =
            issue.code === 'too_big'
              ? `Practice sessions are capped at ${MAX_PRACTICE_BATCH} questions per batch.`
              : `${field} must be ${field === 'quantity' ? 'a whole number from 1' : 'a list of up to'} ${MAX_PRACTICE_BATCH}${field === 'quantity' ? '' : ' question IDs'}.`;
        } else if (field === 'mode') {
          message = 'mode must be one of: dynamic, all_topics, custom, mistakes, saved.';
        } else if (issue.code === 'invalid_value' && 'values' in issue) {
          message = `${field} must be one of: ${(issue.values as unknown[]).join(', ')}.`;
        } else {
          message = `${field}: ${issue.message}`;
        }
        return { field, message };
      });
      return res.status(400).json({
        error: fieldErrors[0]?.message ?? 'Invalid practice configuration.',
        code: 'INVALID_PRACTICE_CONFIG',
        fieldErrors,
      });
    }

    const input = parsed.data;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const usage = await getUserDailyUsage(userId);

    if (!hasPremium && usage.dailyQuestionAttempts >= usage.dailyQuestionLimit) {
      return res.status(402).json({
        error: `Free plan daily limit reached (${usage.dailyQuestionLimit} Question Bank submissions per day). Upgrade to Premium for unlimited access.`,
        code: 'FREE_LIMIT_REACHED',
      });
    }

    let subjectId: number | null = null;
    if (input.subjectSlug) {
      const [subj] = await db
        .select()
        .from(subjects)
        .where(eq(subjects.slug, input.subjectSlug))
        .limit(1);
      if (!subj) return res.status(404).json({ error: 'Subject not found.' });
      subjectId = subj.id;
    }

    const rawQuestions = await db
      .select(QUESTION_LIST_COLUMNS)
      .from(questions)
      .where(
        subjectId
          ? isAdmin
            ? eq(questions.subjectId, subjectId)
            : and(
                eq(questions.subjectId, subjectId),
                eq(questions.isPublished, true),
                eq(questions.approvalStatus, 'approved')
              )
          : isAdmin
          ? undefined
          : and(eq(questions.isPublished, true), eq(questions.approvalStatus, 'approved'))
      );

    // Questions of a full-length test the student has in progress are never practiced meanwhile.
    const examLocked = isAdmin ? new Set<number>() : await getExamLockedQuestionIds(userId);
    if (input.questionIds?.some((id) => examLocked.has(id))) {
      return sendExamQuestionLocked(res);
    }
    const allPublished = rawQuestions.filter(
      (q) => canAccessQuestion(q, { isAdmin, hasPremium }) && !examLocked.has(q.id)
    );

    const userAttempts = await db
      .select()
      .from(questionAttempts)
      .where(eq(questionAttempts.userId, userId))
      .orderBy(desc(questionAttempts.createdAt));

    const userBookmarks = await db
      .select()
      .from(bookmarks)
      .where(eq(bookmarks.userId, userId));

    const userSessions = await db
      .select({ id: practiceSessions.id, configJson: practiceSessions.configJson })
      .from(practiceSessions)
      .where(eq(practiceSessions.userId, userId));

    const recoveredBySession = new Map<number, Set<number>>();
    for (const s of userSessions) {
      const cfg = (s.configJson || {}) as { recoveredIds?: unknown };
      if (Array.isArray(cfg.recoveredIds)) {
        recoveredBySession.set(
          s.id,
          new Set(cfg.recoveredIds.map((v) => Number(v)).filter(Number.isFinite))
        );
      }
    }

    const bookmarkSet = new Set(userBookmarks.map((b) => b.questionId));
    const attemptStats = new Map<
      number,
      { total: number; correct: number; lastCorrect: boolean; lastSessionId: number | null }
    >();
    const topicAccuracy = new Map<number, { total: number; correct: number }>();

    const qTopicLookup = new Map(allPublished.map((q) => [q.id, q.topicId]));

    for (const a of userAttempts) {
      const existing = attemptStats.get(a.questionId);
      if (!existing) {
        attemptStats.set(a.questionId, {
          total: 1,
          correct: a.isCorrect ? 1 : 0,
          lastCorrect: a.isCorrect,
          lastSessionId: a.sessionId ?? null,
        });
      } else {
        existing.total += 1;
        if (a.isCorrect) existing.correct += 1;
      }

      const tId = qTopicLookup.get(a.questionId);
      if (tId) {
        const ts = topicAccuracy.get(tId) || { total: 0, correct: 0 };
        ts.total += 1;
        if (a.isCorrect) ts.correct += 1;
        topicAccuracy.set(tId, ts);
      }
    }

    let candidates = [...allPublished];

    // If explicit questionIds (e.g., retry mistakes)
    if (input.questionIds && input.questionIds.length > 0) {
      const idSet = new Set(input.questionIds);
      candidates = candidates.filter((q) => idSet.has(q.id));
    }

    if (input.topicIds && input.topicIds.length > 0) {
      const tSet = new Set(input.topicIds);
      candidates = candidates.filter((q) => tSet.has(q.topicId));
    }

    if (input.difficulty && input.difficulty !== 'all' && input.difficulty !== 'mixed') {
      candidates = candidates.filter((q) => q.difficulty === input.difficulty);
    }

    if (input.questionType && input.questionType !== 'all') {
      const wantSpr =
        input.questionType === 'student_produced_response' || input.questionType === 'free_response';
      candidates = candidates.filter(
        (q) => (q.questionType === 'student_produced_response') === wantSpr
      );
    }

    if (input.mode === 'saved' || input.completion === 'bookmarked') {
      candidates = candidates.filter((q) => bookmarkSet.has(q.id));
    } else if (input.mode === 'mistakes' || input.completion === 'incorrect') {
      candidates = candidates.filter((q) => {
        const st = attemptStats.get(q.id);
        return st && !st.lastCorrect;
      });
    } else if (input.completion === 'completed') {
      candidates = candidates.filter((q) => attemptStats.has(q.id));
    } else if (input.completion === 'uncompleted') {
      candidates = candidates.filter((q) => !attemptStats.has(q.id));
    }

    if (candidates.length === 0) {
      if (input.questionIds && input.questionIds.length > 0 && !hasPremium) {
        const idSet = new Set(input.questionIds);
        const lockedMatch = rawQuestions.some((q) => idSet.has(q.id) && q.isPublished && q.isPremium);
        if (lockedMatch) {
          return res.status(402).json({
            error: 'Selected questions require a SatlyPrep Premium subscription.',
            code: 'PREMIUM_REQUIRED',
          });
        }
      }
      return res.status(400).json({
        error: 'No questions match your current filters and selection.',
      });
    }

    // Ordering & adaptive selection
    if (input.mode === 'dynamic') {
      // Adaptive scoring: prioritize weak topics, incorrect retries, unattempted items, and matching difficulty
      const overallTotal = Array.from(attemptStats.values()).reduce((s, x) => s + x.total, 0);
      const overallCorr = Array.from(attemptStats.values()).reduce((s, x) => s + x.correct, 0);
      const userAcc = overallTotal > 0 ? overallCorr / overallTotal : 0.6;

      candidates.sort((a, b) => {
        const scoreQuestion = (q: (typeof candidates)[number]) => {
          let score = 0;
          const st = attemptStats.get(q.id);
          const tSt = topicAccuracy.get(q.topicId);
          const tAcc = tSt && tSt.total > 0 ? tSt.correct / tSt.total : 0.5;

          // Prioritize weak topics
          score += (1 - tAcc) * 40;
          // Prioritize incorrect retries
          if (st && !st.lastCorrect) score += 35;
          // Prioritize new/unseen questions over already-solved ones
          if (!st) score += 25;
          else if (st.lastCorrect) score -= 20 * st.total;

          // Difficulty adaptation
          if (userAcc >= 0.85 && q.difficulty === 'boss') score += 14;
          else if (userAcc >= 0.72 && q.difficulty === 'hard') score += 12;
          else if (userAcc < 0.55 && q.difficulty === 'easy') score += 12;
          else if (q.difficulty === 'medium') score += 8;

          return score + Math.random() * 5;
        };
        return scoreQuestion(b) - scoreQuestion(a);
      });
    } else {
      const order = input.order || 'random';
      if (order === 'random') {
        candidates.sort(() => Math.random() - 0.5);
      } else if (order === 'sequential') {
        candidates.sort((a, b) => a.id - b.id);
      } else if (order === 'recent') {
        candidates.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      } else if (order === 'least_practiced') {
        candidates.sort(
          (a, b) =>
            (attemptStats.get(a.id)?.total || 0) - (attemptStats.get(b.id)?.total || 0)
        );
      } else if (order === 'most_practiced') {
        candidates.sort(
          (a, b) =>
            (attemptStats.get(b.id)?.total || 0) - (attemptStats.get(a.id)?.total || 0)
        );
      } else if (order === 'lowest_accuracy') {
        candidates.sort((a, b) => {
          const sa = attemptStats.get(a.id);
          const sb = attemptStats.get(b.id);
          const accA = sa ? sa.correct / sa.total : 0.5;
          const accB = sb ? sb.correct / sb.total : 0.5;
          return accA - accB;
        });
      } else if (order === 'highest_accuracy') {
        candidates.sort((a, b) => {
          const sa = attemptStats.get(a.id);
          const sb = attemptStats.get(b.id);
          const accA = sa ? sa.correct / sa.total : 0.5;
          const accB = sb ? sb.correct / sb.total : 0.5;
          return accB - accA;
        });
      }
    }

    // At most one question per template group (same question, different numbers) per session,
    // unless the student explicitly picked the questions or the pool is too small.
    if (!(input.questionIds && input.questionIds.length > 0)) {
      candidates = pickDistinctTemplates(candidates, candidates.length);
    }

    const requestedQty = Math.min(
      MAX_PRACTICE_BATCH,
      input.quantity ??
        (input.mode === 'all_topics'
          ? DEFAULT_ALL_TOPICS_BATCH
          : input.mode === 'dynamic'
          ? 10
          : 15)
    );
    let selected: typeof candidates;
    if (hasPremium) {
      selected = candidates.slice(0, Math.min(requestedQty, candidates.length, MAX_PRACTICE_BATCH));
    } else {
      // Free plan: count every question *served* today (not just answered) toward the daily
      // limit. Questions already served today can be served again at no extra cost.
      const servedToday = await getQuestionIdsServedToday(userId);
      const newAllowance = Math.max(0, usage.dailyQuestionLimit - servedToday.size);
      selected = [];
      let newCount = 0;
      for (const q of candidates) {
        if (selected.length >= Math.min(requestedQty, MAX_PRACTICE_BATCH)) break;
        if (servedToday.has(q.id)) {
          selected.push(q);
        } else if (newCount < newAllowance) {
          selected.push(q);
          newCount += 1;
        }
      }
      if (selected.length === 0) {
        return res.status(402).json({
          error: `Free plan daily limit reached: you've opened ${usage.dailyQuestionLimit} Question Bank questions today. Finish the ones you've started, or upgrade to Premium for unlimited access.`,
          code: 'FREE_LIMIT_REACHED',
        });
      }
    }

    const selectedIds = selected.map((q) => q.id);

    const [session] = await db
      .insert(practiceSessions)
      .values({
        userId,
        subjectId,
        mode: input.mode,
        configJson: input,
        questionIdsJson: selectedIds,
        totalQuestions: selected.length,
        correctCount: 0,
        status: 'in_progress',
      })
      .returning();

    const choicesRows = await db
      .select()
      .from(answerChoices)
      .where(inArray(answerChoices.questionId, selectedIds));

    const allSubjects = await db.select().from(subjects);
    const allDomains = await db.select().from(domains);
    const allTopics = await db.select().from(topics);
    const subjMap = new Map(allSubjects.map((s) => [s.id, s.name]));
    const domMap = new Map(allDomains.map((d) => [d.id, d.name]));
    const topMap = new Map(allTopics.map((t) => [t.id, t.name]));

    const formattedQuestions = selected.map((q) => {
      const st = attemptStats.get(q.id);
      let previousStatus: 'correct' | 'solved_hint' | 'missed' | null = null;
      if (st) {
        if (st.lastCorrect) {
          previousStatus = st.correct === st.total ? 'correct' : 'solved_hint';
        } else if (st.lastSessionId && recoveredBySession.get(st.lastSessionId)?.has(q.id)) {
          previousStatus = 'solved_hint';
        } else {
          previousStatus = 'missed';
        }
      }

      return {
        id: q.id,
        code: q.code,
        subjectId: q.subjectId,
        subjectName: subjMap.get(q.subjectId) || '',
        domainName: domMap.get(q.domainId) || '',
        topicName: topMap.get(q.topicId) || '',
        difficulty: q.difficulty,
        passageText: q.passageText,
        promptText: q.promptText,
        diagramUrl: q.diagramUrl,
        hasDesmosGuide: Boolean(q.hasDesmosGuide),
        questionType: q.questionType,
        isBookmarked: bookmarkSet.has(q.id),
        previousStatus,
        choices: choicesRows
          .filter((c) => c.questionId === q.id)
          .sort((a, b) => a.label.localeCompare(b.label))
          .map((c) => ({
            label: c.label,
            choiceText: c.choiceText,
          })),
      };
    });

    trackQuestionExtractionVolume(req, {
      endpoint: 'POST /api/question-bank/practice/start',
      questionCount: formattedQuestions.length,
    });

    res.json({
      session,
      questions: formattedQuestions,
    });
  } catch (error) {
    console.error('Error in POST /api/practice/start:', error);
    res.status(500).json({ error: 'Failed to start practice session.' });
  }
});

router.post('/practice/:sessionId/submit', requireAuth, answerActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid practice session ID.' });
    }
    const bodySchema = z
      .object({
        questionId: z.number().int().positive(),
        selectedChoice: z.string().trim().min(1).max(8).refine(isPlausibleSubmittedResponse, 'Enter A–D or a valid numeric answer.'),
        timeSpentMs: z
          .number()
          .int('timeSpentMs must be a whole number of milliseconds.')
          .min(0, 'timeSpentMs out of allowed range (0–3600000 ms).')
          .max(3600000, 'timeSpentMs out of allowed range (0–3600000 ms).')
          .default(0),
      })
      .strict();

    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg =
        firstIssue?.path?.[0] === 'timeSpentMs'
          ? firstIssue.message
          : firstIssue?.message || 'Invalid answer submission.';
      return res.status(400).json({ error: msg });
    }

    // These lookups don't depend on each other, so run them together (one round trip of
    // latency instead of five in a row).
    const questionId = parsed.data.questionId;
    const [sessionRows, questionRows, hasPremium, existingRows, choices] = await Promise.all([
      db
        .select()
        .from(practiceSessions)
        .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
        .limit(1),
      db.select().from(questions).where(eq(questions.id, questionId)).limit(1),
      hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified),
      db
        .select()
        .from(questionAttempts)
        .where(
          and(
            eq(questionAttempts.sessionId, sessionId),
            eq(questionAttempts.questionId, questionId),
            eq(questionAttempts.userId, userId)
          )
        )
        .limit(1),
      db.select().from(answerChoices).where(eq(answerChoices.questionId, questionId)),
    ]);
    const session = sessionRows[0];
    const question = questionRows[0];
    const existingInSession = existingRows[0];

    if (!session) {
      return res.status(404).json({ error: 'Practice session not found.' });
    }
    if (session.status === 'completed') {
      return res.status(400).json({ error: 'This practice session has already been completed.' });
    }

    if (!isSessionQuestionIdValid(session.questionIdsJson, questionId)) {
      return res.status(403).json({
        error: 'This question does not belong to your active practice session.',
        code: 'QUESTION_NOT_IN_SESSION',
      });
    }

    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(question.isPremium && !hasPremium ? 402 : 403).json({
        error: question.isPremium && !hasPremium
          ? 'This question requires a SatlyPrep Premium subscription.'
          : 'This question is not available.',
        ...(question.isPremium && !hasPremium ? { code: 'PREMIUM_REQUIRED' } : {}),
      });
    }

    // A session opened before the exam started must not grade (and so reveal) exam questions.
    if (!isAdmin && (await getExamLockedQuestionIds(userId)).has(question.id)) {
      return sendExamQuestionLocked(res);
    }

    const isCorrect = isQuestionResponseCorrect(question, parsed.data.selectedChoice);

    // Duplicate attempt credit inside the same session is prevented via existingInSession.
    if (!existingInSession) {
      // Daily-limit check and credited-time sum are independent: run together.
      const [usage, creditedRows] = await Promise.all([
        hasPremium ? Promise.resolve(null) : getUserDailyUsage(userId),
        db
          .select({ value: sql<number>`coalesce(sum(${questionAttempts.timeSpentMs}), 0)::int` })
          .from(questionAttempts)
          .where(and(eq(questionAttempts.sessionId, sessionId), eq(questionAttempts.userId, userId))),
      ]);
      if (usage && usage.dailyQuestionAttempts >= usage.dailyQuestionLimit) {
        return res.status(402).json({
          error: `Free plan daily limit reached (${usage.dailyQuestionLimit} submissions/day).`,
          code: 'FREE_LIMIT_REACHED',
        });
      }

      // Server-side timing: the session's questions were served at session.startedAt; time
      // already credited to other answers in this session can't be counted again.
      const timeSpentMs = resolveServerTimedMs({
        clientMs: parsed.data.timeSpentMs,
        windowStart: session.startedAt,
        alreadyAccountedMs: Number(creditedRows[0]?.value ?? 0),
      });

      await Promise.all([
        db.insert(questionAttempts).values({
          userId,
          questionId: question.id,
          sessionId,
          sourceMode: 'question_bank',
          selectedChoice: parsed.data.selectedChoice,
          isCorrect,
          timeSpentMs,
        }),
        isCorrect
          ? db
              .update(practiceSessions)
              .set({ correctCount: sql`${practiceSessions.correctCount} + 1` })
              .where(eq(practiceSessions.id, sessionId))
          : Promise.resolve(),
      ]);

      // Referral qualification doesn't affect this response: don't make the student wait for it.
      void evaluateReferralQualificationForUser(userId).catch((err) => {
        console.error('Error evaluating referral qualification after QB attempt:', err);
      });
    } else if (!existingInSession.isCorrect && isCorrect) {
      const cfg = (session.configJson || {}) as Record<string, unknown>;
      const prevRecovered = Array.isArray(cfg.recoveredIds)
        ? cfg.recoveredIds.map((v) => Number(v)).filter(Number.isFinite)
        : [];
      if (!prevRecovered.includes(question.id)) {
        await db
          .update(practiceSessions)
          .set({
            configJson: {
              ...cfg,
              recoveredIds: [...prevRecovered, question.id],
            },
          })
          .where(eq(practiceSessions.id, sessionId));
      }
    }

    if (!isCorrect) {
      const picked = choices.find((c) => c.label === parsed.data.selectedChoice);
      const rawHint = picked?.wrongExplanation?.trim() || '';
      const hint =
        rawHint.length > 0
          ? rawHint
          : isSprQuestionType(question.questionType)
          ? buildSprHint({
              customHint: question.hint,
              promptText: question.promptText,
              explanation: question.explanation,
              correctChoice: question.correctChoice,
              wrongResponse: parsed.data.selectedChoice,
            })
          : `Choice ${parsed.data.selectedChoice} does not match what the question asks. Re-check the key constraint and try another option.`;

      return res.json({
        questionId: question.id,
        selectedChoice: parsed.data.selectedChoice,
        isCorrect: false,
        hint,
      });
    }

    res.json({
      questionId: question.id,
      selectedChoice: parsed.data.selectedChoice,
      isCorrect: true,
      correctChoice: question.correctChoice,
      ...formatExplanationPayload(question.explanation, isAdmin || hasPremium),
      hint: null,
      choices: choices
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((c) => ({
          label: c.label,
          choiceText: c.choiceText,
          wrongExplanation: c.wrongExplanation,
        })),
    });
  } catch (error) {
    console.error('Error in POST /api/practice/:sessionId/submit:', error);
    res.status(500).json({ error: 'Failed to submit answer.' });
  }
});

router.post('/practice/:sessionId/reveal', requireAuth, answerActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid practice session ID.' });
    }
    const parsed = z.object({ questionId: z.number().int().positive() }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reveal request.' });
    }

    const [session] = await db
      .select()
      .from(practiceSessions)
      .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'Practice session not found.' });
    }

    if (!isSessionQuestionIdValid(session.questionIdsJson, parsed.data.questionId)) {
      return res.status(403).json({
        error: 'This question does not belong to your active practice session.',
        code: 'QUESTION_NOT_IN_SESSION',
      });
    }

    const [question] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, parsed.data.questionId))
      .limit(1);

    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(question.isPremium && !hasPremium ? 402 : 403).json({
        error: question.isPremium && !hasPremium
          ? 'This question requires a SatlyPrep Premium subscription.'
          : 'This question is not available.',
        ...(question.isPremium && !hasPremium ? { code: 'PREMIUM_REQUIRED' } : {}),
      });
    }

    if (!isAdmin && (await getExamLockedQuestionIds(userId)).has(question.id)) {
      return sendExamQuestionLocked(res);
    }

    // Track explicit reveal so Saved Questions unlocks the answer key only when permitted
    const cfg = (session.configJson || {}) as Record<string, unknown>;
    const prevRevealed = Array.isArray(cfg.revealedIds)
      ? cfg.revealedIds.map((v) => Number(v)).filter(Number.isFinite)
      : [];
    if (!prevRevealed.includes(question.id)) {
      await db
        .update(practiceSessions)
        .set({
          configJson: {
            ...cfg,
            revealedIds: [...prevRevealed, question.id],
          },
        })
        .where(eq(practiceSessions.id, sessionId));
    }

    const choices = await db
      .select()
      .from(answerChoices)
      .where(eq(answerChoices.questionId, question.id));

    res.json({
      questionId: question.id,
      correctChoice: question.correctChoice,
      ...formatExplanationPayload(question.explanation, isAdmin || hasPremium),
      choices: choices
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((c) => ({
          label: c.label,
          choiceText: c.choiceText,
          wrongExplanation: c.wrongExplanation,
        })),
    });
  } catch (error) {
    console.error('Error in POST /api/practice/:sessionId/reveal:', error);
    res.status(500).json({ error: 'Failed to reveal answer.' });
  }
});

router.get('/questions/:questionId/explanation', requireAuth, answerActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const questionId = parsePositiveIntId(req.params.questionId);
    if (!questionId) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!isAdmin && !hasPremium) {
      return res.status(402).json({
        error: 'Upgrade to SatlyPrep Pro to unlock all step-by-step explanation steps.',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const [question] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);

    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(403).json({ error: 'This question is not available.' });
    }

    if (!isAdmin && (await getExamLockedQuestionIds(userId)).has(questionId)) {
      return sendExamQuestionLocked(res);
    }

    if (!isAdmin) {
      const permittedSet = await getPermittedAnswerQuestionIds(userId, [questionId]);
      let canInspect = permittedSet.has(questionId);

      if (!canInspect) {
        const [rushMatch] = await db
          .select({ id: rushSessionAnswers.id })
          .from(rushSessionAnswers)
          .innerJoin(rushSessions, eq(rushSessionAnswers.rushSessionId, rushSessions.id))
          .where(
            and(
              eq(rushSessions.userId, userId),
              eq(rushSessionAnswers.questionId, questionId)
            )
          )
          .limit(1);
        if (rushMatch) canInspect = true;
      }

      if (!canInspect) {
        const [examMatch] = await db
          .select({ id: examAnswers.id })
          .from(examAnswers)
          .innerJoin(examAttempts, eq(examAnswers.attemptId, examAttempts.id))
          .where(
            and(
              eq(examAttempts.userId, userId),
              eq(examAttempts.status, 'completed'),
              eq(examAnswers.questionId, questionId)
            )
          )
          .limit(1);
        if (examMatch) canInspect = true;
      }

      if (!canInspect) {
        return res.status(403).json({
          error: 'Attempt or reveal this question first to view its explanation.',
          code: 'ANSWER_LOCKED',
        });
      }
    }

    res.json({
      questionId: question.id,
      ...formatExplanationPayload(question.explanation, true),
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/questions/:questionId/explanation:', error);
    res.status(500).json({ error: 'Failed to load full explanation.' });
  }
});

// Lazy-fetched Desmos solution guide (only selected & returned on click, never in list queries)
router.get('/questions/:questionId/desmos-guide', requireAuth, answerActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const questionId = parsePositiveIntId(req.params.questionId);
    if (!questionId) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    if (!isAdmin && (await getExamLockedQuestionIds(userId)).has(questionId)) {
      return sendExamQuestionLocked(res);
    }

    const [question] = await db
      .select(QUESTION_DESMOS_GUIDE_COLUMNS)
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);

    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const hasPremium = await hasPremiumEntitlement(
      userId,
      req.dbUser,
      req.twoFactorVerified,
      req.adminGateVerified
    );
    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(question.isPremium && !hasPremium ? 402 : 403).json({
        error:
          question.isPremium && !hasPremium
            ? 'This question requires a SatlyPrep Premium subscription.'
            : 'This question is not available.',
        ...(question.isPremium && !hasPremium ? { code: 'PREMIUM_REQUIRED' } : {}),
      });
    }

    const resolvedUrl = question.desmosImageUrl || question.desmosGuideMediaUrl || null;
    res.json({
      questionId: question.id,
      code: question.code,
      desmosImageUrl: resolvedUrl,
      desmosGuideMediaUrl: resolvedUrl,
      desmosGuideMediaType: question.desmosGuideMediaType || null,
      desmosGuideText: question.desmosGuideText || null,
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/questions/:questionId/desmos-guide:', error);
    res.status(500).json({ error: 'Failed to load Desmos solution guide.' });
  }
});

router.post('/practice/:sessionId/complete', requireAuth, answerActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid practice session ID.' });
    }

    const [session] = await db
      .select()
      .from(practiceSessions)
      .where(and(eq(practiceSessions.id, sessionId), eq(practiceSessions.userId, userId)))
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'Practice session not found.' });
    }

    const [updated] = await db
      .update(practiceSessions)
      .set({
        status: 'completed',
        completedAt: new Date(),
      })
      .where(eq(practiceSessions.id, sessionId))
      .returning();

    const attempts = await db
      .select()
      .from(questionAttempts)
      .where(eq(questionAttempts.sessionId, sessionId));

    res.json({
      session: updated,
      attemptedCount: attempts.length,
      correctCount: attempts.filter((a) => a.isCorrect).length,
      accuracyPct:
        attempts.length > 0
          ? Math.round((attempts.filter((a) => a.isCorrect).length / attempts.length) * 100)
          : 0,
    });
  } catch (error) {
    console.error('Error in POST /api/practice/:sessionId/complete:', error);
    res.status(500).json({ error: 'Failed to complete session.' });
  }
});

// Bookmarks (Paginated)
router.get('/bookmarks', requireAuth, reviewReadLimiter, async (req: AuthRequest, res) => {
  try {
    const pageParsed = paginationQuerySchema.safeParse(req.query);
    if (!pageParsed.success) {
      return res.status(400).json({
        error: `Invalid pagination parameters. Page must be >= 1 and limit between 1 and ${MAX_REVIEW_PAGE_LIMIT}.`,
      });
    }
    const { page, limit } = pageParsed.data;

    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);

    const rows = await db
      .select({
        bookmarkId: bookmarks.id,
        createdAt: bookmarks.createdAt,
        question: QUESTION_LIST_COLUMNS,
        subjectName: subjects.name,
        subjectSlug: subjects.slug,
        domainName: domains.name,
        topicName: topics.name,
      })
      .from(bookmarks)
      .innerJoin(questions, eq(bookmarks.questionId, questions.id))
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .innerJoin(domains, eq(questions.domainId, domains.id))
      .innerJoin(topics, eq(questions.topicId, topics.id))
      .where(eq(bookmarks.userId, userId))
      .orderBy(desc(bookmarks.createdAt));

    const accessibleRows = rows.filter((r) =>
      canAccessQuestion(r.question, { isAdmin, hasPremium })
    );
    const total = accessibleRows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const pagedRows = accessibleRows.slice(offset, offset + limit);

    const qIds = pagedRows.map((r) => r.question.id);
    const [choicesRows, permittedAnswerIds] = await Promise.all([
      qIds.length > 0
        ? db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
        : Promise.resolve([]),
      isAdmin ? Promise.resolve(new Set(qIds)) : getPermittedAnswerQuestionIds(userId, qIds),
    ]);

    trackQuestionExtractionVolume(req, {
      endpoint: 'GET /api/question-bank/bookmarks',
      questionCount: pagedRows.length,
    });

    res.json({
      bookmarks: pagedRows.map((r) => {
        const canViewAnswer = isAdmin || permittedAnswerIds.has(r.question.id);
        return {
          id: r.bookmarkId,
          createdAt: r.createdAt,
          questionId: r.question.id,
          code: r.question.code,
          subjectName: r.subjectName,
          subjectSlug: r.subjectSlug,
          domainName: r.domainName,
          topicName: r.topicName,
          topicId: r.question.topicId,
          difficulty: r.question.difficulty,
          passageText: r.question.passageText,
          promptText: r.question.promptText,
          questionType: r.question.questionType,
          hasDesmosGuide: Boolean(r.question.hasDesmosGuide),
          answerLocked: !canViewAnswer,
          correctChoice: canViewAnswer ? r.question.correctChoice : null,
          ...(canViewAnswer
            ? formatExplanationPayload(r.question.explanation, isAdmin || hasPremium)
            : {
                explanation: null,
                explanationSteps: [],
                totalExplanationSteps: 0,
                explanationStepsLocked: false,
              }),
          choices: choicesRows
            .filter((c) => c.questionId === r.question.id)
            .sort((a, b) => a.label.localeCompare(b.label))
            .map((c) => ({
              label: c.label,
              choiceText: c.choiceText,
              ...(canViewAnswer ? { wrongExplanation: c.wrongExplanation } : {}),
            })),
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/bookmarks:', error);
    res.status(500).json({ error: 'Failed to load saved questions.' });
  }
});

router.post('/bookmarks/:questionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const questionId = parsePositiveIntId(req.params.questionId);
    if (!questionId) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const [existing] = await db
      .select()
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.questionId, questionId)))
      .limit(1);

    if (existing) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing.id));
      return res.json({ bookmarked: false });
    }

    const [question] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);

    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(question.isPremium && !hasPremium ? 402 : 403).json({
        error: question.isPremium && !hasPremium
          ? 'This question requires a SatlyPrep Premium subscription.'
          : 'This question is not available.',
        ...(question.isPremium && !hasPremium ? { code: 'PREMIUM_REQUIRED' } : {}),
      });
    }

    const usage = await getUserDailyUsage(userId);
    if (!hasPremium && usage.bookmarkCount >= usage.bookmarkLimit) {
      return res.status(402).json({
        error: `Free plan allows up to ${usage.bookmarkLimit} saved questions. Upgrade to Premium for unlimited bookmarks.`,
        code: 'FREE_LIMIT_REACHED',
      });
    }

    await db.insert(bookmarks).values({ userId, questionId });
    res.json({ bookmarked: true });
  } catch (error) {
    console.error('Error toggling bookmark:', error);
    res.status(500).json({ error: 'Failed to update bookmark.' });
  }
});

// Mistake Review (Paginated)
router.get('/mistakes', requireAuth, reviewReadLimiter, async (req: AuthRequest, res) => {
  try {
    const pageParsed = paginationQuerySchema.safeParse(req.query);
    if (!pageParsed.success) {
      return res.status(400).json({
        error: `Invalid pagination parameters. Page must be >= 1 and limit between 1 and ${MAX_REVIEW_PAGE_LIMIT}.`,
      });
    }
    const { page, limit } = pageParsed.data;

    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);

    const attempts = await db
      .select()
      .from(questionAttempts)
      .where(eq(questionAttempts.userId, userId))
      .orderBy(desc(questionAttempts.createdAt));

    const statsByQ = new Map<
      number,
      { wrongCount: number; totalCount: number; latestIsCorrect: boolean; lastAttemptAt: Date }
    >();
    for (const a of attempts) {
      const curr = statsByQ.get(a.questionId);
      if (!curr) {
        statsByQ.set(a.questionId, {
          wrongCount: a.isCorrect ? 0 : 1,
          totalCount: 1,
          latestIsCorrect: a.isCorrect,
          lastAttemptAt: a.createdAt,
        });
      } else {
        curr.totalCount += 1;
        if (!a.isCorrect) curr.wrongCount += 1;
      }
    }

    const mistakeQIds = Array.from(statsByQ.entries())
      .filter(([, st]) => st.wrongCount > 0)
      .map(([qId]) => qId);

    if (mistakeQIds.length === 0) {
      return res.json({
        mistakes: [],
        pagination: { page, limit, total: 0, totalPages: 1, hasMore: false },
      });
    }

    const qRows = await db
      .select({
        question: QUESTION_LIST_COLUMNS,
        subjectName: subjects.name,
        subjectSlug: subjects.slug,
        domainName: domains.name,
        topicName: topics.name,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .innerJoin(domains, eq(questions.domainId, domains.id))
      .innerJoin(topics, eq(questions.topicId, topics.id))
      .where(inArray(questions.id, mistakeQIds));

    const accessibleRows = qRows
      .filter((r) => canAccessQuestion(r.question, { isAdmin, hasPremium }))
      .sort(
        (a, b) =>
          statsByQ.get(b.question.id)!.lastAttemptAt.getTime() -
          statsByQ.get(a.question.id)!.lastAttemptAt.getTime()
      );

    const total = accessibleRows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const pagedRows = accessibleRows.slice(offset, offset + limit);
    const pagedIds = pagedRows.map((r) => r.question.id);

    const choicesRows =
      pagedIds.length > 0
        ? await db
            .select()
            .from(answerChoices)
            .where(inArray(answerChoices.questionId, pagedIds))
        : [];

    trackQuestionExtractionVolume(req, {
      endpoint: 'GET /api/question-bank/mistakes',
      questionCount: pagedRows.length,
    });
    const examLocked = isAdmin ? new Set<number>() : await getExamLockedQuestionIds(userId);

    res.json({
      mistakes: pagedRows.map((r) => {
        const st = statsByQ.get(r.question.id)!;
        return {
          questionId: r.question.id,
          code: r.question.code,
          subjectName: r.subjectName,
          subjectSlug: r.subjectSlug,
          domainName: r.domainName,
          topicName: r.topicName,
          difficulty: r.question.difficulty,
          passageText: r.question.passageText,
          promptText: r.question.promptText,
          questionType: r.question.questionType,
          hasDesmosGuide: Boolean(r.question.hasDesmosGuide),
          // Answer keys of questions in a full-length test in progress stay hidden until it ends.
          answerLocked: examLocked.has(r.question.id),
          correctChoice: examLocked.has(r.question.id) ? null : r.question.correctChoice,
          ...(examLocked.has(r.question.id)
            ? { explanation: null, explanationSteps: [], totalExplanationSteps: 0, explanationStepsLocked: false }
            : formatExplanationPayload(r.question.explanation, isAdmin || hasPremium)),
          wrongCount: st.wrongCount,
          totalAttempts: st.totalCount,
          resolvedOnRetry: st.latestIsCorrect,
          lastAttemptAt: st.lastAttemptAt,
          choices: choicesRows
            .filter((c) => c.questionId === r.question.id)
            .sort((a, b) => a.label.localeCompare(b.label))
            .map((c) => (examLocked.has(r.question.id) ? { ...c, wrongExplanation: null } : c)),
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/mistakes:', error);
    res.status(500).json({ error: 'Failed to load mistake review.' });
  }
});

// Report question
router.post('/report/:questionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const questionId = parsePositiveIntId(req.params.questionId);
    if (!questionId) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }
    const schema = z.object({
      reason: z.string().min(2).max(120),
      details: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid report reason.' });
    }

    const [question] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);
    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(403).json({ error: 'This question is not accessible.' });
    }

    await db.insert(reportedQuestions).values({
      userId,
      questionId,
      reason: parsed.data.reason,
      details: parsed.data.details || null,
    });
    res.json({ reported: true });
  } catch (error) {
    console.error('Error reporting question:', error);
    res.status(500).json({ error: 'Failed to submit report.' });
  }
});

const highlightRangeSchema = z.object({
  id: z.string().min(1).max(80),
  target: z.enum(['passage', 'prompt']),
  start: z.number().int().min(0),
  end: z.number().int().min(1),
  color: z.enum(['yellow', 'blue', 'pink']).default('yellow'),
  text: z.string().max(5000).default(''),
});

const upsertAnnotationSchema = z.object({
  highlights: z.array(highlightRangeSchema).max(150),
  noteText: z.string().max(8000),
});

// Question Highlights & Notes (Annotations — capped & paginated)
router.get('/annotations', requireAuth, reviewReadLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rawParam = typeof req.query.questionIds === 'string' ? req.query.questionIds.trim() : '';

    let rows: Array<typeof questionAnnotations.$inferSelect> = [];
    let paginationMeta:
      | { page: number; limit: number; total: number; totalPages: number; hasMore: boolean }
      | undefined;

    if (rawParam.length > 0) {
      const tokens = rawParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (tokens.length > MAX_REVIEW_PAGE_LIMIT) {
        return res.status(400).json({
          error: `At most ${MAX_REVIEW_PAGE_LIMIT} question IDs may be requested at once.`,
        });
      }
      const parsedIds = tokens.map((t) => parsePositiveIntId(t));
      if (parsedIds.some((id) => id === null)) {
        return res.status(400).json({ error: 'Invalid questionIds list.' });
      }
      const uniqueIds = Array.from(new Set(parsedIds as number[]));
      rows =
        uniqueIds.length > 0
          ? await db
              .select()
              .from(questionAnnotations)
              .where(
                and(
                  eq(questionAnnotations.userId, userId),
                  inArray(questionAnnotations.questionId, uniqueIds)
                )
              )
          : [];
    } else {
      const pageParsed = paginationQuerySchema.safeParse(req.query);
      if (!pageParsed.success) {
        return res.status(400).json({
          error: `Invalid pagination parameters. Page must be >= 1 and limit between 1 and ${MAX_REVIEW_PAGE_LIMIT}.`,
        });
      }
      const { page, limit } = pageParsed.data;
      const [{ value: totalRaw }] = await db
        .select({ value: count() })
        .from(questionAnnotations)
        .where(eq(questionAnnotations.userId, userId));
      const total = Number(totalRaw);
      const totalPages = Math.max(1, Math.ceil(total / limit));
      rows = await db
        .select()
        .from(questionAnnotations)
        .where(eq(questionAnnotations.userId, userId))
        .orderBy(desc(questionAnnotations.updatedAt))
        .limit(limit)
        .offset((page - 1) * limit);

      paginationMeta = {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      };
    }

    const annotations: Record<
      number,
      {
        highlights: Array<{
          id: string;
          target: 'passage' | 'prompt';
          start: number;
          end: number;
          color: 'yellow' | 'blue' | 'pink';
          text: string;
        }>;
        noteText: string;
        updatedAt: string;
      }
    > = {};

    for (const row of rows) {
      annotations[row.questionId] = {
        highlights: Array.isArray(row.highlightsJson)
          ? (row.highlightsJson as typeof annotations[number]['highlights'])
          : [],
        noteText: row.noteText || '',
        updatedAt: row.updatedAt.toISOString(),
      };
    }

    res.json(paginationMeta ? { annotations, pagination: paginationMeta } : { annotations });
  } catch (error) {
    console.error('Error loading question annotations:', error);
    res.status(500).json({ error: 'Failed to load question annotations.' });
  }
});

router.put('/annotations/:questionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const questionId = parsePositiveIntId(req.params.questionId);
    if (!questionId) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const parsed = upsertAnnotationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid highlight or note payload.' });
    }

    const [question] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);
    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!canAccessQuestion(question, { isAdmin, hasPremium })) {
      return res.status(403).json({ error: 'This question is not accessible.' });
    }

    const sanitizedHighlights = parsed.data.highlights
      .filter((h) => h.end > h.start)
      .sort((a, b) => a.start - b.start);

    const [saved] = await db
      .insert(questionAnnotations)
      .values({
        userId,
        questionId,
        highlightsJson: sanitizedHighlights,
        noteText: parsed.data.noteText,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [questionAnnotations.userId, questionAnnotations.questionId],
        set: {
          highlightsJson: sanitizedHighlights,
          noteText: parsed.data.noteText,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({
      questionId: saved.questionId,
      highlights: sanitizedHighlights,
      noteText: saved.noteText,
      updatedAt: saved.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error('Error saving question annotation:', error);
    res.status(500).json({ error: 'Failed to save highlight or note.' });
  }
});

router.delete('/annotations/:questionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const questionId = Number(req.params.questionId);
    if (!Number.isInteger(questionId) || questionId <= 0) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    await db
      .delete(questionAnnotations)
      .where(
        and(
          eq(questionAnnotations.userId, userId),
          eq(questionAnnotations.questionId, questionId)
        )
      );

    res.json({ deleted: true });
  } catch (error) {
    console.error('Error deleting question annotation:', error);
    res.status(500).json({ error: 'Failed to clear annotations.' });
  }
});

// Daily Questions (1 Reading & Writing + 1 Math from QB)
async function getOrCreateDailyPair() {
  await ensureSeeded();
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);

  const [rwSubject] = await db
    .select()
    .from(subjects)
    .where(eq(subjects.slug, 'reading-writing'))
    .limit(1);
  const [mathSubject] = await db
    .select()
    .from(subjects)
    .where(eq(subjects.slug, 'math'))
    .limit(1);

  if (!rwSubject || !mathSubject) {
    throw new Error('Core SAT subjects missing.');
  }

  let [existing] = await db
    .select()
    .from(dailyQuestions)
    .where(eq(dailyQuestions.dateKey, todayKey))
    .limit(1);

  if (existing) {
    const existingQs = await db
      .select()
      .from(questions)
      .where(
        and(
          inArray(questions.id, [existing.rwQuestionId, existing.mathQuestionId]),
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, 'approved'),
          eq(questions.isPremium, false)
        )
      );
    const hasRw = existingQs.some((q) => q.id === existing.rwQuestionId);
    const hasMath = existingQs.some((q) => q.id === existing.mathQuestionId);
    if (hasRw && hasMath) {
      return { todayKey, pair: existing, rwSubject, mathSubject };
    }
  }

  // Pick a random published non-premium RW and Math question (avoiding last 7 days when possible)
  const recentRows = await db
    .select()
    .from(dailyQuestions)
    .orderBy(desc(dailyQuestions.dateKey))
    .limit(7);
  const recentIds = new Set<number>();
  for (const r of recentRows) {
    if (r.dateKey !== todayKey) {
      recentIds.add(r.rwQuestionId);
      recentIds.add(r.mathQuestionId);
    }
  }

  const rwAll = await db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.subjectId, rwSubject.id),
        eq(questions.isPublished, true),
        eq(questions.approvalStatus, 'approved'),
        eq(questions.isPremium, false)
      )
    );
  const mathAll = await db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.subjectId, mathSubject.id),
        eq(questions.isPublished, true),
        eq(questions.approvalStatus, 'approved'),
        eq(questions.isPremium, false)
      )
    );

  // Avoid repeating a recent daily pick, and avoid any question from the same template group
  // (same question with different numbers) as a pick in the last 7 days.
  const recentTemplateKeys = new Set(
    [...rwAll, ...mathAll]
      .filter((q) => recentIds.has(q.id))
      .map((q) => questionTemplateKey(q.promptText, q.passageText))
  );
  const isFresh = (q: (typeof rwAll)[number]) =>
    !recentIds.has(q.id) && !recentTemplateKeys.has(questionTemplateKey(q.promptText, q.passageText));
  const rwFresh = rwAll.filter(isFresh);
  const mathFresh = mathAll.filter(isFresh);
  const rwPool = rwFresh.length > 0 ? rwFresh : rwAll.filter((q) => !recentIds.has(q.id));
  const mathPool = mathFresh.length > 0 ? mathFresh : mathAll.filter((q) => !recentIds.has(q.id));
  const rwPickPool = rwPool.length > 0 ? rwPool : rwAll;
  const mathPickPool = mathPool.length > 0 ? mathPool : mathAll;

  const rwPick = rwPickPool[Math.floor(Math.random() * rwPickPool.length)];
  const mathPick = mathPickPool[Math.floor(Math.random() * mathPickPool.length)];

  if (!rwPick || !mathPick) {
    return null;
  }

  if (existing) {
    const [repaired] = await db
      .update(dailyQuestions)
      .set({ rwQuestionId: rwPick.id, mathQuestionId: mathPick.id })
      .where(eq(dailyQuestions.id, existing.id))
      .returning();
    return { todayKey, pair: repaired, rwSubject, mathSubject };
  }

  await db
    .insert(dailyQuestions)
    .values({
      dateKey: todayKey,
      rwQuestionId: rwPick.id,
      mathQuestionId: mathPick.id,
    })
    .onConflictDoNothing({ target: dailyQuestions.dateKey });

  const [created] = await db
    .select()
    .from(dailyQuestions)
    .where(eq(dailyQuestions.dateKey, todayKey))
    .limit(1);

  return { todayKey, pair: created, rwSubject, mathSubject };
}

async function getQuestionCommunityStats(questionIds: number[]) {
  if (questionIds.length === 0) {
    return new Map<
      number,
      {
        avgTimeSec: number | null;
        avgAccuracyPct: number | null;
      }
    >();
  }

  const rows = await db
    .select({
      questionId: questionAttempts.questionId,
      attemptCount: count(),
      correctCount: sql<number>`coalesce(sum(case when ${questionAttempts.isCorrect} then 1 else 0 end), 0)`,
      avgTimeMs: plausibleTimeAvg(questionAttempts.timeSpentMs),
    })
    .from(questionAttempts)
    .where(inArray(questionAttempts.questionId, questionIds))
    .groupBy(questionAttempts.questionId);

  const map = new Map<
    number,
    {
      avgTimeSec: number | null;
      avgAccuracyPct: number | null;
    }
  >();

  for (const r of rows) {
    const attempts = Number(r.attemptCount);
    const correct = Number(r.correctCount);
    map.set(r.questionId, {
      avgTimeSec: r.avgTimeMs !== null ? Math.max(1, Math.round(Number(r.avgTimeMs) / 1000)) : null,
      avgAccuracyPct: attempts > 0 ? Math.round((correct / attempts) * 100) : null,
    });
  }

  return map;
}

router.get('/daily', optionalAuth, catalogReadLimiter, async (req: AuthRequest, res) => {
  try {
    const todayKey = new Date().toISOString().slice(0, 10);
    const dailyData = await getOrCreateDailyPair();
    const userId = req.dbUser?.id ?? null;

    if (!dailyData) {
      const studyStreak = userId ? await computeStudyStreak(userId) : 0;
      return res.json({
        dateKey: todayKey,
        shouldShowPopup: false,
        studyStreak,
        rw: null,
        math: null,
      });
    }

    const { pair, rwSubject, mathSubject } = dailyData;
    const targetIds = [pair.rwQuestionId, pair.mathQuestionId];

    const [qRows, allDomains, allTopics, statsMap] = await Promise.all([
      db
        .select({
          id: questions.id,
          code: questions.code,
          domainId: questions.domainId,
          topicId: questions.topicId,
          difficulty: questions.difficulty,
          passageText: questions.passageText,
          promptText: questions.promptText,
        })
        .from(questions)
        .where(inArray(questions.id, targetIds)),
      db.select().from(domains),
      db.select().from(topics),
      getQuestionCommunityStats(targetIds),
    ]);

    const domMap = new Map(allDomains.map((d) => [d.id, d.name]));
    const topMap = new Map(allTopics.map((t) => [t.id, t.name]));

    const startOfToday = new Date(`${todayKey}T00:00:00.000Z`);

    let userAttempts: Array<{ questionId: number; isCorrect: boolean; createdAt: Date }> = [];
    let studyStreak = 0;

    if (userId) {
      [userAttempts, studyStreak] = await Promise.all([
        db
          .select({
            questionId: questionAttempts.questionId,
            isCorrect: questionAttempts.isCorrect,
            createdAt: questionAttempts.createdAt,
          })
          .from(questionAttempts)
          .where(
            and(
              eq(questionAttempts.userId, userId),
              inArray(questionAttempts.questionId, targetIds)
            )
          ),
        computeStudyStreak(userId),
      ]);
    }

    const formatDailyCard = (
      qId: number,
      subjectSlug: 'reading-writing' | 'math',
      subjectName: string
    ) => {
      const q = qRows.find((item) => item.id === qId);
      if (!q) return null;
      const st = statsMap.get(qId) || {
        avgTimeSec: null,
        avgAccuracyPct: null,
      };
      const myAttempts = userAttempts.filter((a) => a.questionId === qId);
      const myToday = myAttempts.filter((a) => a.createdAt >= startOfToday);
      const previewSource = q.passageText?.trim() || q.promptText.trim();
      const promptPreview =
        previewSource.length > 120 ? `${previewSource.slice(0, 117)}...` : previewSource;

      return {
        id: q.id,
        code: q.code,
        subjectSlug,
        subjectName,
        domainName: domMap.get(q.domainId) || '',
        topicName: topMap.get(q.topicId) || '',
        difficulty: q.difficulty,
        promptPreview,
        stats: st,
        userStatus: {
          attemptedToday: myToday.length > 0,
          solvedToday: myToday.some((a) => a.isCorrect),
          attemptedEver: myAttempts.length > 0,
          solvedEver: myAttempts.some((a) => a.isCorrect),
        },
      };
    };

    const rw = formatDailyCard(pair.rwQuestionId, 'reading-writing', rwSubject.name);
    const math = formatDailyCard(pair.mathQuestionId, 'math', mathSubject.name);

    const shouldShowPopup = Boolean(
      req.dbUser &&
        req.dbUser.lastDailyPromptDate !== todayKey &&
        (!rw?.userStatus.solvedToday || !math?.userStatus.solvedToday)
    );

    res.json({
      dateKey: todayKey,
      shouldShowPopup,
      studyStreak,
      rw,
      math,
    });
  } catch (error) {
    console.error('Error in GET /api/question-bank/daily:', error);
    res.status(500).json({ error: 'Failed to load daily questions.' });
  }
});

router.post('/daily/dismiss', requireAuth, async (req: AuthRequest, res) => {
  try {
    const todayKey = new Date().toISOString().slice(0, 10);
    await db
      .update(users)
      .set({ lastDailyPromptDate: todayKey, updatedAt: new Date() })
      .where(eq(users.id, req.dbUser!.id));
    res.json({ dismissed: true, dateKey: todayKey });
  } catch (error) {
    console.error('Error dismissing daily prompt:', error);
    res.status(500).json({ error: 'Failed to dismiss daily prompt.' });
  }
});

router.post('/daily/start', requireAuth, sessionStartLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const schema = z.object({
      target: z.enum(['both', 'reading-writing', 'math']).default('both'),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid daily practice target.' });
    }

    const dailyData = await getOrCreateDailyPair();
    if (!dailyData) {
      return res.status(404).json({
        error: 'Daily questions are unavailable until published Reading & Writing and Math questions are added.',
      });
    }
    const { todayKey, pair, rwSubject, mathSubject } = dailyData;
    const targetIds =
      parsed.data.target === 'reading-writing'
        ? [pair.rwQuestionId]
        : parsed.data.target === 'math'
        ? [pair.mathQuestionId]
        : [pair.rwQuestionId, pair.mathQuestionId];

    // Mark today's popout as seen once user launches daily questions
    await db
      .update(users)
      .set({ lastDailyPromptDate: todayKey, updatedAt: new Date() })
      .where(eq(users.id, userId));

    const qRows = await db
      .select(QUESTION_LIST_COLUMNS)
      .from(questions)
      .where(inArray(questions.id, targetIds));
    const selected = targetIds
      .map((id) => qRows.find((q) => q.id === id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    if (selected.length === 0) {
      return res.status(404).json({ error: 'Daily questions are currently unavailable.' });
    }

    const [session] = await db
      .insert(practiceSessions)
      .values({
        userId,
        subjectId:
          parsed.data.target === 'reading-writing'
            ? rwSubject.id
            : parsed.data.target === 'math'
            ? mathSubject.id
            : null,
        mode: 'daily',
        configJson: { dateKey: todayKey, target: parsed.data.target },
        questionIdsJson: selected.map((q) => q.id),
        totalQuestions: selected.length,
        correctCount: 0,
        status: 'in_progress',
      })
      .returning();

    const [choicesRows, allSubjects, allDomains, allTopics, bmRows, statsMap, userAttempts] =
      await Promise.all([
        db.select().from(answerChoices).where(inArray(answerChoices.questionId, targetIds)),
        db.select().from(subjects),
        db.select().from(domains),
        db.select().from(topics),
        db
          .select({ questionId: bookmarks.questionId })
          .from(bookmarks)
          .where(and(eq(bookmarks.userId, userId), inArray(bookmarks.questionId, targetIds))),
        getQuestionCommunityStats(targetIds),
        db
          .select({
            questionId: questionAttempts.questionId,
            isCorrect: questionAttempts.isCorrect,
          })
          .from(questionAttempts)
          .where(and(eq(questionAttempts.userId, userId), inArray(questionAttempts.questionId, targetIds)))
          .orderBy(desc(questionAttempts.createdAt)),
      ]);

    const subjMap = new Map(allSubjects.map((s) => [s.id, s.name]));
    const domMap = new Map(allDomains.map((d) => [d.id, d.name]));
    const topMap = new Map(allTopics.map((t) => [t.id, t.name]));
    const bookmarkSet = new Set(bmRows.map((b) => b.questionId));

    const formattedQuestions = selected.map((q) => {
      const qAtts = userAttempts.filter((a) => a.questionId === q.id);
      let previousStatus: 'correct' | 'solved_hint' | 'missed' | null = null;
      if (qAtts.length > 0) {
        const last = qAtts[0];
        if (last.isCorrect) {
          previousStatus = qAtts.every((a) => a.isCorrect) ? 'correct' : 'solved_hint';
        } else {
          previousStatus = 'missed';
        }
      }

      return {
        id: q.id,
        code: q.code,
        subjectId: q.subjectId,
        subjectName: subjMap.get(q.subjectId) || '',
        domainName: domMap.get(q.domainId) || '',
        topicName: topMap.get(q.topicId) || '',
        difficulty: q.difficulty,
        passageText: q.passageText,
        promptText: q.promptText,
        diagramUrl: q.diagramUrl,
        hasDesmosGuide: Boolean(q.hasDesmosGuide),
        questionType: q.questionType,
        isBookmarked: bookmarkSet.has(q.id),
        previousStatus,
        communityStats: statsMap.get(q.id) || {
          avgTimeSec: null,
          avgAccuracyPct: null,
        },
        choices: choicesRows
          .filter((c) => c.questionId === q.id)
          .sort((a, b) => a.label.localeCompare(b.label))
          .map((c) => ({
            label: c.label,
            choiceText: c.choiceText,
          })),
      };
    });

    res.json({
      session,
      questions: formattedQuestions,
    });
  } catch (error) {
    console.error('Error in POST /api/question-bank/daily/start:', error);
    res.status(500).json({ error: 'Failed to launch daily questions.' });
  }
});

export default router;
