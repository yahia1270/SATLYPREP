import { and, count, desc, eq, gt, gte, inArray, isNotNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { isPlausibleSolveTime } from './answerTiming.ts';
import {
  bookmarks,
  domains,
  examAttempts,
  practiceSessions,
  questionAttempts,
  questions,
  rushSessions,
  rushSettings,
  subjects,
  subscriptions,
  topics,
  users,
} from '../../db/schema.ts';

export function computeSubscriptionEntitlement(sub: {
  plan?: string | null;
  status?: string | null;
  currentPeriodEnd?: Date | string | null;
  gracePeriodEndsAt?: Date | string | null;
}): { isPremium: boolean; inGracePeriod: boolean } {
  const nowMs = Date.now();
  if (sub.plan !== 'premium') {
    return { isPremium: false, inGracePeriod: false };
  }
  if (sub.status === 'active' || sub.status === 'trialing') {
    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() <= nowMs) {
      return { isPremium: false, inGracePeriod: false };
    }
    return { isPremium: true, inGracePeriod: false };
  }
  if (
    sub.status === 'past_due' &&
    sub.gracePeriodEndsAt &&
    new Date(sub.gracePeriodEndsAt).getTime() > nowMs
  ) {
    return { isPremium: true, inGracePeriod: true };
  }
  return { isPremium: false, inGracePeriod: false };
}

export async function expireStaleSubscriptions(): Promise<void> {
  const now = new Date();
  // Subscriptions scheduled for cancellation transition to 'canceled' at period end
  await db
    .update(subscriptions)
    .set({
      plan: 'free',
      status: 'canceled',
      autoRenew: false,
      cancelAtPeriodEnd: false,
      gracePeriodEndsAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(subscriptions.plan, 'premium'),
        eq(subscriptions.cancelAtPeriodEnd, true),
        isNotNull(subscriptions.currentPeriodEnd),
        lte(subscriptions.currentPeriodEnd, now)
      )
    );

  // Naturally elapsed active/trialing subscriptions transition to 'expired'
  await db
    .update(subscriptions)
    .set({
      plan: 'free',
      status: 'expired',
      autoRenew: false,
      cancelAtPeriodEnd: false,
      gracePeriodEndsAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(subscriptions.plan, 'premium'),
        inArray(subscriptions.status, ['active', 'trialing']),
        isNotNull(subscriptions.currentPeriodEnd),
        lte(subscriptions.currentPeriodEnd, now)
      )
    );

  // Past-due recurring subscriptions whose grace period has elapsed transition to 'suspended' and revoke access
  await db
    .update(subscriptions)
    .set({
      plan: 'free',
      status: 'suspended',
      autoRenew: false,
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .where(
      and(
        eq(subscriptions.plan, 'premium'),
        eq(subscriptions.status, 'past_due'),
        or(
          sql`${subscriptions.gracePeriodEndsAt} IS NULL`,
          lte(subscriptions.gracePeriodEndsAt, now)
        )
      )
    );

  // Normalize any other non-entitled premium status rows (e.g. refunded/canceled/expired/suspended) back to free
  await db
    .update(subscriptions)
    .set({
      plan: 'free',
      autoRenew: false,
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .where(
      and(
        eq(subscriptions.plan, 'premium'),
        inArray(subscriptions.status, ['refunded', 'canceled', 'expired', 'suspended'])
      )
    );
}

export async function getEffectiveSubscription(userId: number) {
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);

  if (!sub) {
    return {
      userId,
      plan: 'free',
      planId: 'free',
      billingType: 'one_time',
      status: 'active',
      provider: 'free',
      autoRenew: false,
      startsAt: null,
      expiresAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelledAt: null,
      gracePeriodEndsAt: null,
      paymobSubscriptionId: null,
      paymobPlanId: null,
      inGracePeriod: false,
    };
  }

  const now = new Date();
  const nowMs = now.getTime();
  let effective = sub;

  if (effective.plan === 'premium') {
    if (effective.status === 'past_due') {
      const graceValid =
        Boolean(effective.gracePeriodEndsAt) &&
        new Date(effective.gracePeriodEndsAt!).getTime() > nowMs;
      if (!graceValid) {
        const [suspended] = await db
          .update(subscriptions)
          .set({
            plan: 'free',
            status: 'suspended',
            autoRenew: false,
            cancelAtPeriodEnd: false,
            updatedAt: now,
          })
          .where(eq(subscriptions.userId, userId))
          .returning();
        effective = suspended || {
          ...effective,
          plan: 'free',
          status: 'suspended',
          autoRenew: false,
          cancelAtPeriodEnd: false,
        };
      }
    } else if (effective.status !== 'active' && effective.status !== 'trialing') {
      const [normalized] = await db
        .update(subscriptions)
        .set({
          plan: 'free',
          autoRenew: false,
          cancelAtPeriodEnd: false,
          updatedAt: now,
        })
        .where(eq(subscriptions.userId, userId))
        .returning();
      effective = normalized || {
        ...effective,
        plan: 'free',
        autoRenew: false,
        cancelAtPeriodEnd: false,
      };
    } else if (
      effective.currentPeriodEnd &&
      new Date(effective.currentPeriodEnd).getTime() <= nowMs
    ) {
      const nextStatus = effective.cancelAtPeriodEnd ? 'canceled' : 'expired';
      const [expired] = await db
        .update(subscriptions)
        .set({
          plan: 'free',
          status: nextStatus,
          autoRenew: false,
          cancelAtPeriodEnd: false,
          updatedAt: now,
        })
        .where(eq(subscriptions.userId, userId))
        .returning();
      effective = expired || {
        ...effective,
        plan: 'free',
        status: nextStatus,
        autoRenew: false,
        cancelAtPeriodEnd: false,
      };
    }
  }

  const { inGracePeriod } = computeSubscriptionEntitlement(effective);

  return {
    ...effective,
    planId: effective.planId || (effective.plan === 'premium' ? effective.provider : 'free'),
    billingType: effective.billingType || 'one_time',
    startsAt: effective.currentPeriodStart,
    expiresAt: effective.currentPeriodEnd,
    inGracePeriod,
  };
}

export async function isUserPremium(userId: number): Promise<boolean> {
  const sub = await getEffectiveSubscription(userId);
  return computeSubscriptionEntitlement(sub).isPremium;
}

/**
 * Question ids a user has been *served* today (UTC) through Question Bank practice sessions,
 * plus any they answered today. Used so free users can't read unlimited question text by
 * starting sessions without answering. Daily-challenge sessions are excluded: those two
 * questions are public on the homepage anyway.
 */
export async function getQuestionIdsServedToday(userId: number): Promise<Set<number>> {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [sessionRows, attemptRows] = await Promise.all([
    db
      .select({ mode: practiceSessions.mode, questionIdsJson: practiceSessions.questionIdsJson })
      .from(practiceSessions)
      .where(and(eq(practiceSessions.userId, userId), gte(practiceSessions.startedAt, startOfDay))),
    db
      .select({ questionId: questionAttempts.questionId })
      .from(questionAttempts)
      .where(
        and(
          eq(questionAttempts.userId, userId),
          eq(questionAttempts.sourceMode, 'question_bank'),
          gte(questionAttempts.createdAt, startOfDay)
        )
      ),
  ]);

  const served = new Set<number>();
  for (const row of sessionRows) {
    if (row.mode === 'daily') continue;
    if (Array.isArray(row.questionIdsJson)) {
      for (const id of row.questionIdsJson) {
        const n = Number(id);
        if (Number.isInteger(n) && n > 0) served.add(n);
      }
    }
  }
  for (const row of attemptRows) served.add(row.questionId);
  return served;
}

export async function getUserDailyUsage(userId: number) {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [{ value: dailyQuestions }] = await db
    .select({ value: count() })
    .from(questionAttempts)
    .where(
      and(
        eq(questionAttempts.userId, userId),
        eq(questionAttempts.sourceMode, 'question_bank'),
        gte(questionAttempts.createdAt, startOfDay)
      )
    );

  const [{ value: dailyRush }] = await db
    .select({ value: count() })
    .from(rushSessions)
    .where(
      and(
        eq(rushSessions.userId, userId),
        gte(rushSessions.startedAt, startOfDay),
        or(eq(rushSessions.status, 'completed'), gt(rushSessions.totalAttempted, 0))
      )
    );

  const [{ value: bookmarkCount }] = await db
    .select({ value: count() })
    .from(bookmarks)
    .where(eq(bookmarks.userId, userId));

  const [[userRow], [settings]] = await Promise.all([
    db
      .select({
        customDailyQuestionLimit: users.customDailyQuestionLimit,
        customDailyRushLimit: users.customDailyRushLimit,
        customBookmarkLimit: users.customBookmarkLimit,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db.select().from(rushSettings).limit(1),
  ]);

  return {
    dailyQuestionAttempts: Number(dailyQuestions),
    dailyQuestionLimit:
      userRow?.customDailyQuestionLimit ?? settings?.freeDailyQuestionLimit ?? 25,
    dailyRushSessions: Number(dailyRush),
    dailyRushLimit: userRow?.customDailyRushLimit ?? settings?.freeDailyLimit ?? 3,
    bookmarkCount: Number(bookmarkCount),
    bookmarkLimit: userRow?.customBookmarkLimit ?? settings?.freeBookmarkLimit ?? 15,
  };
}

export async function computeStudyStreak(userId: number): Promise<number> {
  const rows = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${questionAttempts.createdAt} AT TIME ZONE 'UTC'), 'YYYY-MM-DD')`,
    })
    .from(questionAttempts)
    .where(eq(questionAttempts.userId, userId))
    .groupBy(sql`date_trunc('day', ${questionAttempts.createdAt} AT TIME ZONE 'UTC')`)
    .orderBy(desc(sql`date_trunc('day', ${questionAttempts.createdAt} AT TIME ZONE 'UTC')`));

  if (rows.length === 0) return 0;

  const daySet = new Set(rows.map((r) => r.day));
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const yesterday = new Date(now);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  let cursor: Date;
  if (daySet.has(todayStr)) {
    cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  } else if (daySet.has(yesterdayStr)) {
    cursor = new Date(Date.UTC(yesterday.getUTCFullYear(), yesterday.getUTCMonth(), yesterday.getUTCDate()));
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

export async function getUserFullAnalytics(userId: number | null, subjectFilterSlug?: string) {
  const allSubjects = await db.select().from(subjects);
  const allDomains = await db.select().from(domains);
  const allTopics = await db.select().from(topics);
  const publishedQuestions = await db
    .select({
      id: questions.id,
      subjectId: questions.subjectId,
      domainId: questions.domainId,
      topicId: questions.topicId,
      difficulty: questions.difficulty,
    })
    .from(questions)
    .where(and(eq(questions.isPublished, true), eq(questions.approvalStatus, 'approved')));

  const subjectBySlug = new Map(allSubjects.map((s) => [s.slug, s]));
  const targetSubject = subjectFilterSlug ? subjectBySlug.get(subjectFilterSlug) : undefined;

  const scopedQuestions = targetSubject
    ? publishedQuestions.filter((q) => q.subjectId === targetSubject.id)
    : publishedQuestions;

  const scopedQIds = new Set(scopedQuestions.map((q) => q.id));

  if (!userId) {
    return {
      totalAttempted: 0,
      uniqueCompleted: 0,
      totalAvailable: scopedQuestions.length,
      completionPct: 0,
      correctCount: 0,
      incorrectCount: 0,
      overallAccuracy: null as number | null,
      mathAccuracy: null as number | null,
      rwAccuracy: null as number | null,
      savedQuestions: 0,
      rushSessionsCompleted: 0,
      fullTestsCompleted: 0,
      avgSolvingTimeSec: null as number | null,
      studyStreak: 0,
      subjectSummaries: allSubjects.map((s) => ({
        slug: s.slug,
        name: s.name,
        totalQuestions: publishedQuestions.filter((q) => q.subjectId === s.id).length,
        uniqueSolved: 0,
        completionPct: 0,
        accuracyPct: null as number | null,
      })),
      domainBreakdown: [],
      topicBreakdown: [],
      difficultyBreakdown: [],
      dailyHistory: [],
      recentActivity: [],
    };
  }

  const attempts = await db
    .select({
      id: questionAttempts.id,
      questionId: questionAttempts.questionId,
      isCorrect: questionAttempts.isCorrect,
      timeSpentMs: questionAttempts.timeSpentMs,
      sourceMode: questionAttempts.sourceMode,
      createdAt: questionAttempts.createdAt,
    })
    .from(questionAttempts)
    .where(eq(questionAttempts.userId, userId))
    .orderBy(desc(questionAttempts.createdAt));

  const [{ value: savedCount }] = await db
    .select({ value: count() })
    .from(bookmarks)
    .where(eq(bookmarks.userId, userId));

  const completedRush = await db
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
    .orderBy(desc(rushSessions.completedAt));

  const completedExams = await db
    .select()
    .from(examAttempts)
    .where(and(eq(examAttempts.userId, userId), eq(examAttempts.status, 'completed')))
    .orderBy(desc(examAttempts.completedAt));

  const recentPractice = await db
    .select()
    .from(practiceSessions)
    .where(eq(practiceSessions.userId, userId))
    .orderBy(desc(practiceSessions.startedAt))
    .limit(5);

  const qMetaMap = new Map(publishedQuestions.map((q) => [q.id, q]));

  // Filter attempts to target subject if provided
  const scopedAttempts = targetSubject
    ? attempts.filter((a) => scopedQIds.has(a.questionId))
    : attempts;

  const uniqueSolvedSet = new Set(
    scopedAttempts.filter((a) => scopedQIds.has(a.questionId)).map((a) => a.questionId)
  );
  const totalAttempted = scopedAttempts.length;
  const correctCount = scopedAttempts.filter((a) => a.isCorrect).length;
  const incorrectCount = totalAttempted - correctCount;
  const overallAccuracy =
    totalAttempted > 0 ? Math.round((correctCount / totalAttempted) * 100) : null;

  const timedAttempts = scopedAttempts.filter((a) => isPlausibleSolveTime(a.timeSpentMs));
  const avgSolvingTimeSec =
    timedAttempts.length > 0
      ? Math.round(
          timedAttempts.reduce((acc, a) => acc + a.timeSpentMs, 0) /
            timedAttempts.length /
            1000
        )
      : null;

  const mathSubj = subjectBySlug.get('math');
  const rwSubj = subjectBySlug.get('reading-writing');

  const calcSubjectStats = (subjId: number | undefined) => {
    if (!subjId) return { totalQuestions: 0, uniqueSolved: 0, completionPct: 0, accuracyPct: null };
    const qs = publishedQuestions.filter((q) => q.subjectId === subjId);
    const qIds = new Set(qs.map((q) => q.id));
    const subAttempts = attempts.filter((a) => qIds.has(a.questionId));
    const uniq = new Set(subAttempts.map((a) => a.questionId));
    const corr = subAttempts.filter((a) => a.isCorrect).length;
    return {
      totalQuestions: qs.length,
      uniqueSolved: uniq.size,
      completionPct: qs.length > 0 ? Math.round((uniq.size / qs.length) * 100) : 0,
      accuracyPct: subAttempts.length > 0 ? Math.round((corr / subAttempts.length) * 100) : null,
    };
  };

  const mathStats = calcSubjectStats(mathSubj?.id);
  const rwStats = calcSubjectStats(rwSubj?.id);

  // Domain breakdown
  const filteredDomains = targetSubject
    ? allDomains.filter((d) => d.subjectId === targetSubject.id)
    : allDomains;

  const domainBreakdown = filteredDomains.map((d) => {
    const dQs = publishedQuestions.filter((q) => q.domainId === d.id);
    const dIds = new Set(dQs.map((q) => q.id));
    const dAttempts = attempts.filter((a) => dIds.has(a.questionId));
    const dUniq = new Set(dAttempts.map((a) => a.questionId));
    const dCorr = dAttempts.filter((a) => a.isCorrect).length;
    return {
      domainId: d.id,
      domainName: d.name,
      subjectId: d.subjectId,
      totalQuestions: dQs.length,
      uniqueSolved: dUniq.size,
      completionPct: dQs.length > 0 ? Math.round((dUniq.size / dQs.length) * 100) : 0,
      attempts: dAttempts.length,
      accuracyPct: dAttempts.length > 0 ? Math.round((dCorr / dAttempts.length) * 100) : null,
    };
  });

  // Topic breakdown
  const filteredTopics = targetSubject
    ? allTopics.filter((t) => t.subjectId === targetSubject.id)
    : allTopics;

  const topicBreakdown = filteredTopics.map((t) => {
    const tQs = publishedQuestions.filter((q) => q.topicId === t.id);
    const tIds = new Set(tQs.map((q) => q.id));
    const tAttempts = attempts.filter((a) => tIds.has(a.questionId));
    const tUniq = new Set(tAttempts.map((a) => a.questionId));
    const tCorr = tAttempts.filter((a) => a.isCorrect).length;
    return {
      topicId: t.id,
      topicName: t.name,
      domainId: t.domainId,
      subjectId: t.subjectId,
      totalQuestions: tQs.length,
      uniqueSolved: tUniq.size,
      completionPct: tQs.length > 0 ? Math.round((tUniq.size / tQs.length) * 100) : 0,
      attempts: tAttempts.length,
      accuracyPct: tAttempts.length > 0 ? Math.round((tCorr / tAttempts.length) * 100) : null,
    };
  });

  // Difficulty breakdown
  const difficultyBreakdown = (['easy', 'medium', 'hard', 'boss'] as const).map((diff) => {
    const diffQs = scopedQuestions.filter((q) => q.difficulty === diff);
    const diffIds = new Set(diffQs.map((q) => q.id));
    const dAttempts = scopedAttempts.filter((a) => diffIds.has(a.questionId));
    const dCorr = dAttempts.filter((a) => a.isCorrect).length;
    return {
      difficulty: diff,
      totalQuestions: diffQs.length,
      attempts: dAttempts.length,
      correct: dCorr,
      accuracyPct: dAttempts.length > 0 ? Math.round((dCorr / dAttempts.length) * 100) : null,
    };
  });

  // Daily history (last 14 days with activity)
  const dayBuckets = new Map<string, { attempts: number; correct: number }>();
  for (const a of scopedAttempts) {
    const day = a.createdAt.toISOString().slice(0, 10);
    const bucket = dayBuckets.get(day) || { attempts: 0, correct: 0 };
    bucket.attempts += 1;
    if (a.isCorrect) bucket.correct += 1;
    dayBuckets.set(day, bucket);
  }
  const dailyHistory = Array.from(dayBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, val]) => ({
      date,
      attempts: val.attempts,
      correct: val.correct,
      accuracyPct: Math.round((val.correct / val.attempts) * 100),
    }));

  const streak = await computeStudyStreak(userId);

  // Session lines are built from the same question_attempts rows as the totals above, so the
  // dashboard can never show "Total Attempts 0" next to "2/10 correct". Unanswered questions
  // are not counted as wrong.
  const practiceAttemptStats = new Map<number, { answered: number; correct: number }>();
  const recentPracticeIds = new Set(recentPractice.map((p) => p.id));
  if (recentPracticeIds.size > 0) {
    const sessionAttemptRows = await db
      .select({ sessionId: questionAttempts.sessionId, isCorrect: questionAttempts.isCorrect })
      .from(questionAttempts)
      .where(
        and(
          eq(questionAttempts.userId, userId),
          inArray(questionAttempts.sessionId, Array.from(recentPracticeIds))
        )
      );
    for (const row of sessionAttemptRows) {
      if (row.sessionId === null) continue;
      const st = practiceAttemptStats.get(row.sessionId) || { answered: 0, correct: 0 };
      st.answered += 1;
      if (row.isCorrect) st.correct += 1;
      practiceAttemptStats.set(row.sessionId, st);
    }
  }
  const ABANDON_AFTER_MS = 2 * 60 * 60 * 1000;
  const describeSession = (answered: number, correct: number, status: string, startedAt: Date) => {
    if (answered === 0) {
      return status !== 'completed' && Date.now() - startedAt.getTime() < ABANDON_AFTER_MS
        ? 'In progress · 0 answered'
        : 'Abandoned';
    }
    return `${answered} answered · ${correct} correct`;
  };

  const recentActivity = [
    ...recentPractice.map((p) => {
      const st = practiceAttemptStats.get(p.id) || { answered: 0, correct: 0 };
      return {
        type: 'practice' as const,
        id: p.id,
        title: `${p.mode.replace(/_/g, ' ')} Practice`,
        detail: describeSession(st.answered, st.correct, p.status, p.startedAt),
        date: p.startedAt.toISOString(),
        status: st.answered === 0 && p.status !== 'completed' ? 'abandoned' : p.status,
      };
    }),
    ...completedRush.slice(0, 4).map((r) => ({
      type: 'rush' as const,
      id: r.id,
      title: `FLASH (${r.subjectSlug})`,
      detail: describeSession(r.totalAttempted, r.correctCount, r.status, r.startedAt),
      date: (r.completedAt || r.startedAt).toISOString(),
      status: r.status,
    })),
    ...completedExams.slice(0, 4).map((e) => ({
      type: 'exam' as const,
      id: e.id,
      title: `Full-Length Test #${e.examId}`,
      detail: e.totalEstimatedScore
        ? `Practice Est. ${e.totalEstimatedScore}`
        : 'Completed',
      date: (e.completedAt || e.startedAt).toISOString(),
      status: e.status,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);

  return {
    totalAttempted,
    uniqueCompleted: uniqueSolvedSet.size,
    totalAvailable: scopedQuestions.length,
    completionPct:
      scopedQuestions.length > 0
        ? Math.round((uniqueSolvedSet.size / scopedQuestions.length) * 100)
        : 0,
    correctCount,
    incorrectCount,
    overallAccuracy,
    mathAccuracy: mathStats.accuracyPct,
    rwAccuracy: rwStats.accuracyPct,
    savedQuestions: Number(savedCount),
    rushSessionsCompleted: completedRush.length,
    fullTestsCompleted: completedExams.length,
    avgSolvingTimeSec,
    studyStreak: streak,
    subjectSummaries: [
      { slug: 'reading-writing', name: 'Reading & Writing', ...rwStats },
      { slug: 'math', name: 'Math', ...mathStats },
    ],
    domainBreakdown,
    topicBreakdown,
    difficultyBreakdown,
    dailyHistory,
    recentActivity,
  };
}

export async function getRecommendedPractice(userId: number) {
  const analytics = await getUserFullAnalytics(userId);
  const weakTopics = analytics.topicBreakdown
    .filter((t) => t.attempts > 0 && t.accuracyPct !== null)
    .sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100))
    .slice(0, 4);

  // Also find recently incorrect question IDs
  const recentWrong = await db
    .select({
      questionId: questionAttempts.questionId,
      createdAt: questionAttempts.createdAt,
    })
    .from(questionAttempts)
    .where(and(eq(questionAttempts.userId, userId), eq(questionAttempts.isCorrect, false)))
    .orderBy(desc(questionAttempts.createdAt))
    .limit(10);

  const uniqueWrongIds = Array.from(new Set(recentWrong.map((r) => r.questionId))).slice(0, 5);
  let wrongQuestions: Array<{ id: number; code: string; promptText: string; difficulty: string }> = [];
  if (uniqueWrongIds.length > 0) {
    wrongQuestions = await db
      .select({
        id: questions.id,
        code: questions.code,
        promptText: questions.promptText,
        difficulty: questions.difficulty,
      })
      .from(questions)
      .where(inArray(questions.id, uniqueWrongIds));
  }

  return {
    weakTopics,
    recentIncorrectQuestions: wrongQuestions,
  };
}

export type LeaderboardSort = 'overall' | 'test_score' | 'drills';
export type LeaderboardPeriod = 'overall' | 'month' | 'week' | 'day';

function getPeriodStartDate(period: LeaderboardPeriod): Date | null {
  if (period === 'overall') return null;
  const now = new Date();
  if (period === 'day') {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  if (period === 'week') {
    const dayOfWeek = (now.getUTCDay() + 6) % 7; // Monday = 0
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dayOfWeek)
    );
  }
  // month
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  memberNumber: number | null;
  displayName: string;
  photoUrl: string | null;
  isCurrentUser: boolean;
  completedRushDrills: number;
  completedPracticeDrills: number;
  completedDrills: number;
  completedExams: number;
  questionsAttempted: number;
  questionsCorrect: number;
  accuracyPct: number;
  bestTestScore: number | null;
  avgTestScore: number | null;
  points: number;
}

export async function getGlobalLeaderboard(
  currentUserId: number | null,
  sortBy: LeaderboardSort = 'overall',
  period: LeaderboardPeriod = 'overall'
) {
  const since = getPeriodStartDate(period);

  const attemptWhere = since ? gte(questionAttempts.createdAt, since) : undefined;
  const rushWhere = since
    ? and(
        eq(rushSessions.status, 'completed'),
        gt(rushSessions.totalAttempted, 0),
        gt(rushSessions.questionCount, 0),
        gte(sql`coalesce(${rushSessions.completedAt}, ${rushSessions.startedAt})`, since)
      )
    : and(
        eq(rushSessions.status, 'completed'),
        gt(rushSessions.totalAttempted, 0),
        gt(rushSessions.questionCount, 0)
      );
  const practiceWhere = since
    ? and(
        eq(practiceSessions.status, 'completed'),
        gte(sql`coalesce(${practiceSessions.completedAt}, ${practiceSessions.startedAt})`, since)
      )
    : eq(practiceSessions.status, 'completed');
  const examWhere = since
    ? and(
        eq(examAttempts.status, 'completed'),
        gte(sql`coalesce(${examAttempts.completedAt}, ${examAttempts.startedAt})`, since)
      )
    : eq(examAttempts.status, 'completed');

  const [allUsers, attemptRows, rushRows, practiceRows, examRows] = await Promise.all([
    db
      .select({
        id: users.id,
        memberNumber: users.memberNumber,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        hideFromLeaderboard: users.hideFromLeaderboard,
        forceOnLeaderboard: users.forceOnLeaderboard,
        leaderboardBonusPoints: users.leaderboardBonusPoints,
        isBanned: users.isBanned,
      })
      .from(users),
    db
      .select({
        userId: questionAttempts.userId,
        attempted: count(),
        correct: sql<number>`coalesce(sum(case when ${questionAttempts.isCorrect} then 1 else 0 end), 0)`,
      })
      .from(questionAttempts)
      .where(attemptWhere)
      .groupBy(questionAttempts.userId),
    db
      .select({
        userId: rushSessions.userId,
        completedRush: count(),
      })
      .from(rushSessions)
      .where(rushWhere)
      .groupBy(rushSessions.userId),
    db
      .select({
        userId: practiceSessions.userId,
        completedPractice: count(),
      })
      .from(practiceSessions)
      .where(practiceWhere)
      .groupBy(practiceSessions.userId),
    db
      .select({
        userId: examAttempts.userId,
        completedExams: count(),
        bestTestScore: sql<number | null>`max(${examAttempts.totalEstimatedScore})`,
        avgTestScore: sql<number | null>`round(avg(${examAttempts.totalEstimatedScore}))`,
      })
      .from(examAttempts)
      .where(examWhere)
      .groupBy(examAttempts.userId),
  ]);

  const attemptsMap = new Map(
    attemptRows.map((r) => [
      r.userId,
      { attempted: Number(r.attempted), correct: Number(r.correct) },
    ])
  );
  const rushMap = new Map(rushRows.map((r) => [r.userId, Number(r.completedRush)]));
  const practiceMap = new Map(practiceRows.map((r) => [r.userId, Number(r.completedPractice)]));
  const examMap = new Map(
    examRows.map((r) => [
      r.userId,
      {
        completedExams: Number(r.completedExams),
        bestTestScore: r.bestTestScore !== null ? Number(r.bestTestScore) : null,
        avgTestScore: r.avgTestScore !== null ? Number(r.avgTestScore) : null,
      },
    ])
  );

  const rawEntries = allUsers
    .filter((u) => !u.isBanned && !u.hideFromLeaderboard)
    .map((u) => {
      const att = attemptsMap.get(u.id) || { attempted: 0, correct: 0 };
      const completedRushDrills = rushMap.get(u.id) || 0;
      const completedPracticeDrills = practiceMap.get(u.id) || 0;
      const completedDrills = completedRushDrills + completedPracticeDrills;
      const exam = examMap.get(u.id) || {
        completedExams: 0,
        bestTestScore: null,
        avgTestScore: null,
      };
      const accuracyPct =
        att.attempted > 0 ? Math.round((att.correct / att.attempted) * 100) : 0;

      // Composite ranking combining participation (attempts, drills, tests) & performance (accuracy, best test score)
      const participationPts =
        att.attempted * 2 + completedDrills * 40 + exam.completedExams * 120;
      const performancePts =
        att.correct * 10 +
        (att.attempted >= 5 ? Math.round(accuracyPct * 2) : 0) +
        (exam.bestTestScore ? Math.round(exam.bestTestScore * 0.5) : 0);
      const bonusPts = period === 'overall' ? u.leaderboardBonusPoints || 0 : 0;
      const points = Math.max(0, participationPts + performancePts + bonusPts);

      return {
        userId: u.id,
        memberNumber: u.memberNumber,
        displayName: u.displayName,
        photoUrl: u.photoUrl,
        isCurrentUser: currentUserId !== null && u.id === currentUserId,
        completedRushDrills,
        completedPracticeDrills,
        completedDrills,
        completedExams: exam.completedExams,
        questionsAttempted: att.attempted,
        questionsCorrect: att.correct,
        accuracyPct,
        bestTestScore: exam.bestTestScore,
        avgTestScore: exam.avgTestScore,
        points,
        _forceInclude: u.forceOnLeaderboard,
      };
    })
    .filter(
      (e) =>
        e._forceInclude ||
        e.questionsAttempted > 0 ||
        e.completedDrills > 0 ||
        e.completedExams > 0
    )
    .map(({ _forceInclude: _, ...entry }) => entry);

  rawEntries.sort((a, b) => {
    if (sortBy === 'test_score') {
      return (
        (b.bestTestScore ?? -1) - (a.bestTestScore ?? -1) ||
        b.completedExams - a.completedExams ||
        b.accuracyPct - a.accuracyPct ||
        b.points - a.points
      );
    }
    if (sortBy === 'drills') {
      return (
        b.completedDrills - a.completedDrills ||
        b.questionsAttempted - a.questionsAttempted ||
        b.accuracyPct - a.accuracyPct ||
        b.points - a.points
      );
    }
    return (
      b.points - a.points ||
      (b.bestTestScore ?? -1) - (a.bestTestScore ?? -1) ||
      b.accuracyPct - a.accuracyPct ||
      (a.memberNumber ?? a.userId) - (b.memberNumber ?? b.userId)
    );
  });

  const ranked: LeaderboardEntry[] = rawEntries.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));

  const currentUserEntry =
    currentUserId !== null ? ranked.find((r) => r.userId === currentUserId) || null : null;

  return {
    sortBy,
    period,
    totalRanked: ranked.length,
    entries: ranked.slice(0, 15),
    currentUserEntry,
  };
}
