import { Router } from 'express';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  answerChoices,
  domains,
  questionAttempts,
  questions,
  rushSessionAnswers,
  rushSessions,
  rushSettings,
  subjects,
  topics,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { formatExplanationPayload } from '../../lib/explanationSteps.ts';
import { AuthRequest, optionalAuth, requireAuth } from '../../middleware/auth.ts';
import { getUserDailyUsage } from '../helpers/analytics.ts';
import { evaluateReferralQualificationForUser } from '../helpers/referralRewards.ts';
import {
  canAccessQuestion,
  getExamLockedQuestionIds,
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
import {
  plausibleTimeAvg,
  plausibleTimeCount,
  resolveServerTimedMs,
} from '../helpers/answerTiming.ts';

import { QUESTION_LIST_COLUMNS } from '../helpers/questionColumns.ts';
import {
  isPlausibleSubmittedResponse,
  isQuestionResponseCorrect,
} from '../../lib/studentProducedResponse.ts';

const router = Router();

const rushOverviewLimiter = createAuditedRateLimiter({
  bucket: 'rush:overview',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 60,
});

const rushSessionStartLimiter = createAuditedRateLimiter({
  bucket: 'rush:start',
  windowMs: 5 * 60_000,
  maxAttempts: 15,
  message: 'Too many FLASH sessions started recently. Please wait a few minutes.',
});

const rushActionLimiter = createAuditedRateLimiter({
  bucket: 'rush:action',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 60,
});

type QuestionTimeTarget = {
  targetSec: number;
  source: 'student_avg' | 'expected';
};

type RushConfigStored = {
  customTotalTimeSec?: number | null;
  topicIds?: number[];
  feedbackMode?: 'instant' | 'end';
  questionTimeTargets?: Record<string, QuestionTimeTarget>;
};

function getExpectedQuestionSeconds(subjectSlug: string | undefined, difficulty: string): number {
  const diff = difficulty.toLowerCase();
  if (subjectSlug === 'reading-writing') {
    if (diff === 'easy') return 50;
    if (diff === 'medium') return 70;
    if (diff === 'hard') return 85;
    if (diff === 'boss') return 105;
    return 70;
  }
  // Math (and mixed fallback)
  if (diff === 'easy') return 60;
  if (diff === 'medium') return 90;
  if (diff === 'hard') return 115;
  if (diff === 'boss') return 140;
  return 90;
}

async function resolveQuestionTimeTargets(
  selectedQuestions: Array<{ id: number; subjectId: number; difficulty: string }>,
  subjIdToSlug: Map<number, string>
): Promise<Record<string, QuestionTimeTarget>> {
  const qIds = selectedQuestions.map((q) => q.id);
  const statsRows =
    qIds.length > 0
      ? await db
          .select({
            questionId: questionAttempts.questionId,
            avgTimeMs: plausibleTimeAvg(questionAttempts.timeSpentMs),
            sampleCount: plausibleTimeCount(questionAttempts.timeSpentMs),
          })
          .from(questionAttempts)
          .where(inArray(questionAttempts.questionId, qIds))
          .groupBy(questionAttempts.questionId)
      : [];

  const statsMap = new Map(statsRows.map((r) => [r.questionId, r]));
  const targets: Record<string, QuestionTimeTarget> = {};

  for (const q of selectedQuestions) {
    const stat = statsMap.get(q.id);
    if (stat && Number(stat.sampleCount) > 0 && stat.avgTimeMs !== null) {
      const targetSec = Math.max(10, Math.min(300, Math.round(Number(stat.avgTimeMs) / 1000)));
      targets[String(q.id)] = {
        targetSec,
        source: 'student_avg',
      };
    } else {
      const targetSec = getExpectedQuestionSeconds(subjIdToSlug.get(q.subjectId), q.difficulty);
      targets[String(q.id)] = {
        targetSec,
        source: 'expected',
      };
    }
  }

  return targets;
}

function getQuestionLimitMs(session: {
  secondsPerQuestion: number;
  totalTimeLimitSec: number;
  questionCount: number;
  configJson: unknown;
}): number {
  const cfg = (session.configJson || {}) as RushConfigStored;
  if (cfg.customTotalTimeSec && cfg.customTotalTimeSec > 0 && session.questionCount > 0) {
    return Math.round((session.totalTimeLimitSec / session.questionCount) * 1000);
  }
  return Math.max(10, session.secondsPerQuestion) * 1000;
}

function getQuestionLimitMeta(
  session: {
    secondsPerQuestion: number;
    totalTimeLimitSec: number;
    questionCount: number;
    configJson: unknown;
  },
  questionId?: number
): { limitMs: number; targetSec: number; source: 'student_avg' | 'expected' } {
  const cfg = (session.configJson || {}) as RushConfigStored;
  if (questionId !== undefined && cfg.questionTimeTargets?.[String(questionId)]) {
    const t = cfg.questionTimeTargets[String(questionId)];
    const targetSec = Math.max(10, Math.round(t.targetSec));
    return {
      limitMs: targetSec * 1000,
      targetSec,
      source: t.source,
    };
  }
  const fallbackMs = getQuestionLimitMs(session);
  return {
    limitMs: fallbackMs,
    targetSec: Math.round(fallbackMs / 1000),
    source: 'expected',
  };
}

function computeRushStars(timeSpentMs: number, limitMs: number, isCorrect: boolean): number {
  if (!isCorrect || timeSpentMs > limitMs) return 0;
  if (timeSpentMs <= limitMs / 3) return 3;
  if (timeSpentMs <= (limitMs * 2) / 3) return 2;
  return 1;
}

router.get('/overview', optionalAuth, rushOverviewLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [settings] = await db.select().from(rushSettings).limit(1);
    const userId = req.dbUser?.id ?? null;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = req.dbUser
      ? await hasPremiumEntitlement(req.dbUser.id, req.dbUser, req.twoFactorVerified, req.adminGateVerified)
      : false;

    const allSubjects = await db.select().from(subjects);
    const rawPubQs = await db
      .select({
        id: questions.id,
        subjectId: questions.subjectId,
        isPublished: questions.isPublished,
        approvalStatus: questions.approvalStatus,
        isPremium: questions.isPremium,
      })
      .from(questions)
      .where(and(eq(questions.isPublished, true), eq(questions.approvalStatus, 'approved')));

    const pubQs = rawPubQs.filter((q) => canAccessQuestion(q, { isAdmin, hasPremium }));

    const rwSubjId = allSubjects.find((s) => s.slug === 'reading-writing')?.id;
    const mathSubjId = allSubjects.find((s) => s.slug === 'math')?.id;
    const subjectCounts = {
      readingWriting: pubQs.filter((q) => q.subjectId === rwSubjId).length,
      math: pubQs.filter((q) => q.subjectId === mathSubjId).length,
    };

    if (!userId) {
      return res.json({
        settings: settings || {
          enabled: true,
          allowedTimePresetsJson: [15, 30, 45, 60],
          defaultQuestions: 10,
          freeDailyLimit: 3,
        },
        subjectCounts,
        inProgressSessions: [],
        recentSessions: [],
        bestAccuracyPct: null,
        avgSolvingTimeSec: null,
      });
    }

    const sessions = await db
      .select()
      .from(rushSessions)
      .where(
        and(
          eq(rushSessions.userId, userId),
          eq(rushSessions.status, 'completed'),
          gt(rushSessions.totalAttempted, 0),
          gt(rushSessions.questionCount, 0)
        )
      )
      .orderBy(desc(rushSessions.completedAt))
      .limit(20);

    const activeSessions = await db
      .select()
      .from(rushSessions)
      .where(and(eq(rushSessions.userId, userId), eq(rushSessions.status, 'in_progress')))
      .orderBy(desc(rushSessions.startedAt))
      .limit(6);

    const allRelevantIds = [...sessions.slice(0, 8), ...activeSessions].map((s) => s.id);
    const answerRows =
      allRelevantIds.length > 0
        ? await db
            .select()
            .from(rushSessionAnswers)
            .where(inArray(rushSessionAnswers.rushSessionId, allRelevantIds))
        : [];

    const answersBySession = new Map<number, typeof answerRows>();
    for (const a of answerRows) {
      const list = answersBySession.get(a.rushSessionId) || [];
      list.push(a);
      answersBySession.set(a.rushSessionId, list);
    }

    let bestAccuracyPct: number | null = null;
    let totalTimeMs = 0;
    let totalAttempted = 0;

    for (const s of sessions) {
      if (s.totalAttempted > 0) {
        const acc = Math.round((s.correctCount / s.totalAttempted) * 100);
        if (bestAccuracyPct === null || acc > bestAccuracyPct) {
          bestAccuracyPct = acc;
        }
        totalTimeMs += s.totalTimeMs;
        totalAttempted += s.totalAttempted;
      }
    }

    const enrichedRecent = sessions.slice(0, 8).map((s) => {
      const ans = answersBySession.get(s.id) || [];
      const starsEarned = ans.reduce(
        (acc, a) => acc + computeRushStars(a.timeSpentMs, getQuestionLimitMeta(s, a.questionId).limitMs, a.isCorrect),
        0
      );
      return {
        ...s,
        starsEarned,
        maxStars: s.questionCount * 3,
        avgStars:
          s.questionCount > 0 ? Number((starsEarned / s.questionCount).toFixed(1)) : 0,
      };
    });

    const enrichedInProgress = activeSessions.map((s) => {
      const ans = answersBySession.get(s.id) || [];
      const cfg = (s.configJson || {}) as { topicIds?: number[] };
      return {
        id: s.id,
        subjectSlug: s.subjectSlug,
        difficulty: s.difficulty,
        questionCount: s.questionCount,
        secondsPerQuestion: s.secondsPerQuestion,
        answeredCount: ans.filter((a) => a.selectedChoice !== null).length,
        topicCount: cfg.topicIds?.length ?? 0,
        startedAt: s.startedAt,
      };
    });

    res.json({
      settings: settings || {
        enabled: true,
        allowedTimePresetsJson: [15, 30, 45, 60],
        defaultQuestions: 10,
        freeDailyLimit: 3,
      },
      subjectCounts,
      inProgressSessions: enrichedInProgress,
      recentSessions: enrichedRecent,
      bestAccuracyPct,
      avgSolvingTimeSec:
        totalAttempted > 0 ? Number((totalTimeMs / totalAttempted / 1000).toFixed(1)) : null,
    });
  } catch (error) {
    console.error('Error in GET /api/rush/overview:', error);
    res.status(500).json({ error: 'Failed to load FLASH overview.' });
  }
});

const startRushSchema = z.object({
  subjectSlug: z.enum(['math', 'reading-writing', 'mixed']),
  domainId: z.number().int().positive().nullable().optional(),
  topicIds: z.array(z.number().int().positive()).max(100).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard', 'boss', 'mixed']).default('mixed'),
  questionCount: z.number().int().min(1).max(50).default(10),
  secondsPerQuestion: z.number().int().min(5).max(300).optional(),
  customTotalTimeSec: z.number().int().min(30).max(3600).nullable().optional(),
  feedbackMode: z.enum(['instant', 'end']).default('instant'),
  questionIds: z.array(z.number().int().positive()).max(50).optional(),
});

router.post('/start', requireAuth, rushSessionStartLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser!.id;
    const parsed = startRushSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid FLASH configuration.' });
    }

    const [settings] = await db.select().from(rushSettings).limit(1);
    if (settings && !settings.enabled) {
      return res.status(423).json({ error: 'FLASH mode is temporarily disabled by an administrator.' });
    }

    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const usage = await getUserDailyUsage(userId);
    if (!hasPremium && usage.dailyRushSessions >= usage.dailyRushLimit) {
      return res.status(402).json({
        error: `Free plan allows up to ${usage.dailyRushLimit} FLASH sessions per day. Upgrade to Premium for unlimited FLASH drills.`,
        code: 'FREE_LIMIT_REACHED',
      });
    }

    const input = parsed.data;
    const allSubjects = await db.select().from(subjects);
    const subjSlugToId = new Map(allSubjects.map((s) => [s.slug, s.id]));

    const rawCandidates = await db
      .select(QUESTION_LIST_COLUMNS)
      .from(questions)
      .where(
        isAdmin
          ? undefined
          : and(eq(questions.isPublished, true), eq(questions.approvalStatus, 'approved'))
      );

    // Questions of a full-length test the student has in progress are never drilled meanwhile.
    const examLocked = isAdmin ? new Set<number>() : await getExamLockedQuestionIds(userId);
    if (input.questionIds?.some((id) => examLocked.has(id))) {
      return sendExamQuestionLocked(res);
    }
    let candidates = rawCandidates.filter(
      (q) => canAccessQuestion(q, { isAdmin, hasPremium }) && !examLocked.has(q.id)
    );

    if (input.questionIds && input.questionIds.length > 0) {
      const idSet = new Set(input.questionIds);
      candidates = candidates.filter((q) => idSet.has(q.id));
    } else {
      if (input.subjectSlug !== 'mixed') {
        const sId = subjSlugToId.get(input.subjectSlug);
        candidates = candidates.filter((q) => q.subjectId === sId);
      }
      if (input.domainId) {
        candidates = candidates.filter((q) => q.domainId === input.domainId);
      }
      if (input.topicIds && input.topicIds.length > 0) {
        const tSet = new Set(input.topicIds);
        candidates = candidates.filter((q) => tSet.has(q.topicId));
      }
      if (input.difficulty !== 'mixed') {
        candidates = candidates.filter((q) => q.difficulty === input.difficulty);
      }
    }

    if (candidates.length === 0) {
      if (input.questionIds && input.questionIds.length > 0 && !hasPremium) {
        const idSet = new Set(input.questionIds);
        const lockedMatch = rawCandidates.some((q) => idSet.has(q.id) && q.isPublished && q.isPremium);
        if (lockedMatch) {
          return res.status(402).json({
            error: 'Selected FLASH questions require a SatlyPrep Premium subscription.',
            code: 'PREMIUM_REQUIRED',
          });
        }
      }
      return res.status(400).json({ error: 'No questions match your FLASH configuration.' });
    }

    candidates.sort(() => Math.random() - 0.5);
    const selected = candidates.slice(0, Math.min(input.questionCount, candidates.length));
    const selectedIds = selected.map((q) => q.id);

    const subjIdToSlug = new Map(allSubjects.map((s) => [s.id, s.slug]));
    const questionTimeTargets = await resolveQuestionTimeTargets(selected, subjIdToSlug);
    const totalTimeLimitSec = selected.reduce(
      (sum, q) => sum + (questionTimeTargets[String(q.id)]?.targetSec ?? 75),
      0
    );
    const avgSecondsPerQuestion = Math.max(
      10,
      Math.round(totalTimeLimitSec / Math.max(1, selected.length))
    );

    const [session] = await db
      .insert(rushSessions)
      .values({
        userId,
        subjectSlug: input.subjectSlug,
        difficulty: input.difficulty,
        questionCount: selected.length,
        secondsPerQuestion: avgSecondsPerQuestion,
        totalTimeLimitSec,
        configJson: {
          ...input,
          questionTimeTargets,
        },
        questionIdsJson: selectedIds,
        status: 'in_progress',
      })
      .returning();

    const choicesRows = await db
      .select()
      .from(answerChoices)
      .where(inArray(answerChoices.questionId, selectedIds));

    const allDomains = await db.select().from(domains);
    const allTopics = await db.select().from(topics);
    const subjNameMap = new Map(allSubjects.map((s) => [s.id, s.name]));
    const domMap = new Map(allDomains.map((d) => [d.id, d.name]));
    const topMap = new Map(allTopics.map((t) => [t.id, t.name]));

    trackQuestionExtractionVolume(req, {
      endpoint: 'POST /api/rush/start',
      questionCount: selected.length,
    });

    res.json({
      session,
      questions: selected.map((q, idx) => {
        const targetMeta = questionTimeTargets[String(q.id)] || {
          targetSec: avgSecondsPerQuestion,
          source: 'expected' as const,
        };
        return {
          id: q.id,
          code: q.code,
          order: idx + 1,
          subjectName: subjNameMap.get(q.subjectId) || '',
          domainName: domMap.get(q.domainId) || '',
          topicName: topMap.get(q.topicId) || '',
          difficulty: q.difficulty,
          passageText: q.passageText,
          promptText: q.promptText,
          diagramUrl: q.diagramUrl,
          questionType: q.questionType,
          targetTimeSec: targetMeta.targetSec,
          timeSource: targetMeta.source,
          choices: choicesRows
            .filter((c) => c.questionId === q.id)
            .sort((a, b) => a.label.localeCompare(b.label))
            .map((c) => ({
              label: c.label,
              choiceText: c.choiceText,
            })),
        };
      }),
    });
  } catch (error) {
    console.error('Error in POST /api/rush/start:', error);
    res.status(500).json({ error: 'Failed to start FLASH session.' });
  }
});

router.get('/:sessionId/resume', requireAuth, rushSessionStartLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid FLASH session ID.' });
    }

    const [session] = await db
      .select()
      .from(rushSessions)
      .where(and(eq(rushSessions.id, sessionId), eq(rushSessions.userId, userId)))
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'FLASH session not found.' });
    }
    if (session.status === 'completed') {
      return res.status(400).json({ error: 'This FLASH session is already completed.' });
    }

    const qIds = (session.questionIdsJson as number[]) || [];
    const qRows =
      qIds.length > 0
        ? await db.select(QUESTION_LIST_COLUMNS).from(questions).where(inArray(questions.id, qIds))
        : [];
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (qRows.some((q) => !canAccessQuestion(q, { isAdmin, hasPremium }))) {
      return res.status(402).json({
        error: 'Your SatlyPrep Premium subscription is no longer active. Please renew to resume this Premium FLASH session.',
        code: 'PREMIUM_REQUIRED',
      });
    }
    const choicesRows =
      qIds.length > 0
        ? await db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
        : [];

    const allSubjects = await db.select().from(subjects);
    const allDomains = await db.select().from(domains);
    const allTopics = await db.select().from(topics);
    const subjNameMap = new Map(allSubjects.map((s) => [s.id, s.name]));
    const domMap = new Map(allDomains.map((d) => [d.id, d.name]));
    const topMap = new Map(allTopics.map((t) => [t.id, t.name]));
    const qMap = new Map(qRows.map((q) => [q.id, q]));

    const answers = await db
      .select()
      .from(rushSessionAnswers)
      .where(eq(rushSessionAnswers.rushSessionId, sessionId));
    const answeredSet = new Set(answers.map((a) => a.questionId));
    const earnedStarsSoFar = answers.reduce(
      (acc, a) => acc + computeRushStars(a.timeSpentMs, getQuestionLimitMeta(session, a.questionId).limitMs, a.isCorrect),
      0
    );
    const elapsedSecSoFar = Math.round(
      answers.reduce((acc, a) => acc + a.timeSpentMs, 0) / 1000
    );

    const orderedQuestions = qIds
      .map((id, idx) => {
        const q = qMap.get(id);
        if (!q) return null;
        const limitMeta = getQuestionLimitMeta(session, q.id);
        return {
          id: q.id,
          code: q.code,
          order: idx + 1,
          subjectName: subjNameMap.get(q.subjectId) || '',
          domainName: domMap.get(q.domainId) || '',
          topicName: topMap.get(q.topicId) || '',
          difficulty: q.difficulty,
          passageText: q.passageText,
          promptText: q.promptText,
          diagramUrl: q.diagramUrl,
          questionType: q.questionType,
          targetTimeSec: limitMeta.targetSec,
          timeSource: limitMeta.source,
          choices: choicesRows
            .filter((c) => c.questionId === q.id)
            .sort((a, b) => a.label.localeCompare(b.label))
            .map((c) => ({
              label: c.label,
              choiceText: c.choiceText,
            })),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const nextIdx = orderedQuestions.findIndex((q) => !answeredSet.has(q.id));

    const cfg = (session.configJson || {}) as { feedbackMode?: 'instant' | 'end' };

    trackQuestionExtractionVolume(req, {
      endpoint: 'GET /api/rush/:sessionId/resume',
      questionCount: orderedQuestions.length,
    });

    res.json({
      session,
      feedbackMode: cfg.feedbackMode === 'end' ? 'end' : 'instant',
      questions: orderedQuestions,
      nextIndex: nextIdx === -1 ? Math.max(0, orderedQuestions.length - 1) : nextIdx,
      earnedStarsSoFar,
      elapsedSecSoFar,
    });
  } catch (error) {
    console.error('Error in GET /api/rush/:sessionId/resume:', error);
    res.status(500).json({ error: 'Failed to resume FLASH session.' });
  }
});

router.post('/:sessionId/answer', requireAuth, rushActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid FLASH session ID.' });
    }
    const schema = z
      .object({
        questionId: z.number().int().positive(),
        questionOrder: z.number().int().min(1),
        selectedChoice: z.string().trim().min(1).max(8).refine(isPlausibleSubmittedResponse, 'Enter A–D or a valid numeric answer.').nullable(),
        isExpired: z.boolean().default(false),
        timeSpentMs: z
          .number()
          .int('timeSpentMs must be a whole number of milliseconds.')
          .min(0, 'timeSpentMs out of allowed range (0–3600000 ms).')
          .max(3600000, 'timeSpentMs out of allowed range (0–3600000 ms).'),
      })
      .strict();

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const msg =
        firstIssue?.path?.[0] === 'timeSpentMs'
          ? firstIssue.message
          : firstIssue?.message || 'Invalid FLASH answer payload.';
      return res.status(400).json({ error: msg });
    }

    const [session] = await db
      .select()
      .from(rushSessions)
      .where(and(eq(rushSessions.id, sessionId), eq(rushSessions.userId, userId)))
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'FLASH session not found.' });
    }
    if (session.status === 'completed') {
      return res.status(400).json({ error: 'This FLASH session is already completed.' });
    }

    if (!isSessionQuestionIdValid(session.questionIdsJson, parsed.data.questionId)) {
      return res.status(403).json({
        error: 'This question does not belong to your active FLASH session.',
        code: 'QUESTION_NOT_IN_SESSION',
      });
    }

    // Prevent accidental double submissions
    const [existingAns] = await db
      .select()
      .from(rushSessionAnswers)
      .where(
        and(
          eq(rushSessionAnswers.rushSessionId, sessionId),
          eq(rushSessionAnswers.questionId, parsed.data.questionId)
        )
      )
      .limit(1);

    const cfg = (session.configJson || {}) as RushConfigStored;
    const withholdFeedbackUntilEnd = cfg.feedbackMode === 'end';

    // A FLASH session started before the exam must not grade (and so reveal) exam questions.
    if (!isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified) &&
        (await getExamLockedQuestionIds(userId)).has(parsed.data.questionId)) {
      return sendExamQuestionLocked(res);
    }

    if (existingAns) {
      return res.json(
        withholdFeedbackUntilEnd
          ? { alreadySubmitted: true }
          : { alreadySubmitted: true, isCorrect: existingAns.isCorrect }
      );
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
        error: 'This question is not accessible on your current plan.',
      });
    }
    // Server-side timing: all FLASH questions are served at session start, so the time still
    // unaccounted for since then is an upper bound for this answer.
    const [{ value: creditedMs }] = await db
      .select({ value: sql<number>`coalesce(sum(${rushSessionAnswers.timeSpentMs}), 0)::int` })
      .from(rushSessionAnswers)
      .where(eq(rushSessionAnswers.rushSessionId, sessionId));
    const timeSpentMs = resolveServerTimedMs({
      clientMs: parsed.data.timeSpentMs,
      windowStart: session.startedAt,
      alreadyAccountedMs: Number(creditedMs),
    });

    const limitMeta = getQuestionLimitMeta(session, question.id);
    const exceededTime = parsed.data.isExpired || timeSpentMs > limitMeta.limitMs;
    const isCorrect =
      parsed.data.selectedChoice !== null &&
      isQuestionResponseCorrect(question, parsed.data.selectedChoice);
    const starsEarned = computeRushStars(timeSpentMs, limitMeta.limitMs, isCorrect);

    await db.insert(rushSessionAnswers).values({
      rushSessionId: sessionId,
      questionId: question.id,
      questionOrder: parsed.data.questionOrder,
      selectedChoice: parsed.data.selectedChoice,
      isCorrect,
      isExpired: exceededTime,
      timeSpentMs,
    });

    // Only count answered questions in question_attempts (unanswered must not count as incorrect in QB accuracy)
    if (parsed.data.selectedChoice !== null) {
      await db.insert(questionAttempts).values({
        userId,
        questionId: question.id,
        sourceMode: 'rush',
        selectedChoice: parsed.data.selectedChoice,
        isCorrect,
        timeSpentMs,
      });
      await db
        .update(rushSessions)
        .set({ totalAttempted: sql`${rushSessions.totalAttempted} + 1` })
        .where(eq(rushSessions.id, sessionId));

      await evaluateReferralQualificationForUser(userId).catch((err) => {
        console.error('Error evaluating referral qualification after FLASH attempt:', err);
      });
    }

    if (withholdFeedbackUntilEnd) {
      return res.json({
        recorded: true,
        starsEarned,
        exceededTime,
        targetTimeSec: limitMeta.targetSec,
        timeSource: limitMeta.source,
      });
    }

    res.json({
      recorded: true,
      isCorrect,
      correctChoice: question.correctChoice,
      starsEarned,
      exceededTime,
      targetTimeSec: limitMeta.targetSec,
      timeSource: limitMeta.source,
      ...formatExplanationPayload(question.explanation, isAdmin || hasPremium),
    });
  } catch (error) {
    console.error('Error in POST /api/rush/:sessionId/answer:', error);
    res.status(500).json({ error: 'Failed to record FLASH answer.' });
  }
});

router.post('/:sessionId/finish', requireAuth, rushActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid FLASH session ID.' });
    }

    const [session] = await db
      .select()
      .from(rushSessions)
      .where(and(eq(rushSessions.id, sessionId), eq(rushSessions.userId, userId)))
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'FLASH session not found.' });
    }

    if (session.status === 'completed') {
      return res.json({ session });
    }

    const answers = await db
      .select()
      .from(rushSessionAnswers)
      .where(eq(rushSessionAnswers.rushSessionId, sessionId))
      .orderBy(rushSessionAnswers.questionOrder);

    const answeredRows = answers.filter((a) => a.selectedChoice !== null);
    if (answeredRows.length === 0) {
      await db.delete(rushSessions).where(eq(rushSessions.id, sessionId));
      return res.json({ discarded: true, session: null });
    }

    const answeredSet = new Set(answeredRows.map((a) => a.questionId));
    const existingQIds = (session.questionIdsJson as number[]) || [];
    const finalQuestionIds = existingQIds.filter((id) => answeredSet.has(id));
    const finalQuestionCount = finalQuestionIds.length;
    const finalTotalTimeLimitSec = finalQuestionIds.reduce(
      (sum, id) => sum + getQuestionLimitMeta(session, id).targetSec,
      0
    );
    const finalSecondsPerQuestion =
      finalQuestionCount > 0
        ? Math.max(10, Math.round(finalTotalTimeLimitSec / finalQuestionCount))
        : session.secondsPerQuestion;

    const attempted = answeredRows.length;
    const correctCount = answeredRows.filter((a) => a.isCorrect).length;
    const expiredCount = answeredRows.filter((a) => a.isExpired).length;
    const incorrectCount = answeredRows.filter((a) => !a.isCorrect).length;
    const totalTimeMs = answeredRows.reduce((acc, a) => acc + a.timeSpentMs, 0);

    const [updated] = await db
      .update(rushSessions)
      .set({
        questionIdsJson: finalQuestionIds,
        questionCount: finalQuestionCount,
        totalTimeLimitSec: finalTotalTimeLimitSec,
        secondsPerQuestion: finalSecondsPerQuestion,
        totalAttempted: attempted,
        correctCount,
        incorrectCount,
        expiredCount,
        totalTimeMs,
        status: 'completed',
        completedAt: new Date(),
      })
      .where(eq(rushSessions.id, sessionId))
      .returning();

    res.json({ discarded: false, session: updated });
  } catch (error) {
    console.error('Error in POST /api/rush/:sessionId/finish:', error);
    res.status(500).json({ error: 'Failed to finalize FLASH session.' });
  }
});

router.get('/:sessionId', requireAuth, rushActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const sessionId = parsePositiveIntId(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: 'Invalid FLASH session ID.' });
    }

    const [session] = await db
      .select()
      .from(rushSessions)
      .where(
        isAdmin
          ? eq(rushSessions.id, sessionId)
          : and(eq(rushSessions.id, sessionId), eq(rushSessions.userId, userId))
      )
      .limit(1);

    if (!session) {
      return res.status(404).json({ error: 'FLASH session not found.' });
    }

    if (session.status !== 'completed' && !isAdmin) {
      return res.status(403).json({
        error: 'FLASH answers and explanations are only available after finishing the session.',
        code: 'SESSION_IN_PROGRESS',
      });
    }

    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const qIds = (session.questionIdsJson as number[]) || [];
    const qRows =
      qIds.length > 0
        ? await db
            .select({
              question: QUESTION_LIST_COLUMNS,
              subjectName: subjects.name,
              domainName: domains.name,
              topicName: topics.name,
            })
            .from(questions)
            .innerJoin(subjects, eq(questions.subjectId, subjects.id))
            .innerJoin(domains, eq(questions.domainId, domains.id))
            .innerJoin(topics, eq(questions.topicId, topics.id))
            .where(inArray(questions.id, qIds))
        : [];

    const choicesRows =
      qIds.length > 0
        ? await db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
        : [];

    const answers = await db
      .select()
      .from(rushSessionAnswers)
      .where(eq(rushSessionAnswers.rushSessionId, sessionId))
      .orderBy(rushSessionAnswers.questionOrder);

    const ansByQ = new Map(answers.map((a) => [a.questionId, a]));
    const qById = new Map(qRows.map((r) => [r.question.id, r]));
    const examLocked = isAdmin ? new Set<number>() : await getExamLockedQuestionIds(userId);

    const review = qIds
      .map((id, idx) => {
        const meta = qById.get(id);
        if (!meta) return null;
        const ans = ansByQ.get(id);
        const qLimit = getQuestionLimitMeta(session, id);
        const timeSpentMs = ans?.timeSpentMs ?? 0;
        const isCorrect = ans?.isCorrect ?? false;
        const exceededTime = (ans?.isExpired ?? false) || timeSpentMs > qLimit.limitMs;
        const starsEarned = ans ? computeRushStars(timeSpentMs, qLimit.limitMs, isCorrect) : 0;
        return {
          order: idx + 1,
          questionId: id,
          code: meta.question.code,
          subjectName: meta.subjectName,
          domainName: meta.domainName,
          topicName: meta.topicName,
          difficulty: meta.question.difficulty,
          passageText: meta.question.passageText,
          promptText: meta.question.promptText,
          hasDesmosGuide: Boolean(meta.question.hasDesmosGuide),
          // Hidden while the question belongs to a full-length test in progress.
          answerLocked: examLocked.has(id),
          correctChoice: examLocked.has(id) ? null : meta.question.correctChoice,
          ...(examLocked.has(id)
            ? { explanation: null, explanationSteps: [], totalExplanationSteps: 0, explanationStepsLocked: false }
            : formatExplanationPayload(meta.question.explanation, isAdmin || hasPremium)),
          selectedChoice: ans?.selectedChoice ?? null,
          isCorrect,
          isExpired: exceededTime,
          timeSpentMs,
          starsEarned,
          limitSec: qLimit.targetSec,
          timeSource: qLimit.source,
          choices: choicesRows
            .filter((c) => c.questionId === id)
            .sort((a, b) => a.label.localeCompare(b.label))
            .map((c) => (examLocked.has(id) ? { ...c, wrongExplanation: null } : c)),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const correctTimes = review.filter((r) => r.isCorrect && r.timeSpentMs > 0).map((r) => r.timeSpentMs);
    const allTimes = review.filter((r) => r.timeSpentMs > 0).map((r) => r.timeSpentMs);
    const overLimitCount = review.filter((r) => r.isExpired).length;
    const totalStarsEarned = review.reduce((acc, r) => acc + r.starsEarned, 0);
    const maxStarsPossible = session.questionCount * 3;

    // Weakest topics in this session
    const topicPerf = new Map<string, { total: number; correct: number }>();
    for (const r of review) {
      const curr = topicPerf.get(r.topicName) || { total: 0, correct: 0 };
      curr.total += 1;
      if (r.isCorrect) curr.correct += 1;
      topicPerf.set(r.topicName, curr);
    }

    const weakestTopics = Array.from(topicPerf.entries())
      .map(([topicName, val]) => ({
        topicName,
        total: val.total,
        correct: val.correct,
        accuracyPct: Math.round((val.correct / val.total) * 100),
      }))
      .filter((t) => t.accuracyPct < 100)
      .sort((a, b) => a.accuracyPct - b.accuracyPct);

    res.json({
      session,
      metrics: {
        attempted: session.totalAttempted,
        correct: session.correctCount,
        incorrect: session.incorrectCount,
        expired: session.expiredCount,
        accuracyPct:
          session.totalAttempted > 0
            ? Math.round((session.correctCount / session.totalAttempted) * 100)
            : 0,
        avgResponseTimeSec:
          allTimes.length > 0
            ? Number((allTimes.reduce((a, b) => a + b, 0) / allTimes.length / 1000).toFixed(1))
            : 0,
        fastestCorrectSec:
          correctTimes.length > 0 ? Number((Math.min(...correctTimes) / 1000).toFixed(1)) : null,
        slowestAnswerSec:
          allTimes.length > 0 ? Number((Math.max(...allTimes) / 1000).toFixed(1)) : null,
        overLimitCount,
        totalStarsEarned,
        maxStarsPossible,
        weakestTopics,
      },
      review,
    });
  } catch (error) {
    console.error('Error in GET /api/rush/:sessionId:', error);
    res.status(500).json({ error: 'Failed to load FLASH results.' });
  }
});

export default router;
