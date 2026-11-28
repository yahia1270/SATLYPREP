import { Router } from 'express';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  surveyQuestions,
  surveyResponses,
  surveys,
  users,
} from '../../db/schema.ts';
import type {
  OnboardingSurveySummaryDTO,
  SurveyFullSummaryDTO,
  SurveyQuestionBriefDTO,
  SurveyQuestionType,
  SurveyResponseDetailDTO,
  SurveyTargetAudience,
  TargetUserSummaryDTO,
} from '../../lib/surveyTypes.ts';
import { normalizeTargetUserIds } from '../../lib/targeting.ts';
import { formatExamDateDisplay } from '../../lib/satDates.ts';
import { AuthRequest } from '../../middleware/auth.ts';

const router = Router();

const questionInputSchema = z.object({
  id: z.number().int().positive().optional(),
  questionText: z.string().trim().min(2, 'Each question needs a prompt.').max(600),
  questionType: z.enum([
    'single_choice',
    'multiple_choice',
    'short_text',
    'long_text',
    'rating',
    'number',
  ]),
  optionsJson: z.array(z.string().trim()).default([]),
  isRequired: z.boolean().default(true),
});

const surveyPayloadSchema = z.object({
  title: z.string().trim().min(2, 'Survey title is required.').max(160),
  description: z.string().trim().max(1000).default(''),
  targetAudience: z.enum(['students', 'all', 'specific_users']).default('students'),
  targetUserIds: z.array(z.number().int().positive()).max(5000).default([]),
  isActive: z.boolean().default(true),
  showAsPopup: z.boolean().default(true),
  allowEdit: z.boolean().default(false),
  questions: z.array(questionInputSchema).min(1, 'Add at least one survey question.').max(50),
});

async function resolveValidTargetUserIds(rawIds: number[]): Promise<number[]> {
  const uniqueIds = normalizeTargetUserIds(rawIds);
  if (uniqueIds.length === 0) return [];
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.id, uniqueIds));
  const validSet = new Set(rows.map((r) => r.id));
  return uniqueIds.filter((id) => validSet.has(id));
}

function toTargetUserSummaryMap(
  allUsers: Array<{
    id: number;
    memberNumber: number | null;
    displayName: string;
    email: string;
    role: string;
    isBanned: boolean;
  }>
): Map<number, TargetUserSummaryDTO & { isBanned: boolean }> {
  return new Map(
    allUsers.map((u) => [
      u.id,
      {
        id: u.id,
        memberNumber: u.memberNumber,
        displayName: u.displayName,
        email: u.email,
        role: u.role === 'admin' ? 'admin' : 'student',
        isBanned: u.isBanned,
      },
    ])
  );
}

function sanitizeQuestionOptions(
  type: SurveyQuestionType,
  rawOptions: string[]
): { ok: true; options: string[] } | { ok: false; error: string } {
  if (type === 'single_choice' || type === 'multiple_choice') {
    const cleaned = rawOptions.map((o) => o.trim()).filter((o) => o.length > 0);
    const deduped = Array.from(new Set(cleaned));
    if (deduped.length < 2) {
      return {
        ok: false,
        error: 'Choice questions require at least 2 distinct non-empty options.',
      };
    }
    return { ok: true, options: deduped };
  }
  return { ok: true, options: [] };
}

function formatAnswerValue(
  raw: unknown,
  type: SurveyQuestionType
): string {
  if (raw === null || raw === undefined) return '—';
  if (Array.isArray(raw)) {
    const cleaned = raw.map((v) => String(v).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned.join(', ') : '—';
  }
  if (type === 'rating') {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return '—';
    return `${n} / 5`;
  }
  const str = String(raw).trim();
  return str.length > 0 ? str : '—';
}

router.get('/', async (_req: AuthRequest, res) => {
  try {
    const allSurveys = await db
      .select()
      .from(surveys)
      .orderBy(desc(surveys.createdAt), desc(surveys.id));

    const allQuestions = await db
      .select()
      .from(surveyQuestions)
      .orderBy(asc(surveyQuestions.sortOrder), asc(surveyQuestions.id));

    const allResponses = await db
      .select({
        surveyId: surveyResponses.surveyId,
      })
      .from(surveyResponses);

    const allUsers = await db
      .select({
        id: users.id,
        memberNumber: users.memberNumber,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
        isBanned: users.isBanned,
      })
      .from(users);

    const activeUsers = allUsers.filter((u) => !u.isBanned);
    const studentEligibleCount = activeUsers.filter((u) => u.role === 'student').length;
    const allEligibleCount = activeUsers.length;
    const userMap = toTargetUserSummaryMap(allUsers);

    const responseCounts = new Map<number, number>();
    for (const r of allResponses) {
      responseCounts.set(r.surveyId, (responseCounts.get(r.surveyId) ?? 0) + 1);
    }

    res.json({
      surveys: allSurveys.map((s) => {
        const qs = allQuestions.filter((q) => q.surveyId === s.id);
        const targetIds = normalizeTargetUserIds(s.targetUserIdsJson);
        const targetUsers = targetIds
          .map((uid) => userMap.get(uid))
          .filter((u): u is TargetUserSummaryDTO & { isBanned: boolean } => Boolean(u))
          .map(({ isBanned: _ignored, ...rest }) => rest);
        const eligibleCount =
          s.targetAudience === 'specific_users'
            ? targetIds.filter((uid) => {
                const u = userMap.get(uid);
                return u && !u.isBanned;
              }).length
            : s.targetAudience === 'all'
            ? allEligibleCount
            : studentEligibleCount;
        return {
          ...s,
          targetAudience: (s.targetAudience || 'students') as SurveyTargetAudience,
          targetUserIds: targetIds,
          targetUsers,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
          questionCount: qs.length,
          responseCount: responseCounts.get(s.id) ?? 0,
          eligibleCount,
          questions: qs,
        };
      }),
    });
  } catch (error) {
    console.error('Error in GET /api/admin/surveys:', error);
    res.status(500).json({ error: 'Failed to load surveys.' });
  }
});

router.get('/onboarding/summary', async (_req: AuthRequest, res) => {
  try {
    const allUsers = await db
      .select()
      .from(users)
      .orderBy(asc(users.memberNumber), asc(users.createdAt), asc(users.id));

    const activeUsers = allUsers.filter((u) => !u.isBanned);
    const students = activeUsers.filter((u) => u.role === 'student');
    const completedUsers = activeUsers.filter((u) => u.onboardingCompleted);

    const avg = (nums: number[]): number | null => {
      if (nums.length === 0) return null;
      return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
    };

    const targetScores = completedUsers.map((u) => u.targetScore).filter((n) => n > 0);
    const prevScores = completedUsers
      .map((u) => u.previousScore)
      .filter((n): n is number => typeof n === 'number' && n > 0);
    const weeklyHours = completedUsers
      .map((u) => u.weeklyStudyHours)
      .filter((n): n is number => typeof n === 'number' && n > 0);
    const dailyGoals = completedUsers.map((u) => u.dailyQuestionGoal).filter((n) => n > 0);

    const countBreakdownWithEmails = (
      getLabel: (u: typeof completedUsers[number]) => string,
      denom: number
    ) => {
      const buckets = new Map<string, string[]>();
      for (const u of completedUsers) {
        const lbl = getLabel(u);
        const list = buckets.get(lbl) ?? [];
        list.push(u.email);
        buckets.set(lbl, list);
      }
      return Array.from(buckets.entries())
        .map(([label, emails]) => ({
          label,
          count: emails.length,
          pct: denom > 0 ? Math.round((emails.length / denom) * 100) : 0,
          emails,
        }))
        .sort((a, b) => b.count - a.count);
    };

    const denom = completedUsers.length;
    const examBreakdowns = countBreakdownWithEmails(
      (u) => formatExamDateDisplay(u.examDate) || 'Undecided / Not Registered',
      denom
    );
    const gradeBreakdowns = countBreakdownWithEmails(
      (u) => u.gradeLevel || 'Unspecified',
      denom
    );
    const focusBreakdowns = countBreakdownWithEmails((u) => {
      if (u.focusSection === 'reading-writing') return 'Reading & Writing';
      if (u.focusSection === 'math') return 'Math';
      if (u.focusSection === 'balanced') return 'Balanced (Both Sections)';
      return 'Unspecified';
    }, denom);
    const scoreBandBreakdowns = countBreakdownWithEmails((u) => {
      const s = u.targetScore;
      if (s >= 1500) return '1500–1600';
      if (s >= 1400) return '1400–1490';
      if (s >= 1200) return '1200–1390';
      return '400–1190';
    }, denom);

    const payload: OnboardingSurveySummaryDTO = {
      stats: {
        totalUsers: activeUsers.length,
        studentCount: students.length,
        completedCount: completedUsers.length,
        pendingCount: Math.max(0, activeUsers.length - completedUsers.length),
        completionRatePct:
          activeUsers.length > 0
            ? Math.round((completedUsers.length / activeUsers.length) * 100)
            : 0,
        avgTargetScore: avg(targetScores),
        avgPreviousScore: avg(prevScores),
        avgWeeklyHours: avg(weeklyHours),
        avgDailyGoal: avg(dailyGoals),
      },
      breakdowns: {
        examDates: examBreakdowns,
        gradeLevels: gradeBreakdowns,
        focusSections: focusBreakdowns,
        scoreBands: scoreBandBreakdowns,
      },
      respondents: activeUsers.map((u, idx) => ({
        userId: u.id,
        memberNumber: u.memberNumber ?? idx + 1,
        displayName: u.displayName,
        email: u.email,
        role: u.role === 'admin' ? 'admin' : 'student',
        onboardingCompleted: u.onboardingCompleted,
        onboardingCompletedAt: u.onboardingCompletedAt
          ? u.onboardingCompletedAt.toISOString()
          : null,
        examDate: u.examDate,
        targetScore: u.targetScore,
        previousScore: u.previousScore,
        gradeLevel: u.gradeLevel,
        focusSection: u.focusSection,
        dailyQuestionGoal: u.dailyQuestionGoal,
        weeklyStudyHours: u.weeklyStudyHours,
        studyGoal: u.studyGoal,
      })),
    };

    res.json(payload);
  } catch (error) {
    console.error('Error in GET /api/admin/surveys/onboarding/summary:', error);
    res.status(500).json({ error: 'Failed to load onboarding survey summary.' });
  }
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    const parsed = surveyPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid survey payload.',
      });
    }

    const d = parsed.data;
    let resolvedTargetIds: number[] = [];
    if (d.targetAudience === 'specific_users') {
      resolvedTargetIds = await resolveValidTargetUserIds(d.targetUserIds);
      if (resolvedTargetIds.length === 0) {
        return res.status(400).json({
          error: 'Select at least one valid user for a user-specific survey.',
        });
      }
    }

    const cleanedQuestions: Array<{
      questionText: string;
      questionType: SurveyQuestionType;
      optionsJson: string[];
      isRequired: boolean;
    }> = [];

    for (const q of d.questions) {
      const optCheck = sanitizeQuestionOptions(q.questionType, q.optionsJson);
      if (!optCheck.ok) {
        return res.status(400).json({ error: `${q.questionText}: ${optCheck.error}` });
      }
      cleanedQuestions.push({
        questionText: q.questionText,
        questionType: q.questionType,
        optionsJson: optCheck.options,
        isRequired: q.isRequired,
      });
    }

    const [created] = await db
      .insert(surveys)
      .values({
        title: d.title,
        description: d.description,
        targetAudience: d.targetAudience,
        targetUserIdsJson: resolvedTargetIds,
        isActive: d.isActive,
        showAsPopup: d.showAsPopup,
        allowEdit: d.allowEdit,
        createdByUserId: req.dbUser?.id ?? null,
      })
      .returning();

    const insertedQuestions = [];
    for (let i = 0; i < cleanedQuestions.length; i++) {
      const cq = cleanedQuestions[i];
      const [insertedQ] = await db
        .insert(surveyQuestions)
        .values({
          surveyId: created.id,
          sortOrder: i + 1,
          questionText: cq.questionText,
          questionType: cq.questionType,
          optionsJson: cq.optionsJson,
          isRequired: cq.isRequired,
        })
        .returning();
      insertedQuestions.push(insertedQ);
    }

    res.json({
      survey: {
        ...created,
        targetUserIds: resolvedTargetIds,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        questions: insertedQuestions,
      },
    });
  } catch (error) {
    console.error('Error in POST /api/admin/surveys:', error);
    res.status(500).json({ error: 'Failed to create survey.' });
  }
});

router.patch('/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid survey ID.' });
    }

    const [existing] = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Survey not found.' });
    }

    const patchSchema = surveyPayloadSchema.partial();
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid survey update.',
      });
    }

    const { questions: incomingQuestions, targetUserIds: incomingTargetUserIds, ...metaUpdates } =
      parsed.data;

    const nextAudience = metaUpdates.targetAudience ?? existing.targetAudience;
    let nextTargetUserIds = normalizeTargetUserIds(existing.targetUserIdsJson);
    if (nextAudience !== 'specific_users') {
      nextTargetUserIds = [];
    } else if (incomingTargetUserIds !== undefined) {
      nextTargetUserIds = await resolveValidTargetUserIds(incomingTargetUserIds);
      if (nextTargetUserIds.length === 0) {
        return res.status(400).json({
          error: 'Select at least one valid user for a user-specific survey.',
        });
      }
    } else if (nextTargetUserIds.length === 0) {
      return res.status(400).json({
        error: 'Select at least one valid user for a user-specific survey.',
      });
    }

    if (incomingQuestions) {
      for (const q of incomingQuestions) {
        const optCheck = sanitizeQuestionOptions(q.questionType, q.optionsJson);
        if (!optCheck.ok) {
          return res.status(400).json({ error: `${q.questionText}: ${optCheck.error}` });
        }
      }
    }

    const [updated] = await db
      .update(surveys)
      .set({
        ...metaUpdates,
        targetUserIdsJson: nextTargetUserIds,
        updatedAt: new Date(),
      })
      .where(eq(surveys.id, id))
      .returning();

    if (incomingQuestions) {
      const existingQs = await db
        .select()
        .from(surveyQuestions)
        .where(eq(surveyQuestions.surveyId, id));
      const existingIds = new Set(existingQs.map((q) => q.id));
      const keptIds = new Set<number>();

      for (let i = 0; i < incomingQuestions.length; i++) {
        const q = incomingQuestions[i];
        const optCheck = sanitizeQuestionOptions(q.questionType, q.optionsJson);
        const optionsJson = optCheck.ok ? optCheck.options : [];
        if (q.id && existingIds.has(q.id)) {
          keptIds.add(q.id);
          await db
            .update(surveyQuestions)
            .set({
              sortOrder: i + 1,
              questionText: q.questionText,
              questionType: q.questionType,
              optionsJson,
              isRequired: q.isRequired,
            })
            .where(eq(surveyQuestions.id, q.id));
        } else {
          const [inserted] = await db
            .insert(surveyQuestions)
            .values({
              surveyId: id,
              sortOrder: i + 1,
              questionText: q.questionText,
              questionType: q.questionType,
              optionsJson,
              isRequired: q.isRequired,
            })
            .returning();
          keptIds.add(inserted.id);
        }
      }

      const toDeleteIds = existingQs.map((q) => q.id).filter((qid) => !keptIds.has(qid));
      if (toDeleteIds.length > 0) {
        await db.delete(surveyQuestions).where(inArray(surveyQuestions.id, toDeleteIds));
      }
    }

    const finalQuestions = await db
      .select()
      .from(surveyQuestions)
      .where(eq(surveyQuestions.surveyId, id))
      .orderBy(asc(surveyQuestions.sortOrder), asc(surveyQuestions.id));

    res.json({
      survey: {
        ...updated,
        targetUserIds: normalizeTargetUserIds(updated.targetUserIdsJson),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        questions: finalQuestions,
      },
    });
  } catch (error) {
    console.error('Error in PATCH /api/admin/surveys/:id:', error);
    res.status(500).json({ error: 'Failed to update survey.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid survey ID.' });
    }
    await db.delete(surveys).where(eq(surveys.id, id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Error in DELETE /api/admin/surveys/:id:', error);
    res.status(500).json({ error: 'Failed to delete survey.' });
  }
});

router.get('/:id/summary', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid survey ID.' });
    }

    const [survey] = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
    if (!survey) {
      return res.status(404).json({ error: 'Survey not found.' });
    }

    const qs = await db
      .select()
      .from(surveyQuestions)
      .where(eq(surveyQuestions.surveyId, id))
      .orderBy(asc(surveyQuestions.sortOrder), asc(surveyQuestions.id));

    const respRows = await db
      .select({
        response: surveyResponses,
        user: users,
      })
      .from(surveyResponses)
      .innerJoin(users, eq(surveyResponses.userId, users.id))
      .where(eq(surveyResponses.surveyId, id))
      .orderBy(desc(surveyResponses.submittedAt), desc(surveyResponses.id));

    const allUsers = await db
      .select({
        id: users.id,
        memberNumber: users.memberNumber,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
        isBanned: users.isBanned,
      })
      .from(users);
    const activeUsers = allUsers.filter((u) => !u.isBanned);
    const userMap = toTargetUserSummaryMap(allUsers);
    const targetIds = normalizeTargetUserIds(survey.targetUserIdsJson);
    const targetUsers = targetIds
      .map((uid) => userMap.get(uid))
      .filter((u): u is TargetUserSummaryDTO & { isBanned: boolean } => Boolean(u))
      .map(({ isBanned: _ignored, ...rest }) => rest);
    const eligibleUsersCount =
      survey.targetAudience === 'specific_users'
        ? targetIds.filter((uid) => {
            const u = userMap.get(uid);
            return u && !u.isBanned;
          }).length
        : survey.targetAudience === 'all'
        ? activeUsers.length
        : activeUsers.filter((u) => u.role === 'student').length;

    const totalResponses = respRows.length;
    const responseRatePct =
      eligibleUsersCount > 0
        ? Math.min(100, Math.round((totalResponses / eligibleUsersCount) * 100))
        : 0;

    const questionBriefs: SurveyQuestionBriefDTO[] = qs.map((q) => {
      const qKey = String(q.id);
      const qType = q.questionType as SurveyQuestionType;
      let answeredCount = 0;

      const rawValues: Array<{
        raw: unknown;
        user: typeof users.$inferSelect;
        submittedAt: Date;
      }> = [];

      for (const row of respRows) {
        const answers = (row.response.answersJson || {}) as Record<string, unknown>;
        const val = answers[qKey];
        const hasVal = Array.isArray(val)
          ? val.length > 0
          : val !== null && val !== undefined && String(val).trim() !== '';
        if (hasVal) {
          answeredCount += 1;
          rawValues.push({ raw: val, user: row.user, submittedAt: row.response.submittedAt });
        }
      }

      const skippedCount = Math.max(0, totalResponses - answeredCount);
      const brief: SurveyQuestionBriefDTO = {
        questionId: q.id,
        sortOrder: q.sortOrder,
        questionText: q.questionText,
        questionType: qType,
        isRequired: q.isRequired,
        options: Array.isArray(q.optionsJson) ? q.optionsJson : [],
        answeredCount,
        skippedCount,
      };

      if (qType === 'single_choice' || qType === 'multiple_choice') {
        const optionEmails = new Map<string, string[]>();
        for (const opt of brief.options) {
          optionEmails.set(opt, []);
        }
        for (const item of rawValues) {
          if (Array.isArray(item.raw)) {
            for (const v of item.raw) {
              const s = String(v).trim();
              if (s) {
                const list = optionEmails.get(s) ?? [];
                list.push(item.user.email);
                optionEmails.set(s, list);
              }
            }
          } else {
            const s = String(item.raw).trim();
            if (s) {
              const list = optionEmails.get(s) ?? [];
              list.push(item.user.email);
              optionEmails.set(s, list);
            }
          }
        }
        const optionStats = Array.from(optionEmails.entries()).map(([option, emails]) => ({
          option,
          count: emails.length,
          pct: answeredCount > 0 ? Math.round((emails.length / answeredCount) * 100) : 0,
          emails,
        }));
        const sorted = [...optionStats].sort((a, b) => b.count - a.count);
        brief.optionStats = optionStats;
        brief.topOption = sorted[0] && sorted[0].count > 0 ? sorted[0].option : null;
      } else if (qType === 'rating') {
        const ratingPairs = rawValues
          .map((v) => ({
            num: Number(v.raw),
            email: v.user.email,
          }))
          .filter((p) => Number.isFinite(p.num) && p.num >= 1 && p.num <= 5);
        const nums = ratingPairs.map((p) => p.num);
        const distEmails = new Map<number, string[]>([
          [1, []],
          [2, []],
          [3, []],
          [4, []],
          [5, []],
        ]);
        for (const pair of ratingPairs) {
          const rounded = Math.min(5, Math.max(1, Math.round(pair.num)));
          const list = distEmails.get(rounded) ?? [];
          list.push(pair.email);
          distEmails.set(rounded, list);
        }
        brief.ratingStats = {
          average:
            nums.length > 0
              ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100
              : null,
          min: nums.length > 0 ? Math.min(...nums) : null,
          max: nums.length > 0 ? Math.max(...nums) : null,
          distribution: [5, 4, 3, 2, 1].map((rating) => {
            const emails = distEmails.get(rating) ?? [];
            return {
              rating,
              count: emails.length,
              pct: nums.length > 0 ? Math.round((emails.length / nums.length) * 100) : 0,
              emails,
            };
          }),
        };
      } else if (qType === 'number') {
        const numPairs = rawValues
          .map((v) => ({
            value: Number(v.raw),
            email: v.user.email,
            displayName: v.user.displayName,
          }))
          .filter((p) => Number.isFinite(p.value));
        const nums = numPairs.map((p) => p.value).sort((a, b) => a - b);
        const mid = Math.floor(nums.length / 2);
        const median =
          nums.length === 0
            ? null
            : nums.length % 2 !== 0
            ? nums[mid]
            : Math.round(((nums[mid - 1] + nums[mid]) / 2) * 100) / 100;
        brief.numberStats = {
          average:
            nums.length > 0
              ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100
              : null,
          median,
          min: nums.length > 0 ? nums[0] : null,
          max: nums.length > 0 ? nums[nums.length - 1] : null,
          entries: numPairs,
        };
      } else {
        brief.textHighlights = rawValues.map((v) => ({
          userId: v.user.id,
          displayName: v.user.displayName,
          email: v.user.email,
          text: String(v.raw).trim(),
          submittedAt: v.submittedAt.toISOString(),
        }));
      }

      return brief;
    });

    const responses: SurveyResponseDetailDTO[] = respRows.map((row) => {
      const answersMap = (row.response.answersJson || {}) as Record<
        string,
        string | string[] | number
      >;
      return {
        id: row.response.id,
        surveyId: row.response.surveyId,
        userId: row.user.id,
        memberNumber: row.user.memberNumber,
        displayName: row.user.displayName,
        email: row.user.email,
        role: row.user.role === 'admin' ? 'admin' : 'student',
        gradeLevel: row.user.gradeLevel,
        examDate: row.user.examDate,
        targetScore: row.user.targetScore,
        submittedAt: row.response.submittedAt.toISOString(),
        updatedAt: row.response.updatedAt.toISOString(),
        answersJson: answersMap,
        formattedAnswers: qs.map((q) => {
          const rawVal = answersMap[String(q.id)] ?? null;
          return {
            questionId: q.id,
            questionText: q.questionText,
            questionType: q.questionType as SurveyQuestionType,
            displayValue: formatAnswerValue(rawVal, q.questionType as SurveyQuestionType),
            rawValue: rawVal,
          };
        }),
      };
    });

    const summary: SurveyFullSummaryDTO = {
      survey: {
        ...survey,
        targetAudience: (survey.targetAudience === 'all'
          ? 'all'
          : survey.targetAudience === 'specific_users'
          ? 'specific_users'
          : 'students') as SurveyTargetAudience,
        targetUserIds: targetIds,
        targetUsers,
        createdAt: survey.createdAt.toISOString(),
        updatedAt: survey.updatedAt.toISOString(),
        questionCount: qs.length,
        responseCount: totalResponses,
        eligibleCount: eligibleUsersCount,
        questions: qs.map((q) => ({
          ...q,
          questionType: q.questionType as SurveyQuestionType,
          optionsJson: Array.isArray(q.optionsJson) ? q.optionsJson : [],
        })),
      },
      stats: {
        totalResponses,
        eligibleUsersCount,
        responseRatePct,
        lastSubmittedAt: respRows[0] ? respRows[0].response.submittedAt.toISOString() : null,
      },
      questionBriefs,
      responses,
    };

    res.json(summary);
  } catch (error) {
    console.error('Error in GET /api/admin/surveys/:id/summary:', error);
    res.status(500).json({ error: 'Failed to load survey brief & responses.' });
  }
});

export default router;
