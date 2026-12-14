import { Router } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  answerChoices,
  domains,
  examAnswers,
  examAttempts,
  examModules,
  examQuestions,
  exams,
  questionAttempts,
  questions,
  subjects,
  topics,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { formatExplanationPayload } from '../../lib/explanationSteps.ts';
import { AuthRequest, optionalAuth, requireAuth } from '../../middleware/auth.ts';
import {
  hasPremiumEntitlement,
  isAdminUser,
  parsePositiveIntId,
} from '../helpers/dbPermissions.ts';
import { evaluateReferralQualificationForUser } from '../helpers/referralRewards.ts';
import {
  createAuditedRateLimiter,
  logAuditedAlert,
  trackQuestionExtractionVolume,
} from '../helpers/securityAudit.ts';

import { MAX_PLAUSIBLE_SOLVE_MS, resolveServerTimedMs } from '../helpers/answerTiming.ts';
import { filterCompleteExamIds } from '../helpers/examBuilder.ts';

import { QUESTION_LIST_COLUMNS } from '../helpers/questionColumns.ts';
import { getExamCategories, getExamTags, getPeerComparisonEnabled } from '../helpers/uiSettings.ts';
import { resolveExamCategory, sanitizeExamTags } from '../../lib/examCategories.ts';
import {
  isPlausibleSubmittedResponse,
  isQuestionResponseCorrect,
} from '../../lib/studentProducedResponse.ts';
import { summarizeExamTopicInsights } from '../../lib/examTopicInsights.ts';

const router = Router();

const examsCatalogLimiter = createAuditedRateLimiter({
  bucket: 'exams:catalog',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 60,
});

const examStartLimiter = createAuditedRateLimiter({
  bucket: 'exams:start',
  windowMs: 5 * 60_000,
  maxAttempts: 15,
  message: 'Too many exam sessions started recently. Please wait a few minutes.',
});

const examActionLimiter = createAuditedRateLimiter({
  bucket: 'exams:action',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 60,
});

type ExamAttemptRow = typeof examAttempts.$inferSelect;

/**
 * Ends a pause: moves the module clock forward by the time spent paused so that time is not
 * charged to the student. No-op when the attempt is not paused.
 */
async function unpauseAttempt(attempt: ExamAttemptRow): Promise<ExamAttemptRow> {
  if (!attempt.pausedAt) return attempt;
  const pausedMs = Math.max(0, Date.now() - new Date(attempt.pausedAt).getTime());
  const [updated] = await db
    .update(examAttempts)
    .set({
      moduleStartedAt: new Date(new Date(attempt.moduleStartedAt).getTime() + pausedMs),
      pausedAt: null,
    })
    .where(eq(examAttempts.id, attempt.id))
    .returning();
  return updated ?? attempt;
}

async function getModulePayload(attemptId: number, moduleRow: typeof examModules.$inferSelect) {
  const eqRows = await db
    .select({
      questionOrder: examQuestions.questionOrder,
      question: QUESTION_LIST_COLUMNS,
      subjectName: subjects.name,
      domainName: domains.name,
      topicName: topics.name,
    })
    .from(examQuestions)
    .innerJoin(questions, eq(examQuestions.questionId, questions.id))
    .innerJoin(subjects, eq(questions.subjectId, subjects.id))
    .innerJoin(domains, eq(questions.domainId, domains.id))
    .innerJoin(topics, eq(questions.topicId, topics.id))
    .where(eq(examQuestions.moduleId, moduleRow.id))
    .orderBy(examQuestions.questionOrder);

  const qIds = eqRows.map((r) => r.question.id);
  const choicesRows =
    qIds.length > 0
      ? await db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
      : [];

  const existingAnswers = await db
    .select()
    .from(examAnswers)
    .where(and(eq(examAnswers.attemptId, attemptId), eq(examAnswers.moduleId, moduleRow.id)));

  const ansMap = new Map(existingAnswers.map((a) => [a.questionId, a]));

  return {
    module: moduleRow,
    questions: eqRows.map((r) => {
      const saved = ansMap.get(r.question.id);
      return {
        id: r.question.id,
        code: r.question.code,
        order: r.questionOrder,
        subjectName: r.subjectName,
        domainName: r.domainName,
        topicName: r.topicName,
        difficulty: r.question.difficulty,
        passageText: r.question.passageText,
        promptText: r.question.promptText,
        diagramUrl: r.question.diagramUrl,
        questionType: r.question.questionType,
        selectedChoice: saved?.selectedChoice ?? null,
        isMarkedForReview: saved?.isMarkedForReview ?? false,
        choices: choicesRows
          .filter((c) => c.questionId === r.question.id)
          .sort((a, b) => a.label.localeCompare(b.label))
          .map((c) => ({
            label: c.label,
            choiceText: c.choiceText,
          })),
      };
    }),
  };
}

function sortModulesCanonical(mods: Array<typeof examModules.$inferSelect>) {
  return [...mods].sort((a, b) => {
    const secA = a.section === 'reading-writing' ? 0 : 1;
    const secB = b.section === 'reading-writing' ? 0 : 1;
    if (secA !== secB) return secA - secB;
    if (a.moduleNumber !== b.moduleNumber) return a.moduleNumber - b.moduleNumber;
    return a.id - b.id;
  });
}

function resolveActiveModuleForAttempt(
  attempt: typeof examAttempts.$inferSelect,
  allModules: Array<typeof examModules.$inferSelect>
): {
  currentModule: typeof examModules.$inferSelect | undefined;
  modulePosition: number;
  totalModulesInRun: number;
} {
  const attemptSelectedIds = Array.isArray(attempt.selectedModuleIdsJson)
    ? (attempt.selectedModuleIdsJson as number[])
    : [];

  if (attemptSelectedIds.length > 0) {
    const selectedMods = attemptSelectedIds
      .map((id) => allModules.find((m) => m.id === id))
      .filter((m): m is typeof examModules.$inferSelect => Boolean(m));
    const idx = selectedMods.findIndex(
      (m) =>
        m.section === attempt.currentSection &&
        m.moduleNumber === attempt.currentModuleNumber
    );
    if (idx >= 0) {
      return {
        currentModule: selectedMods[idx],
        modulePosition: idx + 1,
        totalModulesInRun: attemptSelectedIds.length,
      };
    }
    return {
      currentModule: selectedMods[0],
      modulePosition: 1,
      totalModulesInRun: attemptSelectedIds.length,
    };
  }

  const variant =
    attempt.currentModuleNumber === 1
      ? 'base'
      : attempt.currentSection === 'reading-writing'
      ? attempt.rwModule2Variant || 'easier'
      : attempt.mathModule2Variant || 'easier';

  const currentModule = allModules.find(
    (m) =>
      m.section === attempt.currentSection &&
      m.moduleNumber === attempt.currentModuleNumber &&
      m.variant === variant
  );

  return {
    currentModule,
    modulePosition: (attempt.currentSection === 'reading-writing' ? 0 : 2) + attempt.currentModuleNumber,
    totalModulesInRun: 4,
  };
}

/** Students needed before we show how a score compares (smaller groups would be meaningless). */
const MIN_PEER_ATTEMPTS = 5;

/**
 * How this attempt's total compares with other students' completed full runs of the same test.
 * Returns null until enough students have finished it.
 */
async function getPeerComparison(attempt: typeof examAttempts.$inferSelect) {
  if (attempt.totalEstimatedScore === null) return null;
  const rows = await db
    .select({
      userId: examAttempts.userId,
      total: examAttempts.totalEstimatedScore,
      selected: examAttempts.selectedModuleIdsJson,
    })
    .from(examAttempts)
    .where(and(eq(examAttempts.examId, attempt.examId), eq(examAttempts.status, 'completed')));
  // One score per student (their best full run), full runs only.
  const best = new Map<number, number>();
  for (const r of rows) {
    if (r.total === null) continue;
    if (Array.isArray(r.selected) && (r.selected as unknown[]).length > 0) continue;
    best.set(r.userId, Math.max(best.get(r.userId) ?? 0, r.total));
  }
  const scores = Array.from(best.values());
  if (scores.length < MIN_PEER_ATTEMPTS) {
    return { available: false as const };
  }
  const mine = attempt.totalEstimatedScore;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const sd = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length) || 1;
  const below = scores.filter((x) => x < mine).length;
  const equal = scores.filter((x) => x === mine).length;
  return {
    available: true as const,
    averageScore: Math.round(mean / 10) * 10,
    standardDeviation: Math.round(sd),
    percentile: Math.round(((below + equal / 2) / scores.length) * 100),
  };
}

/**
 * Grace period after a timed module's deadline during which answer saves are still accepted, so a
 * click made just before time ran out is not lost to network latency or a slow request.
 */
export const MODULE_DEADLINE_GRACE_SEC = 30;

/**
 * True when a TIMED module's server-side deadline (module start + duration + grace) has passed.
 * Uses only server-stored times; nothing the browser sends can move the deadline.
 */
export function isModuleDeadlinePassed(
  attempt: { timerMode: string; moduleStartedAt: Date | string },
  module: { durationMinutes: number },
  nowMs = Date.now()
): boolean {
  if (attempt.timerMode === 'untimed') return false;
  const startedMs = new Date(attempt.moduleStartedAt).getTime();
  if (!Number.isFinite(startedMs)) return false;
  const deadlineMs = startedMs + (module.durationMinutes * 60 + MODULE_DEADLINE_GRACE_SEC) * 1000;
  return nowMs > deadlineMs;
}

/** Length of the break between the Reading & Writing and Math sections (as on test day). */
const SECTION_BREAK_SECONDS = 10 * 60;

router.get('/availability', examsCatalogLimiter, async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({ id: exams.id })
      .from(exams)
      .where(eq(exams.isPublished, true));
    const completeIds = await filterCompleteExamIds(rows.map((r) => r.id));
    res.json({ publishedCount: completeIds.size });
  } catch (error) {
    console.error('Error in GET /api/exams/availability:', error);
    res.status(500).json({ error: 'Failed to load test availability.' });
  }
});

router.get('/', optionalAuth, examsCatalogLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const rawPublishedExams = await db
      .select()
      .from(exams)
      .where(eq(exams.isPublished, true))
      .orderBy(asc(exams.sortOrder), asc(exams.id));

    const completeIds = await filterCompleteExamIds(rawPublishedExams.map((e) => e.id));
    const publishedExams = rawPublishedExams.filter((e) => completeIds.has(e.id));

    const examIds = publishedExams.map((e) => e.id);
    const allExamModules =
      examIds.length > 0
        ? await db.select().from(examModules).where(inArray(examModules.examId, examIds))
        : [];
    const moduleMap = new Map(allExamModules.map((m) => [m.id, m]));

    const userId = req.dbUser?.id ?? null;
    const premium = req.dbUser
      ? await hasPremiumEntitlement(req.dbUser.id, req.dbUser, req.twoFactorVerified, req.adminGateVerified)
      : false;

    const attempts = userId
      ? await db
          .select()
          .from(examAttempts)
          .where(eq(examAttempts.userId, userId))
          .orderBy(desc(examAttempts.startedAt))
      : [];

    const completedIds = attempts.filter((a) => a.status === 'completed').map((a) => a.id);
    const completedAnswers =
      completedIds.length > 0
        ? await db
            .select({
              attemptId: examAnswers.attemptId,
              selectedChoice: examAnswers.selectedChoice,
              isCorrect: examAnswers.isCorrect,
              moduleId: examAnswers.moduleId,
            })
            .from(examAnswers)
            .where(inArray(examAnswers.attemptId, completedIds))
        : [];

    const [categories, tags] = await Promise.all([getExamCategories(), getExamTags()]);

    res.json({
      isPremiumUser: premium,
      categories,
      tags,
      exams: publishedExams.map((e) => {
        const userAttempts = attempts.filter((a) => a.examId === e.id);
        const activeAttempt = userAttempts.find((a) => a.status === 'in_progress') || null;
        const completedAttempts = userAttempts.filter((a) => a.status === 'completed');

        const examMods = allExamModules.filter((m) => m.examId === e.id);
        const selectableModules = sortModulesCanonical(
          examMods.filter((m) => m.moduleNumber === 1 || m.variant === 'harder')
        ).map((m) => ({
          id: m.id,
          section: m.section,
          moduleNumber: m.moduleNumber,
          variant: m.variant,
          title: m.title,
          questionCount: m.questionCount,
          durationMinutes: m.durationMinutes,
        }));

        return {
          ...e,
          category: resolveExamCategory(e.category, categories),
          tags: sanitizeExamTags(e.tagsJson, tags),
          locked: e.isPremium && !premium,
          activeAttemptId: activeAttempt?.id ?? null,
          selectableModules,
          completedAttempts: completedAttempts.map((a) => {
            const ansRows = completedAnswers.filter((ans) => ans.attemptId === a.id);
            const selectedIds = Array.isArray(a.selectedModuleIdsJson)
              ? (a.selectedModuleIdsJson as number[])
              : [];
            const attemptTotalQuestions =
              selectedIds.length > 0
                ? selectedIds.reduce((sum, mId) => sum + (moduleMap.get(mId)?.questionCount ?? 0), 0)
                : e.totalQuestions;

            const correctCount = ansRows.filter((ans) => ans.isCorrect).length;
            const incorrectCount = ansRows.filter(
              (ans) => ans.selectedChoice !== null && !ans.isCorrect
            ).length;
            const omittedCount = Math.max(
              0,
              attemptTotalQuestions - (correctCount + incorrectCount)
            );
            const outcomes: Array<'correct' | 'incorrect' | 'omitted'> = [
              ...ansRows.map((ans) =>
                ans.isCorrect
                  ? ('correct' as const)
                  : ans.selectedChoice !== null
                  ? ('incorrect' as const)
                  : ('omitted' as const)
              ),
              ...Array.from(
                { length: Math.max(0, attemptTotalQuestions - ansRows.length) },
                () => 'omitted' as const
              ),
            ].slice(0, 44);
            return {
              id: a.id,
              timerMode: a.timerMode,
              selectedModuleCount: selectedIds.length > 0 ? selectedIds.length : 4,
              totalEstimatedScore: a.totalEstimatedScore,
              rwEstimatedScore: a.rwEstimatedScore,
              mathEstimatedScore: a.mathEstimatedScore,
              completedAt: a.completedAt,
              totalQuestions: attemptTotalQuestions,
              correctCount,
              incorrectCount,
              omittedCount,
              outcomes,
            };
          }),
        };
      }),
    });
  } catch (error) {
    console.error('Error in GET /api/exams:', error);
    res.status(500).json({ error: 'Failed to load practice tests.' });
  }
});

const startExamSchema = z.object({
  forceNew: z.boolean().optional(),
  practiceMode: z.enum(['full', 'modules']).optional(),
  selectedModuleIds: z.array(z.number().int().positive()).optional(),
  timerMode: z.enum(['timed', 'untimed']).optional(),
});

router.post('/:examId/start', requireAuth, examStartLimiter, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const examId = parsePositiveIntId(req.params.examId);
    if (!examId) {
      return res.status(400).json({ error: 'Invalid exam ID.' });
    }

    const parsedBody = startExamSchema.safeParse(req.body || {});
    if (!parsedBody.success) {
      return res.status(400).json({ error: 'Invalid exam start configuration.' });
    }
    const {
      forceNew = false,
      practiceMode = 'full',
      selectedModuleIds = [],
      timerMode = 'timed',
    } = parsedBody.data;

    const [exam] = await db
      .select()
      .from(exams)
      .where(
        isAdmin
          ? eq(exams.id, examId)
          : and(eq(exams.id, examId), eq(exams.isPublished, true))
      )
      .limit(1);

    if (!exam) {
      return res.status(404).json({ error: 'Practice test not found.' });
    }

    const premium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (exam.isPremium && !premium) {
      return res.status(402).json({
        error: 'This full-length practice test requires a SatlyPrep Premium subscription.',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const allExamModules = await db
      .select()
      .from(examModules)
      .where(eq(examModules.examId, exam.id));

    // Check if an in-progress attempt already exists for recovery
    let [attempt] = !forceNew
      ? await db
          .select()
          .from(examAttempts)
          .where(
            and(
              eq(examAttempts.userId, userId),
              eq(examAttempts.examId, exam.id),
              eq(examAttempts.status, 'in_progress')
            )
          )
          .orderBy(desc(examAttempts.startedAt))
          .limit(1)
      : [];

    if (!attempt) {
      if (forceNew) {
        // Starting over supersedes any unfinished attempt of this test. It can no longer be
        // answered (only 'in_progress' attempts accept answers) and stops locking practice of its
        // questions; the new attempt locks them instead.
        await db
          .update(examAttempts)
          .set({ status: 'abandoned' })
          .where(
            and(
              eq(examAttempts.userId, userId),
              eq(examAttempts.examId, exam.id),
              eq(examAttempts.status, 'in_progress')
            )
          );
      }
      let orderedSelectedIds: number[] = [];
      let initialSection: string = 'reading-writing';
      let initialModuleNumber = 1;
      let rwVar: string | null = null;
      let mathVar: string | null = null;

      if (practiceMode === 'modules' && selectedModuleIds.length > 0) {
        const examModIds = new Set(allExamModules.map((m) => m.id));
        if (selectedModuleIds.some((id) => !examModIds.has(id))) {
          return res.status(400).json({ error: 'One or more selected modules do not belong to this exam.' });
        }
        const picked = sortModulesCanonical(
          allExamModules.filter((m) => selectedModuleIds.includes(m.id))
        );
        if (picked.length === 0) {
          return res.status(400).json({ error: 'Please select at least one valid exam module.' });
        }
        orderedSelectedIds = picked.map((m) => m.id);
        initialSection = picked[0].section;
        initialModuleNumber = picked[0].moduleNumber;
        if (picked[0].moduleNumber === 2) {
          if (picked[0].section === 'reading-writing') rwVar = picked[0].variant;
          else mathVar = picked[0].variant;
        }
      }

      [attempt] = await db
        .insert(examAttempts)
        .values({
          userId,
          examId: exam.id,
          status: 'in_progress',
          timerMode,
          selectedModuleIdsJson: orderedSelectedIds,
          currentSection: initialSection,
          currentModuleNumber: initialModuleNumber,
          rwModule2Variant: rwVar,
          mathModule2Variant: mathVar,
          moduleStartedAt: new Date(),
          pausedAt: null,
        })
        .returning();
    }

    // Resuming after leaving mid-pause (e.g. closed the tab while out of full screen).
    attempt = await unpauseAttempt(attempt);

    const { currentModule, modulePosition, totalModulesInRun } = resolveActiveModuleForAttempt(
      attempt,
      allExamModules
    );

    if (!currentModule) {
      return res.status(500).json({ error: 'Exam module configuration is incomplete.' });
    }

    const elapsedSec = Math.max(
      0,
      Math.floor((Date.now() - new Date(attempt.moduleStartedAt).getTime()) / 1000)
    );
    const isUntimed = attempt.timerMode === 'untimed';

    const remainingSec = isUntimed
      ? null
      : Math.max(0, currentModule.durationMinutes * 60 - elapsedSec);
    const payload = await getModulePayload(attempt.id, currentModule);

    trackQuestionExtractionVolume(req, {
      endpoint: 'POST /api/exams/:examId/start',
      questionCount: payload.questions.length,
    });

    res.json({
      exam,
      attempt,
      remainingSec,
      elapsedSec,
      modulePosition,
      totalModulesInRun,
      ...payload,
    });
  } catch (error) {
    console.error('Error in POST /api/exams/:examId/start:', error);
    res.status(500).json({ error: 'Failed to start practice test.' });
  }
});

router.post('/attempts/:attemptId/answer', requireAuth, examActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const attemptId = parsePositiveIntId(req.params.attemptId);
    if (!attemptId) {
      return res.status(400).json({ error: 'Invalid exam attempt ID.' });
    }
    const schema = z
      .object({
        moduleId: z.number().int().positive(),
        questionId: z.number().int().positive(),
        selectedChoice: z.string().trim().min(1).max(8).refine(isPlausibleSubmittedResponse, 'Enter A–D or a valid numeric answer.').nullable().optional(),
        isMarkedForReview: z.boolean().optional(),
        timeSpentMs: z
          .number()
          .int('timeSpentMs must be a whole number of milliseconds.')
          .min(0, 'timeSpentMs out of allowed range (0–3600000 ms).')
          .max(3600000, 'timeSpentMs out of allowed range (0–3600000 ms).')
          .optional(),
      })
      .strict();

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      logAuditedAlert(`tamper:exam-answer:${userId}`, 30_000, {
        eventType: 'TAMPERED_SUBMISSION_REJECTED',
        severity: 'warning',
        req,
        endpoint: req.originalUrl || '/api/exams/attempts/:attemptId/answer',
        details: {
          keys: req.body && typeof req.body === 'object' ? Object.keys(req.body).slice(0, 15) : [],
        },
      });
      const firstIssue = parsed.error.issues[0];
      const msg =
        firstIssue?.path?.[0] === 'timeSpentMs'
          ? firstIssue.message
          : firstIssue?.message || 'Invalid exam answer payload.';
      return res.status(400).json({ error: msg });
    }

    const [attempt] = await db
      .select()
      .from(examAttempts)
      .where(and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId)))
      .limit(1);

    if (!attempt || attempt.status !== 'in_progress') {
      return res.status(400).json({ error: 'Exam attempt is not active.' });
    }

    const [examMeta] = await db
      .select({ isPremium: exams.isPremium })
      .from(exams)
      .where(eq(exams.id, attempt.examId))
      .limit(1);
    if (examMeta?.isPremium) {
      const premium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
      if (!premium) {
        return res.status(402).json({
          error: 'Your SatlyPrep Premium subscription is no longer active. Please renew to continue this Premium practice test.',
          code: 'PREMIUM_REQUIRED',
        });
      }
    }

    const allModules = await db
      .select()
      .from(examModules)
      .where(eq(examModules.examId, attempt.examId));
    const { currentModule } = resolveActiveModuleForAttempt(attempt, allModules);
    if (!currentModule || parsed.data.moduleId !== currentModule.id) {
      return res.status(403).json({
        error: 'Answers can only be saved for your currently active exam module.',
        code: 'INVALID_ACTIVE_MODULE',
      });
    }

    // Server-side deadline: answers can't be saved or changed after the module's time is up.
    if (isModuleDeadlinePassed(attempt, currentModule)) {
      logAuditedAlert(`exam-late-answer:${userId}:${attemptId}`, 60_000, {
        eventType: 'EXAM_LATE_ANSWER_REJECTED',
        severity: 'info',
        req,
        endpoint: req.originalUrl || '/api/exams/attempts/:attemptId/answer',
        details: { attemptId, moduleId: currentModule.id },
      });
      return res.status(409).json({
        error: 'Time is up for this module. Your saved answers will be submitted.',
        code: 'MODULE_TIME_EXPIRED',
      });
    }

    const [moduleQuestion] = await db
      .select({ id: examQuestions.id })
      .from(examQuestions)
      .where(
        and(
          eq(examQuestions.moduleId, currentModule.id),
          eq(examQuestions.questionId, parsed.data.questionId)
        )
      )
      .limit(1);
    if (!moduleQuestion) {
      return res.status(403).json({
        error: 'This question does not belong to the active exam module.',
        code: 'QUESTION_NOT_IN_MODULE',
      });
    }

    const [existing] = await db
      .select()
      .from(examAnswers)
      .where(
        and(
          eq(examAnswers.attemptId, attemptId),
          eq(examAnswers.moduleId, parsed.data.moduleId),
          eq(examAnswers.questionId, parsed.data.questionId)
        )
      )
      .limit(1);

    const nextSelected =
      parsed.data.selectedChoice !== undefined
        ? parsed.data.selectedChoice
        : existing?.selectedChoice ?? null;

    const nextFlag =
      parsed.data.isMarkedForReview !== undefined
        ? parsed.data.isMarkedForReview
        : existing?.isMarkedForReview ?? false;

    // Server-side timing: the module's questions were served at attempt.moduleStartedAt. Time
    // already credited to answers in this module can't be claimed again, so a client can never
    // report more time than really elapsed.
    let nextTime = existing?.timeSpentMs ?? 0;
    if (parsed.data.timeSpentMs !== undefined) {
      const [{ value: creditedMs }] = await db
        .select({ value: sql<number>`coalesce(sum(${examAnswers.timeSpentMs}), 0)::int` })
        .from(examAnswers)
        .where(
          and(eq(examAnswers.attemptId, attemptId), eq(examAnswers.moduleId, parsed.data.moduleId))
        );
      const increment = resolveServerTimedMs({
        clientMs: parsed.data.timeSpentMs,
        windowStart: attempt.moduleStartedAt,
        alreadyAccountedMs: Number(creditedMs),
      });
      nextTime = Math.min(nextTime + increment, MAX_PLAUSIBLE_SOLVE_MS * 4);
    }

    await db
      .insert(examAnswers)
      .values({
        attemptId,
        moduleId: parsed.data.moduleId,
        questionId: parsed.data.questionId,
        selectedChoice: nextSelected,
        isMarkedForReview: nextFlag,
        timeSpentMs: nextTime,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [examAnswers.attemptId, examAnswers.moduleId, examAnswers.questionId],
        set: {
          selectedChoice: nextSelected,
          isMarkedForReview: nextFlag,
          timeSpentMs: nextTime,
          updatedAt: new Date(),
        },
      });

    res.json({ saved: true, selectedChoice: nextSelected, isMarkedForReview: nextFlag });
  } catch (error) {
    console.error('Error in POST /api/exams/attempts/:attemptId/answer:', error);
    res.status(500).json({ error: 'Failed to save exam response.' });
  }
});

router.post('/attempts/:attemptId/submit-module', requireAuth, examActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const attemptId = parsePositiveIntId(req.params.attemptId);
    if (!attemptId) {
      return res.status(400).json({ error: 'Invalid exam attempt ID.' });
    }
    if (
      req.body !== undefined &&
      (typeof req.body !== 'object' ||
        req.body === null ||
        Array.isArray(req.body) ||
        Object.keys(req.body).length > 0)
    ) {
      logAuditedAlert(`tamper:exam-submit:${userId}`, 30_000, {
        eventType: 'TAMPERED_SCORE_SUBMISSION',
        severity: 'warning',
        req,
        endpoint: req.originalUrl || '/api/exams/attempts/:attemptId/submit-module',
        details: {
          rejectedKeys:
            req.body && typeof req.body === 'object' ? Object.keys(req.body).slice(0, 15) : [typeof req.body],
        },
      });
      return res.status(400).json({
        error: 'Invalid module submission payload. Scores are calculated exclusively on the server.',
      });
    }

    const [attempt] = await db
      .select()
      .from(examAttempts)
      .where(and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId)))
      .limit(1);

    if (!attempt || attempt.status !== 'in_progress') {
      return res.status(400).json({ error: 'Exam attempt is not active.' });
    }

    const [examMeta] = await db
      .select({ isPremium: exams.isPremium })
      .from(exams)
      .where(eq(exams.id, attempt.examId))
      .limit(1);
    if (examMeta?.isPremium) {
      const premium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);
      if (!premium) {
        return res.status(402).json({
          error: 'Your SatlyPrep Premium subscription is no longer active. Please renew to continue this Premium practice test.',
          code: 'PREMIUM_REQUIRED',
        });
      }
    }

    const allModules = await db
      .select()
      .from(examModules)
      .where(eq(examModules.examId, attempt.examId));

    const attemptSelectedIds = Array.isArray(attempt.selectedModuleIdsJson)
      ? (attempt.selectedModuleIdsJson as number[])
      : [];
    const isCustomModules = attemptSelectedIds.length > 0;
    const isUntimed = attempt.timerMode === 'untimed';

    let currentModule: typeof examModules.$inferSelect | undefined;
    if (isCustomModules) {
      currentModule = attemptSelectedIds
        .map((id) => allModules.find((m) => m.id === id))
        .find(
          (m) =>
            m &&
            m.section === attempt.currentSection &&
            m.moduleNumber === attempt.currentModuleNumber
        );
    } else {
      const currentVariant =
        attempt.currentModuleNumber === 1
          ? 'base'
          : attempt.currentSection === 'reading-writing'
          ? attempt.rwModule2Variant || 'easier'
          : attempt.mathModule2Variant || 'easier';

      currentModule = allModules.find(
        (m) =>
          m.section === attempt.currentSection &&
          m.moduleNumber === attempt.currentModuleNumber &&
          m.variant === currentVariant
      );
    }

    if (!currentModule) {
      return res.status(500).json({ error: 'Active module not found.' });
    }

    // Grade answers in current module
    const modQs = await db
      .select({ question: questions })
      .from(examQuestions)
      .innerJoin(questions, eq(examQuestions.questionId, questions.id))
      .where(eq(examQuestions.moduleId, currentModule.id));

    const qMap = new Map(modQs.map((r) => [r.question.id, r.question]));

    const savedAnswers = await db
      .select()
      .from(examAnswers)
      .where(
        and(
          eq(examAnswers.attemptId, attemptId),
          eq(examAnswers.moduleId, currentModule.id)
        )
      );

    let correctInModule = 0;
    for (const ans of savedAnswers) {
      const q = qMap.get(ans.questionId);
      if (!q) continue;
      if (ans.selectedChoice) {
        const isCorrect = isQuestionResponseCorrect(q, ans.selectedChoice);
        if (isCorrect) correctInModule += 1;
        await db
          .update(examAnswers)
          .set({ isCorrect })
          .where(eq(examAnswers.id, ans.id));

        await db.insert(questionAttempts).values({
          userId,
          questionId: q.id,
          sourceMode: 'exam',
          selectedChoice: ans.selectedChoice,
          isCorrect,
          timeSpentMs: ans.timeSpentMs,
        });
      }
    }

    if (savedAnswers.some((a) => Boolean(a.selectedChoice))) {
      await evaluateReferralQualificationForUser(userId).catch((err) => {
        console.error('Error evaluating referral qualification after exam module:', err);
      });
    }

    const modulePct =
      modQs.length > 0 ? Math.round((correctInModule / modQs.length) * 100) : 0;

    const rawElapsedSec = Math.max(
      1,
      Math.floor((Date.now() - new Date(attempt.moduleStartedAt).getTime()) / 1000)
    );
    const elapsedModuleSec = isUntimed
      ? Math.min(14400, rawElapsedSec)
      : Math.min(currentModule.durationMinutes * 60, rawElapsedSec);
    const updatedTotalTime = attempt.totalTimeUsedSec + elapsedModuleSec;

    if (isCustomModules) {
      const selectedMods = attemptSelectedIds
        .map((id) => allModules.find((m) => m.id === id))
        .filter((m): m is typeof examModules.$inferSelect => Boolean(m));
      const currIndex = selectedMods.findIndex((m) => m.id === currentModule!.id);
      const nextMod = currIndex >= 0 ? selectedMods[currIndex + 1] : undefined;

      if (nextMod) {
        const updateSet: Partial<typeof examAttempts.$inferInsert> = {
          currentSection: nextMod.section,
          currentModuleNumber: nextMod.moduleNumber,
          totalTimeUsedSec: updatedTotalTime,
          moduleStartedAt: new Date(),
          pausedAt: null,
        };
        if (nextMod.moduleNumber === 2) {
          if (nextMod.section === 'reading-writing') {
            updateSet.rwModule2Variant = nextMod.variant;
          } else {
            updateSet.mathModule2Variant = nextMod.variant;
          }
        }
        const [updatedAttempt] = await db
          .update(examAttempts)
          .set(updateSet)
          .where(eq(examAttempts.id, attemptId))
          .returning();

        if (currentModule!.section === 'reading-writing' && nextMod.section === 'math') {
          return res.json({
            completed: false,
            onBreak: true,
            breakSeconds: SECTION_BREAK_SECONDS,
            routingNotice: 'Reading & Writing complete. Take a 10-minute break before Math.',
            attempt: updatedAttempt,
            nextModuleTitle: nextMod.title,
            modulePosition: currIndex + 2,
            totalModulesInRun: selectedMods.length,
          });
        }

        const payload = await getModulePayload(attemptId, nextMod);
        trackQuestionExtractionVolume(req, {
          endpoint: 'POST /api/exams/attempts/:attemptId/submit-module',
          questionCount: payload.questions.length,
        });
        return res.json({
          completed: false,
          routingNotice: `Transitioned to ${nextMod.title}.`,
          attempt: updatedAttempt,
          remainingSec: isUntimed ? null : nextMod.durationMinutes * 60,
          elapsedSec: 0,
          modulePosition: currIndex + 2,
          totalModulesInRun: selectedMods.length,
          ...payload,
        });
      }
    } else {
      // Adaptive Full Test transitions
      if (attempt.currentSection === 'reading-writing' && attempt.currentModuleNumber === 1) {
        const nextVariant = modulePct >= currentModule.routingThresholdPct ? 'harder' : 'easier';
        const [updatedAttempt] = await db
          .update(examAttempts)
          .set({
            currentModuleNumber: 2,
            rwModule2Variant: nextVariant,
            totalTimeUsedSec: updatedTotalTime,
            moduleStartedAt: new Date(),
            pausedAt: null,
          })
          .where(eq(examAttempts.id, attemptId))
          .returning();

        const [nextMod] = await db
          .select()
          .from(examModules)
          .where(
            and(
              eq(examModules.examId, attempt.examId),
              eq(examModules.section, 'reading-writing'),
              eq(examModules.moduleNumber, 2),
              eq(examModules.variant, nextVariant)
            )
          )
          .limit(1);

        const payload = await getModulePayload(attemptId, nextMod);
        trackQuestionExtractionVolume(req, {
          endpoint: 'POST /api/exams/attempts/:attemptId/submit-module',
          questionCount: payload.questions.length,
        });
        return res.json({
          completed: false,
          routingNotice: `Reading & Writing Module 2 adaptive route selected.`,
          attempt: updatedAttempt,
          remainingSec: isUntimed ? null : nextMod.durationMinutes * 60,
          elapsedSec: 0,
          modulePosition: 2,
          totalModulesInRun: 4,
          ...payload,
        });
      }

      if (attempt.currentSection === 'reading-writing' && attempt.currentModuleNumber === 2) {
        const [updatedAttempt] = await db
          .update(examAttempts)
          .set({
            currentSection: 'math',
            currentModuleNumber: 1,
            totalTimeUsedSec: updatedTotalTime,
            moduleStartedAt: new Date(),
            pausedAt: null,
          })
          .where(eq(examAttempts.id, attemptId))
          .returning();

        const [nextMod] = await db
          .select()
          .from(examModules)
          .where(
            and(
              eq(examModules.examId, attempt.examId),
              eq(examModules.section, 'math'),
              eq(examModules.moduleNumber, 1),
              eq(examModules.variant, 'base')
            )
          )
          .limit(1);

        // 10-minute break before Math. Math questions are only sent when the break ends
        // (POST /attempts/:id/end-break), and the Math timer restarts then.
        return res.json({
          completed: false,
          onBreak: true,
          breakSeconds: SECTION_BREAK_SECONDS,
          routingNotice: 'Reading & Writing complete. Take a 10-minute break before Math.',
          attempt: updatedAttempt,
          nextModuleTitle: nextMod.title,
          modulePosition: 3,
          totalModulesInRun: 4,
        });
      }

      if (attempt.currentSection === 'math' && attempt.currentModuleNumber === 1) {
        const nextVariant = modulePct >= currentModule.routingThresholdPct ? 'harder' : 'easier';
        const [updatedAttempt] = await db
          .update(examAttempts)
          .set({
            currentModuleNumber: 2,
            mathModule2Variant: nextVariant,
            totalTimeUsedSec: updatedTotalTime,
            moduleStartedAt: new Date(),
            pausedAt: null,
          })
          .where(eq(examAttempts.id, attemptId))
          .returning();

        const [nextMod] = await db
          .select()
          .from(examModules)
          .where(
            and(
              eq(examModules.examId, attempt.examId),
              eq(examModules.section, 'math'),
              eq(examModules.moduleNumber, 2),
              eq(examModules.variant, nextVariant)
            )
          )
          .limit(1);

        const payload = await getModulePayload(attemptId, nextMod);
        trackQuestionExtractionVolume(req, {
          endpoint: 'POST /api/exams/attempts/:attemptId/submit-module',
          questionCount: payload.questions.length,
        });
        return res.json({
          completed: false,
          routingNotice: `Math Module 2 adaptive route selected.`,
          attempt: updatedAttempt,
          remainingSec: isUntimed ? null : nextMod.durationMinutes * 60,
          elapsedSec: 0,
          modulePosition: 4,
          totalModulesInRun: 4,
          ...payload,
        });
      }
    }

    // Attempt completed -> compute SATLY practice estimates
    const modById = new Map(allModules.map((m) => [m.id, m]));
    const allSaved = await db
      .select()
      .from(examAnswers)
      .where(eq(examAnswers.attemptId, attemptId));

    const takenMods = isCustomModules
      ? attemptSelectedIds
          .map((id) => modById.get(id))
          .filter((m): m is typeof examModules.$inferSelect => Boolean(m))
      : allModules.filter((m) => {
          if (m.moduleNumber === 1) return true;
          if (m.section === 'reading-writing') {
            return m.variant === (attempt.rwModule2Variant || 'easier');
          }
          return m.variant === (attempt.mathModule2Variant || 'easier');
        });

    const rwTakenMods = takenMods.filter((m) => m.section === 'reading-writing');
    const mathTakenMods = takenMods.filter((m) => m.section === 'math');

    const rwTotal = rwTakenMods.reduce((s, m) => s + m.questionCount, 0);
    const mathTotal = mathTakenMods.reduce((s, m) => s + m.questionCount, 0);

    let rwCorrect = 0;
    let mathCorrect = 0;

    for (const a of allSaved) {
      const m = modById.get(a.moduleId);
      if (!m || !a.isCorrect) continue;
      if (m.section === 'reading-writing') rwCorrect += 1;
      if (m.section === 'math') mathCorrect += 1;
    }

    const calcPracticeEstimate = (
      correct: number,
      total: number,
      variant: string | null
    ) => {
      const ratio = total > 0 ? correct / total : 0;
      const tierCap = variant === 'harder' ? 800 : 650;
      const raw = 200 + Math.round(ratio * (tierCap - 200));
      return Math.min(800, Math.max(200, Math.round(raw / 10) * 10));
    };

    const rwVariant = rwTakenMods.find((m) => m.moduleNumber === 2)?.variant ?? attempt.rwModule2Variant ?? 'harder';
    const mathVariant = mathTakenMods.find((m) => m.moduleNumber === 2)?.variant ?? attempt.mathModule2Variant ?? 'harder';

    const rwScore = rwTotal > 0 ? calcPracticeEstimate(rwCorrect, rwTotal, rwVariant) : null;
    const mathScore = mathTotal > 0 ? calcPracticeEstimate(mathCorrect, mathTotal, mathVariant) : null;
    const totalScore = rwScore !== null && mathScore !== null ? rwScore + mathScore : null;

    const [completedAttempt] = await db
      .update(examAttempts)
      .set({
        status: 'completed',
        rwEstimatedScore: rwScore,
        mathEstimatedScore: mathScore,
        totalEstimatedScore: totalScore,
        totalTimeUsedSec: updatedTotalTime,
        completedAt: new Date(),
      })
      .where(eq(examAttempts.id, attemptId))
      .returning();

    res.json({
      completed: true,
      attempt: completedAttempt,
    });
  } catch (error) {
    console.error('Error in POST /api/exams/attempts/:attemptId/submit-module:', error);
    res.status(500).json({ error: 'Failed to submit module.' });
  }
});

/**
 * Freezes the current module's clock while the student is out of full screen or on another tab.
 * The questions are hidden on the client until resume.
 */
router.post('/attempts/:attemptId/pause', requireAuth, examActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const attemptId = parsePositiveIntId(req.params.attemptId);
    if (!attemptId) return res.status(400).json({ error: 'Invalid exam attempt ID.' });

    const [attempt] = await db
      .select()
      .from(examAttempts)
      .where(and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId)))
      .limit(1);
    if (!attempt || attempt.status !== 'in_progress') {
      return res.status(400).json({ error: 'Exam attempt is not active.' });
    }
    if (!attempt.pausedAt) {
      await db
        .update(examAttempts)
        .set({ pausedAt: new Date() })
        .where(and(eq(examAttempts.id, attemptId), sql`${examAttempts.pausedAt} is null`));
    }
    return res.json({ paused: true });
  } catch (error) {
    console.error('Error in POST /api/exams/attempts/:attemptId/pause:', error);
    res.status(500).json({ error: 'Failed to pause the exam.' });
  }
});

/** Ends a pause and returns the module's corrected remaining time. */
router.post('/attempts/:attemptId/resume', requireAuth, examActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const attemptId = parsePositiveIntId(req.params.attemptId);
    if (!attemptId) return res.status(400).json({ error: 'Invalid exam attempt ID.' });

    const [attempt] = await db
      .select()
      .from(examAttempts)
      .where(and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId)))
      .limit(1);
    if (!attempt || attempt.status !== 'in_progress') {
      return res.status(400).json({ error: 'Exam attempt is not active.' });
    }
    const updated = await unpauseAttempt(attempt);
    const allModules = await db.select().from(examModules).where(eq(examModules.examId, updated.examId));
    const { currentModule } = resolveActiveModuleForAttempt(updated, allModules);
    if (!currentModule) {
      return res.status(500).json({ error: 'Exam module configuration is incomplete.' });
    }
    const elapsedSec = Math.max(
      0,
      Math.floor((Date.now() - new Date(updated.moduleStartedAt).getTime()) / 1000)
    );
    const isUntimed = updated.timerMode === 'untimed';
    return res.json({
      remainingSec: isUntimed ? null : Math.max(0, currentModule.durationMinutes * 60 - elapsedSec),
      elapsedSec,
    });
  } catch (error) {
    console.error('Error in POST /api/exams/attempts/:attemptId/resume:', error);
    res.status(500).json({ error: 'Failed to resume the exam.' });
  }
});

/**
 * Ends the section break: restarts the current (first Math) module's clock and returns its
 * questions. Only works while that module has no saved answers, so it can't be used to reset the
 * timer mid-module.
 */
router.post('/attempts/:attemptId/end-break', requireAuth, examActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const attemptId = parsePositiveIntId(req.params.attemptId);
    if (!attemptId) return res.status(400).json({ error: 'Invalid exam attempt ID.' });

    const [attempt] = await db
      .select()
      .from(examAttempts)
      .where(and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId)))
      .limit(1);
    if (!attempt || attempt.status !== 'in_progress') {
      return res.status(400).json({ error: 'Exam attempt is not active.' });
    }

    const allModules = await db.select().from(examModules).where(eq(examModules.examId, attempt.examId));
    const { currentModule, modulePosition, totalModulesInRun } = resolveActiveModuleForAttempt(
      attempt,
      allModules
    );
    if (!currentModule || currentModule.section !== 'math') {
      return res.status(400).json({ error: 'There is no break to end right now.' });
    }

    const [answered] = await db
      .select({ id: examAnswers.id })
      .from(examAnswers)
      .where(and(eq(examAnswers.attemptId, attemptId), eq(examAnswers.moduleId, currentModule.id)))
      .limit(1);
    const breakStartedMs = new Date(attempt.moduleStartedAt).getTime();
    const withinBreakWindow = Date.now() - breakStartedMs <= (SECTION_BREAK_SECONDS + 5 * 60) * 1000;

    let updatedAttempt = attempt;
    if (!answered && withinBreakWindow) {
      [updatedAttempt] = await db
        .update(examAttempts)
        .set({ moduleStartedAt: new Date(), pausedAt: null })
        .where(eq(examAttempts.id, attemptId))
        .returning();
    }

    const isUntimed = attempt.timerMode === 'untimed';
    const elapsedSec = Math.max(
      0,
      Math.floor((Date.now() - new Date(updatedAttempt.moduleStartedAt).getTime()) / 1000)
    );
    const payload = await getModulePayload(attemptId, currentModule);
    trackQuestionExtractionVolume(req, {
      endpoint: 'POST /api/exams/attempts/:attemptId/end-break',
      questionCount: payload.questions.length,
    });
    return res.json({
      completed: false,
      routingNotice: `Starting ${currentModule.title}.`,
      attempt: updatedAttempt,
      remainingSec: isUntimed ? null : Math.max(0, currentModule.durationMinutes * 60 - elapsedSec),
      elapsedSec: isUntimed ? elapsedSec : 0,
      modulePosition,
      totalModulesInRun,
      ...payload,
    });
  } catch (error) {
    console.error('Error in POST /api/exams/attempts/:attemptId/end-break:', error);
    res.status(500).json({ error: 'Failed to resume the test.' });
  }
});

router.get('/attempts/:attemptId/results', requireAuth, examActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    const attemptId = parsePositiveIntId(req.params.attemptId);
    if (!attemptId) {
      return res.status(400).json({ error: 'Invalid exam attempt ID.' });
    }

    const [attempt] = await db
      .select()
      .from(examAttempts)
      .where(
        isAdmin
          ? eq(examAttempts.id, attemptId)
          : and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId))
      )
      .limit(1);

    if (!attempt) {
      return res.status(404).json({ error: 'Exam attempt not found.' });
    }

    if (attempt.status !== 'completed' && !isAdmin) {
      return res.status(403).json({
        error: 'Exam answers and explanations are only available after completing the test.',
        code: 'EXAM_IN_PROGRESS',
      });
    }

    const hasPremium = await hasPremiumEntitlement(userId, req.dbUser, req.twoFactorVerified, req.adminGateVerified);

    const [exam] = await db
      .select()
      .from(exams)
      .where(eq(exams.id, attempt.examId))
      .limit(1);

    const allModules = await db
      .select()
      .from(examModules)
      .where(eq(examModules.examId, attempt.examId));

    const selectedIds = Array.isArray(attempt.selectedModuleIdsJson)
      ? (attempt.selectedModuleIdsJson as number[])
      : [];

    const takenModuleIds =
      selectedIds.length > 0
        ? selectedIds
        : allModules
            .filter((m) => {
              if (m.moduleNumber === 1) return true;
              if (m.section === 'reading-writing') {
                return m.variant === (attempt.rwModule2Variant || 'easier');
              }
              return m.variant === (attempt.mathModule2Variant || 'easier');
            })
            .map((m) => m.id);

    const eqRows =
      takenModuleIds.length > 0
        ? await db
            .select({
              moduleId: examQuestions.moduleId,
              questionOrder: examQuestions.questionOrder,
              question: QUESTION_LIST_COLUMNS,
              subjectSlug: subjects.slug,
              subjectName: subjects.name,
              domainName: domains.name,
              topicName: topics.name,
            })
            .from(examQuestions)
            .innerJoin(questions, eq(examQuestions.questionId, questions.id))
            .innerJoin(subjects, eq(questions.subjectId, subjects.id))
            .innerJoin(domains, eq(questions.domainId, domains.id))
            .innerJoin(topics, eq(questions.topicId, topics.id))
            .where(inArray(examQuestions.moduleId, takenModuleIds))
        : [];

    const qIds = eqRows.map((r) => r.question.id);
    const choicesRows =
      qIds.length > 0
        ? await db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
        : [];

    const answers = await db
      .select()
      .from(examAnswers)
      .where(eq(examAnswers.attemptId, attemptId));

    const ansMap = new Map(answers.map((a) => [`${a.moduleId}-${a.questionId}`, a]));
    const modMap = new Map(allModules.map((m) => [m.id, m]));

    const items = eqRows.map((r) => {
      const m = modMap.get(r.moduleId)!;
      const ans = ansMap.get(`${r.moduleId}-${r.question.id}`);
      return {
        moduleId: r.moduleId,
        moduleTitle: m.title,
        section: m.section,
        moduleNumber: m.moduleNumber,
        questionOrder: r.questionOrder,
        questionId: r.question.id,
        code: r.question.code,
        subjectSlug: r.subjectSlug,
        subjectName: r.subjectName,
        domainName: r.domainName,
        topicName: r.topicName,
        difficulty: r.question.difficulty,
        passageText: r.question.passageText,
        promptText: r.question.promptText,
        diagramUrl: r.question.diagramUrl,
        questionType: r.question.questionType,
        hasDesmosGuide: Boolean(r.question.hasDesmosGuide),
        correctChoice: r.question.correctChoice,
        ...formatExplanationPayload(r.question.explanation, isAdmin || hasPremium),
        selectedChoice: ans?.selectedChoice ?? null,
        isCorrect: ans?.isCorrect ?? false,
        isMarkedForReview: ans?.isMarkedForReview ?? false,
        timeSpentMs: ans?.timeSpentMs ?? 0,
        choices: choicesRows
          .filter((c) => c.questionId === r.question.id)
          .sort((a, b) => a.label.localeCompare(b.label)),
      };
    });

    const totalQuestions = items.length;
    const totalCorrect = items.filter((i) => i.isCorrect).length;
    const totalAnswered = items.filter((i) => i.selectedChoice !== null).length;
    const totalIncorrect = items.filter((i) => i.selectedChoice !== null && !i.isCorrect).length;
    const totalUnanswered = totalQuestions - totalAnswered;

    const sectionStats = (sec: 'reading-writing' | 'math') => {
      const secItems = items.filter((i) => i.section === sec);
      const corr = secItems.filter((i) => i.isCorrect).length;
      const answered = secItems.filter((i) => i.selectedChoice !== null).length;
      const domBuckets = new Map<string, { total: number; correct: number }>();
      for (const item of secItems) {
        const d = domBuckets.get(item.domainName) || { total: 0, correct: 0 };
        d.total += 1;
        if (item.isCorrect) d.correct += 1;
        domBuckets.set(item.domainName, d);
      }
      return {
        total: secItems.length,
        correct: corr,
        answered,
        accuracyPct: answered > 0 ? Math.round((corr / answered) * 100) : 0,
        domains: Array.from(domBuckets.entries()).map(([domainName, v]) => ({
          domainName,
          total: v.total,
          correct: v.correct,
          accuracyPct: Math.round((v.correct / v.total) * 100),
        })),
      };
    };

    const difficultyBreakdown = (['easy', 'medium', 'hard', 'boss'] as const)
      .map((diff) => {
        const dItems = items.filter((i) => i.difficulty === diff);
        const corr = dItems.filter((i) => i.isCorrect).length;
        return {
          difficulty: diff,
          total: dItems.length,
          correct: corr,
          accuracyPct: dItems.length > 0 ? Math.round((corr / dItems.length) * 100) : 0,
        };
      })
      .filter((b) => b.difficulty !== 'boss' || b.total > 0);

    const topicBuckets = new Map<string, { total: number; correct: number }>();
    for (const i of items) {
      const tb = topicBuckets.get(i.topicName) || { total: 0, correct: 0 };
      tb.total += 1;
      if (i.isCorrect) tb.correct += 1;
      topicBuckets.set(i.topicName, tb);
    }
    const topicPerformance = Array.from(topicBuckets.entries()).map(([topicName, v]) => ({
      topicName,
      total: v.total,
      correct: v.correct,
      accuracyPct: v.total > 0 ? Math.round((v.correct / v.total) * 100) : 0,
    }));
    const { weakestTopics, strongestTopics } = summarizeExamTopicInsights(topicPerformance);

    res.json({
      exam,
      attempt,
      scoreDisclaimer:
        'SatlyPrep Practice Estimate calculated from your raw module accuracy and adaptive Module 2 tier. This is not an official College Board scaled score.',
      summary: {
        totalQuestions,
        totalCorrect,
        totalIncorrect,
        totalUnanswered,
        timeUsedSec: attempt.totalTimeUsedSec,
        markedForReviewCount: items.filter((i) => i.isMarkedForReview).length,
      },
      sections: {
        readingWriting: {
          estimatedScore: attempt.rwEstimatedScore,
          module2Route: attempt.rwModule2Variant,
          ...sectionStats('reading-writing'),
        },
        math: {
          estimatedScore: attempt.mathEstimatedScore,
          module2Route: attempt.mathModule2Variant,
          ...sectionStats('math'),
        },
      },
      modules: sortModulesCanonical(
        takenModuleIds
          .map((id) => modMap.get(id))
          .filter((m): m is typeof examModules.$inferSelect => Boolean(m))
      ).map((m) => ({
        id: m.id,
        title: m.title,
        section: m.section,
        moduleNumber: m.moduleNumber,
        variant: m.variant,
        durationMinutes: m.durationMinutes,
        questionCount: items.filter((i) => i.moduleId === m.id).length,
      })),
      peerComparison: (await getPeerComparisonEnabled())
        ? await getPeerComparison(attempt)
        : null,
      difficultyBreakdown,
      weakestTopics,
      strongestTopics,
      items,
    });
  } catch (error) {
    console.error('Error in GET /api/exams/attempts/:attemptId/results:', error);
    res.status(500).json({ error: 'Failed to load exam results.' });
  }
});

export default router;
