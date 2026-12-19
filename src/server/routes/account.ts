import { Router } from 'express';
import { ensureDeviceId, hashDeviceId } from '../helpers/deviceId.ts';
import { and, asc, count, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  newsAnnouncements,
  newsDismissals,
  payments,
  rushSettings,
  studyPlans,
  subscriptions,
  surveyQuestions,
  surveyResponses,
  surveys,
  users,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import type { NewsAnnouncementDTO } from '../../lib/newsTypes.ts';
import { getUsernameCooldownStatus, validateDisplayName } from '../../lib/usernameValidation.ts';
import { getActivePromoForUser } from '../helpers/promos.ts';
import { getActiveSaleForUser } from '../helpers/sale.ts';
import { getSaleDiscountId } from '../services/paddleDiscounts.ts';
import { getPaddleConfig } from '../services/paddleConfig.ts';
import { findPaddleCustomerIdForUser } from '../services/paddleCustomers.ts';
import {
  AuthRequest,
  optionalAuth,
  requireAuth,
  requireAuthAllowUnverified,
  requireVerifiedEmail,
} from '../../middleware/auth.ts';
import {
  SATLY_CSRF_COOKIE,
  clearCsrfCookie,
  clearSessionCookie,
  generateCsrfToken,
  parseCookies,
  setCsrfCookie,
} from '../helpers/sessions.ts';
import { sanitizeAccountUser } from './auth.ts';
import {
  computeSubscriptionEntitlement,
  getEffectiveSubscription,
  getRecommendedPractice,
  getUserDailyUsage,
  getUserFullAnalytics,
} from '../helpers/analytics.ts';
import { cancelSubscriptionForUser } from '../helpers/billingService.ts';
import { isAdminUser } from '../helpers/dbPermissions.ts';
import { getHiddenTabs } from '../helpers/uiSettings.ts';
import { isUserTargetedByNews, isUserTargetedBySurvey } from '../../lib/targeting.ts';
import {
  ABUSE_EVENT_TYPES,
  createAuditedRateLimiter,
  logTurnstileFailure,
  monitorEmitter,
} from '../helpers/securityAudit.ts';
import { checkTrialVolume } from '../helpers/securityMonitor.ts';
import { getSkillReport } from '../helpers/skillReport.ts';
import { recordSubscriptionHistoryEntry } from '../services/paymentActivation.ts';
import {
  cancelPaddleSubscriptionImmediately,
  getPaddlePublicPricing,
  paddleRenewalDate,
} from '../services/paddleSubscriptions.ts';
import { getExchangeRates } from '../services/exchangeRates.ts';
import referralsRouter from './referrals.ts';

import { LEGAL_DOCUMENTS_VERSION } from '../../lib/legal.ts';
import { getClientIp } from '../middleware/rateLimit.ts';
import { getLegalStatus, recordLegalAcceptance } from '../helpers/legalAcceptance.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { verifyTurnstileToken } from '../helpers/turnstile.ts';
import {
  activateServerTrialForUser,
  evaluateServerTrialEligibility,
  TRIAL_HOUSEHOLD_LIMIT,
} from '../helpers/trialService.ts';
import { deleteAccountWithCleanup } from '../helpers/dataRetention.ts';
import { countAdminPasskeys } from '../helpers/passkeys.ts';

const router = Router();
router.use('/referrals', referralsRouter);

const billingActionLimiter = createAuditedRateLimiter({
  bucket: 'billing:action',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 30,
});

router.get('/pricing', optionalAuth, async (req: AuthRequest, res) => {
  try {
    // Paddle is the only checkout. The browser asks Paddle.js for each plan's price in the
    // visitor's own currency, so no amounts are sent from here ({ enabled: false } when unset).
    const paddle = await getPaddlePublicPricing();
    // Paddle Retain: the signed-in student's Paddle customer id (ctm_...), never our own id or email.
    const customerId = paddle.enabled && req.dbUser ? await findPaddleCustomerIdForUser(req.dbUser.id).catch(() => null) : null;
    res.json({
      paddle: paddle.enabled && customerId ? { ...paddle, customerId } : paddle,
      sale: paddle.enabled ? await getPublicSale(req) : null,
    });
  } catch (error) {
    console.error('Error in GET /api/account/pricing:', error);
    res.status(500).json({ error: 'Failed to load subscription pricing.' });
  }
});

/**
 * The automatic sale to show: percent off the first payment until it ends (no code). Only sent
 * when Paddle has the matching discount, so the page never advertises a price checkout won't give.
 */
async function getPublicSale(req: AuthRequest) {
  try {
    const cfg = getPaddleConfig();
    if (!cfg.enabled) return null;
    const user = req.dbUser ?? null;
    let isPremium = false;
    if (user) {
      const sub = await getEffectiveSubscription(user.id);
      isPremium = user.role === 'admin' || computeSubscriptionEntitlement(sub).isPremium;
    }
    const sale = await getActiveSaleForUser({
      user,
      isPremium,
      isNewUser: Boolean(user) && !isPremium && Date.now() - new Date(user!.createdAt).getTime() <= NEW_USER_WINDOW_MS,
    });
    if (!sale) return null;
    const discountId = await getSaleDiscountId(cfg, { percent: sale.percent, endsAt: sale.endsAt });
    return { percent: sale.percent, discountId, endsAt: sale.endsAt ? sale.endsAt.toISOString() : null, title: sale.title };
  } catch (error) {
    console.error('Could not prepare the sale for /api/account/pricing:', (error as Error)?.message);
    return null;
  }
}

// Display-only conversion rates so visitors can see prices in their own currency.
router.get('/exchange-rates', async (_req, res) => {
  res.json({ rates: await getExchangeRates() });
});

router.get('/ui-settings', async (_req, res) => {
  try {
    const hiddenTabs = await getHiddenTabs();
    res.json({ hiddenTabs });
  } catch (error) {
    console.error('Error in GET /api/account/ui-settings:', error);
    res.json({ hiddenTabs: [] });
  }
});

router.get('/me', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.dbUser!;
    const effectiveSub = await getEffectiveSubscription(user.id);
    const entitlement = computeSubscriptionEntitlement(effectiveSub);
    // Administrators always have unlimited access (same rule as hasPremiumEntitlement).
    const premium = user.role === 'admin' || entitlement.isPremium;
    const inGracePeriod = entitlement.inGracePeriod;
    const usage = await getUserDailyUsage(user.id);

    const emailLoginVerified = req.dbSession ? req.dbSession.emailLoginVerified : true;
    const requiresEmailLoginVerify = Boolean(user.emailVerified && !emailLoginVerified);
    const twoFactorEnabled = Boolean(user.twoFactorEnabled);
    const twoFactorVerified = twoFactorEnabled ? Boolean(req.twoFactorVerified) : true;
    const requiresTwoFactor = user.role === 'admin' && twoFactorEnabled && !twoFactorVerified;
    const adminGateVerified =
      user.role === 'admin' ? Boolean(req.dbSession && req.adminGateVerified) : true;
    const requiresAdminGate = user.role === 'admin' && !adminGateVerified;
    const passkeysRegistered =
      user.role === 'admin' && twoFactorEnabled ? await countAdminPasskeys(user.id) : 0;

    const [platformSettings] = await db.select().from(rushSettings).limit(1);

    const cookies = parseCookies(req.headers.cookie);
    let csrfToken = String(cookies[SATLY_CSRF_COOKIE] || '').trim();
    if (!csrfToken) {
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
    }

    const trialEligibility = await evaluateServerTrialEligibility({
      userId: user.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      csrfToken,
      user: {
        id: user.id,
        uid: user.uid,
        memberNumber: user.memberNumber,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
        displayName: user.displayName,
        usernameUpdatedAt: user.usernameUpdatedAt,
        photoUrl: user.photoUrl,
        role: user.role,
        trialUsed: trialEligibility.trialUsed,
        trialStartedAt: trialEligibility.trialStartedAt,
        trialExpiresAt: trialEligibility.trialExpiresAt,
        trialEligible: trialEligibility.eligible,
        trialIneligibleReason: trialEligibility.reason ?? null,
        targetScore: user.targetScore,
        previousScore: user.previousScore,
        gradeLevel: user.gradeLevel,
        focusSection: user.focusSection,
        weeklyStudyHours: user.weeklyStudyHours,
        studyGoal: user.studyGoal,
        dailyQuestionGoal: user.dailyQuestionGoal,
        examDate: user.examDate,
        onboardingCompleted: user.onboardingCompleted,
        onboardingCompletedAt: user.onboardingCompletedAt,
        createdAt: user.createdAt,
      },
      security: {
        emailVerified: Boolean(user.emailVerified),
        emailLoginVerified,
        requiresEmailLoginVerify,
        twoFactorEnabled,
        twoFactorVerified,
        requiresTwoFactor,
        adminGateVerified,
        requiresAdminGate,
        backupCodesRemaining: Array.isArray(user.twoFactorBackupHashesJson)
          ? user.twoFactorBackupHashesJson.length
          : 0,
        passkeysRegistered,
      },
      sessionPolicy: {
        studentIdleTimeoutMinutes: Number(platformSettings?.studentIdleTimeoutMinutes ?? 30),
        adminIdleTimeoutMinutes: Number(platformSettings?.adminIdleTimeoutMinutes ?? 15),
        idleWarningSeconds: Number(platformSettings?.idleWarningSeconds ?? 60),
      },
      subscription: effectiveSub,
      isPremium: premium,
      inGracePeriod,
      usage,
      legal: await getLegalStatus(user.id),
      hiddenTabs: await getHiddenTabs(),
    });
  } catch (error) {
    console.error('Error in GET /api/account/me:', error);
    res.status(500).json({ error: 'Failed to load account.' });
  }
});

router.patch('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUser = req.dbUser!;
    const userId = currentUser.id;
    const schema = z.object({
      displayName: z.string().min(1).max(100).optional(),
      targetScore: z.number().int().min(400).max(1600).optional(),
      previousScore: z.number().int().min(400).max(1600).nullable().optional(),
      gradeLevel: z.string().max(60).nullable().optional(),
      focusSection: z.enum(['balanced', 'reading-writing', 'math']).nullable().optional(),
      weeklyStudyHours: z.number().int().min(1).max(60).nullable().optional(),
      studyGoal: z.string().min(2).max(200).optional(),
      dailyQuestionGoal: z.number().int().min(5).max(200).optional(),
      examDate: z.string().max(40).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile settings.' });
    }

    const updateData: Partial<typeof users.$inferInsert> = {};
    if (parsed.data.displayName !== undefined) updateData.displayName = parsed.data.displayName;
    if (parsed.data.targetScore !== undefined) updateData.targetScore = parsed.data.targetScore;
    if (parsed.data.previousScore !== undefined) updateData.previousScore = parsed.data.previousScore;
    if (parsed.data.gradeLevel !== undefined) updateData.gradeLevel = parsed.data.gradeLevel;
    if (parsed.data.focusSection !== undefined) updateData.focusSection = parsed.data.focusSection;
    if (parsed.data.weeklyStudyHours !== undefined) updateData.weeklyStudyHours = parsed.data.weeklyStudyHours;
    if (parsed.data.studyGoal !== undefined) updateData.studyGoal = parsed.data.studyGoal;
    if (parsed.data.dailyQuestionGoal !== undefined) updateData.dailyQuestionGoal = parsed.data.dailyQuestionGoal;
    if (parsed.data.examDate !== undefined) updateData.examDate = parsed.data.examDate;

    const isVerifiedAdmin = isAdminUser(currentUser, req.twoFactorVerified, req.adminGateVerified);
    if (updateData.displayName !== undefined) {
      const check = validateDisplayName(updateData.displayName, {
        isAdmin: isVerifiedAdmin,
      });
      if (!check.valid) {
        return res.status(400).json({ error: check.error || 'Invalid username.' });
      }
      if (check.normalized !== currentUser.displayName) {
        const cooldown = getUsernameCooldownStatus(
          currentUser.usernameUpdatedAt,
          isVerifiedAdmin ? 'admin' : 'student'
        );
        if (cooldown.isLocked) {
          return res.status(403).json({
            error: `Username cannot be edited for 14 days (${cooldown.remainingLabel} remaining). Only an admin can update it sooner.`,
            code: 'USERNAME_COOLDOWN',
          });
        }
        updateData.displayName = check.normalized;
        if (!isVerifiedAdmin) {
          updateData.usernameUpdatedAt = new Date();
        }
      } else {
        delete updateData.displayName;
      }
    }

    const [updated] = await db
      .update(users)
      .set({ ...updateData, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();

    res.json({ user: sanitizeAccountUser(updated) });
  } catch (error) {
    console.error('Error in PATCH /api/account/me:', error);
    res.status(500).json({ error: 'Failed to update profile settings.' });
  }
});

router.post('/onboarding', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUser = req.dbUser!;
    const schema = z.object({
      displayName: z.string().min(1).max(100),
      examDate: z.string().max(40).nullable().optional(),
      targetScore: z.number().int().min(400).max(1600),
      previousScore: z.number().int().min(400).max(1600).nullable().optional(),
      gradeLevel: z.string().max(60).nullable().optional(),
      focusSection: z.enum(['balanced', 'reading-writing', 'math']).default('balanced'),
      dailyQuestionGoal: z.number().int().min(5).max(200).default(15),
      weeklyStudyHours: z.number().int().min(1).max(60).default(8),
      studyGoal: z.string().max(200).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all required survey fields with valid values.' });
    }

    const d = parsed.data;
    const isVerifiedAdmin = isAdminUser(currentUser, req.twoFactorVerified, req.adminGateVerified);
    const check = validateDisplayName(d.displayName, {
      isAdmin: isVerifiedAdmin,
    });
    if (!check.valid) {
      return res.status(400).json({ error: check.error || 'Invalid username.' });
    }

    const now = new Date();
    const cooldown = getUsernameCooldownStatus(
      currentUser.usernameUpdatedAt,
      isVerifiedAdmin ? 'admin' : 'student'
    );
    if (check.normalized !== currentUser.displayName && cooldown.isLocked) {
      return res.status(403).json({
        error: `Username cannot be edited for 14 days (${cooldown.remainingLabel} remaining). Only an admin can update it sooner.`,
        code: 'USERNAME_COOLDOWN',
      });
    }

    const cleanExamDate = d.examDate && d.examDate.trim() ? d.examDate.trim() : null;
    const cleanStudyGoal =
      d.studyGoal && d.studyGoal.trim().length >= 2
        ? d.studyGoal.trim()
        : `Reach ${d.targetScore}+ on the Digital SAT`;

    const shouldSetUsernameTimestamp =
      !isVerifiedAdmin &&
      (!currentUser.usernameUpdatedAt || check.normalized !== currentUser.displayName);

    const [updated] = await db
      .update(users)
      .set({
        displayName: check.normalized,
        ...(shouldSetUsernameTimestamp ? { usernameUpdatedAt: now } : {}),
        examDate: cleanExamDate,
        targetScore: d.targetScore,
        previousScore: d.previousScore ?? null,
        gradeLevel: d.gradeLevel?.trim() || null,
        focusSection: d.focusSection,
        dailyQuestionGoal: d.dailyQuestionGoal,
        weeklyStudyHours: d.weeklyStudyHours,
        studyGoal: cleanStudyGoal,
        onboardingCompleted: true,
        onboardingCompletedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, currentUser.id))
      .returning();

    // Sync study planner defaults with the student's onboarding preferences
    await db
      .insert(studyPlans)
      .values({
        userId: currentUser.id,
        title: 'My Digital SAT Study Plan',
        targetDate: cleanExamDate,
        weeklyHours: d.weeklyStudyHours,
        focusSubject: d.focusSection,
        tasksJson: [],
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: studyPlans.userId,
        set: {
          targetDate: cleanExamDate,
          weeklyHours: d.weeklyStudyHours,
          focusSubject: d.focusSection,
          updatedAt: now,
        },
      });

    res.json({ user: sanitizeAccountUser(updated) });
  } catch (error) {
    console.error('Error in POST /api/account/onboarding:', error);
    res.status(500).json({ error: 'Failed to save student survey.' });
  }
});

router.post('/onboarding/dismiss', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUser = req.dbUser!;
    if (currentUser.role !== 'admin') {
      return res.status(403).json({ error: 'Students must complete the setup survey.' });
    }
    if (!isAdminUser(currentUser, req.twoFactorVerified, req.adminGateVerified)) {
      return res.status(403).json({
        error: 'Two-factor authentication verification required for administrator access.',
        code: 'TWO_FACTOR_REQUIRED',
      });
    }
    const now = new Date();
    const [updated] = await db
      .update(users)
      .set({
        onboardingCompleted: true,
        onboardingCompletedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, currentUser.id))
      .returning();

    res.json({ user: sanitizeAccountUser(updated) });
  } catch (error) {
    console.error('Error in POST /api/account/onboarding/dismiss:', error);
    res.status(500).json({ error: 'Failed to dismiss onboarding survey.' });
  }
});

// Accept the current Terms & Conditions and Privacy Policy
router.post('/legal/accept', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({ version: z.string().min(4).max(20), agreed: z.literal(true) })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please tick the box to agree to the Terms and Privacy Policy.' });
    }
    if (parsed.data.version !== LEGAL_DOCUMENTS_VERSION) {
      return res.status(409).json({
        error: 'The Terms or Privacy Policy were just updated. Please review the latest version.',
        code: 'LEGAL_VERSION_CHANGED',
        requiredVersion: LEGAL_DOCUMENTS_VERSION,
      });
    }
    try {
      await recordLegalAcceptance({
        userId: req.dbUser!.id,
        ipAddress: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
    } catch {
      return res.status(503).json({
        error: 'Your agreement could not be saved right now. Please try again shortly.',
      });
    }
    res.json({ legal: await getLegalStatus(req.dbUser!.id) });
  } catch (error) {
    console.error('Error in POST /api/account/legal/accept:', error);
    res.status(500).json({ error: 'Failed to save your agreement.' });
  }
});

router.delete('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;

    // Stop an auto-renewing Paddle plan first, so a deleted account is never charged again.
    await cancelPaddleSubscriptionImmediately(user.id);
    await deleteAccountWithCleanup({ id: user.id, email: user.email, canonicalEmail: user.canonicalEmail });
    clearSessionCookie(res, req);
    clearCsrfCookie(res, req);

    try {
      await adminAuth.deleteUser(user.uid);
    } catch (fbErr) {
      console.warn('Best-effort Firebase user deletion failed (client will sign out):', fbErr);
    }

    res.json({ deleted: true });
  } catch (error) {
    console.error('Error in DELETE /api/account/me:', error);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

router.get('/analytics', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.dbUser!.id;
    const subjectSlug = req.query.subject ? String(req.query.subject) : undefined;
    const analytics = await getUserFullAnalytics(userId, subjectSlug);
    const recommendations = await getRecommendedPractice(userId);
    res.json({
      analytics,
      recommendations,
    });
  } catch (error) {
    console.error('Error in GET /api/account/analytics:', error);
    res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

const skillReportLimiter = createAuditedRateLimiter({
  bucket: 'account:skill-report',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 30,
  message: 'Too many report requests. Please wait a moment.',
});

const skillReportQuerySchema = z.object({
  subject: z.enum(['math', 'reading-writing']).optional(),
});

// Weak-area and pacing report built from the signed-in student's own attempts.
router.get('/skill-report', requireAuth, skillReportLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = skillReportQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid subject.' });
    const report = await getSkillReport(req.dbUser!.id, parsed.data.subject);
    res.json({ report });
  } catch (error) {
    console.error('Error in GET /api/account/skill-report:', error);
    res.status(500).json({ error: 'Failed to load skill report.' });
  }
});

router.get('/study-plan', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [plan] = await db
      .select()
      .from(studyPlans)
      .where(eq(studyPlans.userId, userId))
      .limit(1);
    res.json({ plan });
  } catch (error) {
    console.error('Error in GET /api/account/study-plan:', error);
    res.status(500).json({ error: 'Failed to load study plan.' });
  }
});

router.put('/study-plan', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const schema = z.object({
      title: z.string().min(2).max(160).optional(),
      targetDate: z.string().max(40).nullable().optional(),
      weeklyHours: z.number().int().min(1).max(60).optional(),
      focusSubject: z.enum(['balanced', 'math', 'reading-writing']).optional(),
      tasksJson: z
        .array(
          z.object({
            id: z.string(),
            title: z.string().min(1).max(200),
            subject: z.enum(['balanced', 'math', 'reading-writing']),
            completed: z.boolean(),
            dueDay: z.string(),
          })
        )
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid study plan payload.' });
    }

    const now = new Date();
    const planUpdateSet: Partial<typeof studyPlans.$inferInsert> = {
      updatedAt: now,
    };
    if (parsed.data.title !== undefined) planUpdateSet.title = parsed.data.title;
    if (parsed.data.targetDate !== undefined) planUpdateSet.targetDate = parsed.data.targetDate;
    if (parsed.data.weeklyHours !== undefined) planUpdateSet.weeklyHours = parsed.data.weeklyHours;
    if (parsed.data.focusSubject !== undefined) planUpdateSet.focusSubject = parsed.data.focusSubject;
    if (parsed.data.tasksJson !== undefined) planUpdateSet.tasksJson = parsed.data.tasksJson;

    const [updated] = await db
      .insert(studyPlans)
      .values({
        userId,
        title: parsed.data.title || 'My Digital SAT Study Plan',
        targetDate: parsed.data.targetDate ?? null,
        weeklyHours: parsed.data.weeklyHours ?? 8,
        focusSubject: parsed.data.focusSubject ?? 'balanced',
        tasksJson: parsed.data.tasksJson ?? [],
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: studyPlans.userId,
        set: planUpdateSet,
      })
      .returning();

    res.json({ plan: updated });
  } catch (error) {
    console.error('Error in PUT /api/account/study-plan:', error);
    res.status(500).json({ error: 'Failed to save study plan.' });
  }
});

// Billing & Subscription endpoints (checkout itself is Paddle: see routes/payments.ts)
router.get('/billing', requireAuth, billingActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const effectiveSub = await getEffectiveSubscription(userId);
    const entitlement = computeSubscriptionEntitlement(effectiveSub);
    const premium = req.dbUser!.role === 'admin' || entitlement.isPremium;
    const inGracePeriod = entitlement.inGracePeriod;
    const history = await db
      .select()
      .from(payments)
      .where(eq(payments.userId, userId))
      .orderBy(desc(payments.createdAt), desc(payments.id));

    res.json({
      subscription: effectiveSub,
      isPremium: premium,
      inGracePeriod,
      payments: history,
      // Auto-renewing Paddle plan: the next billing date (null otherwise).
      renewsAt: paddleRenewalDate(effectiveSub),
      paddleManaged: effectiveSub.provider === 'paddle' && effectiveSub.billingType === 'recurring',
    });
  } catch (error) {
    console.error('Error in GET /api/account/billing:', error);
    res.status(500).json({ error: 'Failed to load billing information.' });
  }
});

const trialActivationLimiter = createAuditedRateLimiter({
  bucket: 'trial:zero-cost-activation',
  windowMs: 15 * 60_000,
  maxAttempts: 10,
  message: 'Too many trial activation attempts. Please wait a few minutes before trying again.',
});

// Server-side 72-hour free trial eligibility check (no cookies/localStorage trusted)
router.get('/trial/eligibility', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    const fp =
      typeof req.query.deviceFingerprintHash === 'string'
        ? req.query.deviceFingerprintHash.slice(0, 128)
        : undefined;
    const eligibility = await evaluateServerTrialEligibility({
      userId: req.dbUser!.id,
      ipAddress: getClientIp(req),
      deviceFingerprintHash: fp,
      deviceIdHash: hashDeviceId(ensureDeviceId(req, res)),
    });
    res.json(eligibility);
  } catch (error) {
    console.error('Error in GET /api/account/trial/eligibility:', error);
    res.status(500).json({ error: 'Failed to check trial eligibility.' });
  }
});

// Self-serve server-side 72-Hour Free Trial activation (requires verified email + Cloudflare Turnstile when configured; NO credit cards or SMS OTP)
router.post('/trial/start', requireAuth, requireVerifiedEmail, trialActivationLimiter, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const schema = z.object({
      turnstileToken: z.string().max(4096).optional(),
      deviceFingerprintHash: z.string().trim().max(128).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid free trial activation request.' });
    }

    const ip = getClientIp(req);
    const tsResult = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: ip,
      expectedAction: 'trial_start',
    });
    if (!tsResult.ok) {
      logTurnstileFailure({
        req,
        action: 'trial_start',
        code: tsResult.code,
        endpoint: 'POST /api/account/trial/start',
        userId: user.id,
        userEmail: user.email,
      });
      return res.status(tsResult.status || 403).json({
        error: tsResult.error,
        code: tsResult.code,
      });
    }

    const activation = await activateServerTrialForUser({
      userId: user.id,
      ipAddress: ip,
      deviceFingerprintHash: parsed.data.deviceFingerprintHash,
      deviceIdHash: hashDeviceId(ensureDeviceId(req, res)),
    });

    if (!activation.ok) {
      if (activation.code === 'TRIAL_HOUSEHOLD_LIMIT') {
        // At most one alert per user per 30 minutes: repeated refusals point at trial farming.
        // Counted on the admin overview ("Sign-up and trial abuse"); see docs/security/TRIAL_ABUSE.md.
        monitorEmitter({ req, userId: user.id })(
          ABUSE_EVENT_TYPES.householdLimitHit,
          'warning',
          String(user.id),
          {
            endpoint: 'POST /api/account/trial/start',
            householdLimit: TRIAL_HOUSEHOLD_LIMIT,
            windowDays: 30,
          },
          { userEmail: user.email }
        );
      }
      return res.status(activation.status).json({
        error: activation.error,
        code: activation.code,
      });
    }
    void checkTrialVolume(monitorEmitter({ req })).catch(() => {});

    if (activation.riskLevel !== 'low') {
      void logSecurityEvent({
        eventType: 'TRIAL_ACTIVATED_WITH_RISK_SIGNAL',
        severity: activation.riskLevel === 'high' ? 'warning' : 'info',
        req,
        userId: user.id,
        userEmail: user.email,
        endpoint: 'POST /api/account/trial/start',
        details: {
          riskScore: activation.riskScore,
          riskLevel: activation.riskLevel,
          riskReasons: activation.riskReasons,
        },
      });
    }

    res.json({
      subscription: activation.subscription,
      isPremium: true,
      trialUsed: true,
      trialStartedAt: activation.trialStartedAt,
      trialExpiresAt: activation.trialExpiresAt,
    });
  } catch (error) {
    console.error('Error in POST /api/account/trial/start:', error);
    res.status(500).json({ error: 'Failed to activate 72-hour free trial.' });
  }
});

router.post('/billing/cancel', requireAuth, billingActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const result = await cancelSubscriptionForUser({
      userId,
      req,
      endpointLabel: 'POST /api/account/billing/cancel',
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    res.json({
      subscription: result.subscription,
      alreadyScheduled: result.alreadyScheduled,
      remoteCanceled: result.remoteCanceled,
    });
  } catch (error) {
    console.error('Error in POST /api/account/billing/cancel:', error);
    res.status(500).json({ error: 'Failed to cancel subscription.' });
  }
});

// Active Custom Surveys for Students & Users
router.get('/surveys', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUser = req.dbUser!;
    const activeSurveys = await db
      .select()
      .from(surveys)
      .where(eq(surveys.isActive, true))
      .orderBy(desc(surveys.createdAt), desc(surveys.id));

    const eligibleSurveys = activeSurveys.filter((s) =>
      isUserTargetedBySurvey(s, currentUser)
    );

    if (eligibleSurveys.length === 0) {
      return res.json({ surveys: [], pendingPopupSurvey: null });
    }

    const sIds = eligibleSurveys.map((s) => s.id);
    const qs = await db
      .select()
      .from(surveyQuestions)
      .where(inArray(surveyQuestions.surveyId, sIds))
      .orderBy(asc(surveyQuestions.sortOrder), asc(surveyQuestions.id));

    const myResponses = await db
      .select()
      .from(surveyResponses)
      .where(
        and(
          eq(surveyResponses.userId, currentUser.id),
          inArray(surveyResponses.surveyId, sIds)
        )
      );

    const respMap = new Map(myResponses.map((r) => [r.surveyId, r]));

    const formatted = eligibleSurveys.map((s) => {
      const resp = respMap.get(s.id) ?? null;
      const targetAudience =
        s.targetAudience === 'all'
          ? 'all'
          : s.targetAudience === 'specific_users'
          ? 'specific_users'
          : 'students';
      return {
        id: s.id,
        title: s.title,
        description: s.description,
        targetAudience,
        isActive: s.isActive,
        showAsPopup: s.showAsPopup,
        allowEdit: s.allowEdit,
        createdAt: s.createdAt.toISOString(),
        questions: qs
          .filter((q) => q.surveyId === s.id)
          .map((q) => ({
            ...q,
            optionsJson: Array.isArray(q.optionsJson) ? q.optionsJson : [],
          })),
        myResponse: resp
          ? {
              id: resp.id,
              answersJson: resp.answersJson || {},
              submittedAt: resp.submittedAt.toISOString(),
              updatedAt: resp.updatedAt.toISOString(),
            }
          : null,
      };
    });

    const pendingPopupSurvey =
      formatted.find((s) => {
        if (!s.showAsPopup || s.myResponse) return false;
        const rawSurvey = eligibleSurveys.find((orig) => orig.id === s.id);
        return rawSurvey
          ? isUserTargetedBySurvey(rawSurvey, currentUser, { forPopup: true })
          : false;
      }) ?? null;

    res.json({ surveys: formatted, pendingPopupSurvey });
  } catch (error) {
    console.error('Error in GET /api/account/surveys:', error);
    res.status(500).json({ error: 'Failed to load surveys.' });
  }
});

router.post('/surveys/:id/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const currentUser = req.dbUser!;
    const surveyId = Number(req.params.id);
    if (!Number.isInteger(surveyId) || surveyId <= 0) {
      return res.status(400).json({ error: 'Invalid survey ID.' });
    }

    const [survey] = await db.select().from(surveys).where(eq(surveys.id, surveyId)).limit(1);
    const adminBypass = isAdminUser(currentUser, req.twoFactorVerified, req.adminGateVerified);
    if (!survey || (!survey.isActive && !adminBypass)) {
      return res.status(404).json({ error: 'Survey not found or no longer active.' });
    }

    if (!isUserTargetedBySurvey(survey, currentUser) && !adminBypass) {
      return res.status(403).json({ error: 'This survey is not assigned to your account.' });
    }

    const [existingResp] = await db
      .select()
      .from(surveyResponses)
      .where(
        and(eq(surveyResponses.surveyId, surveyId), eq(surveyResponses.userId, currentUser.id))
      )
      .limit(1);

    if (existingResp && !survey.allowEdit) {
      return res.status(409).json({ error: 'You have already submitted this survey.' });
    }

    const qs = await db
      .select()
      .from(surveyQuestions)
      .where(eq(surveyQuestions.surveyId, surveyId))
      .orderBy(asc(surveyQuestions.sortOrder), asc(surveyQuestions.id));

    const rawAnswers =
      req.body && typeof req.body.answers === 'object' && req.body.answers !== null
        ? (req.body.answers as Record<string, unknown>)
        : {};

    const cleanedAnswers: Record<string, string | string[] | number> = {};

    for (const q of qs) {
      const key = String(q.id);
      const val = rawAnswers[key];

      const allowedOptions = Array.isArray(q.optionsJson)
        ? q.optionsJson.map((o) => String(o).trim()).filter(Boolean)
        : [];

      if (q.questionType === 'multiple_choice') {
        const arr = Array.isArray(val)
          ? Array.from(new Set(val.map((v) => String(v).trim()).filter(Boolean)))
          : [];
        if (q.isRequired && arr.length === 0) {
          return res.status(400).json({ error: `Please answer: "${q.questionText}"` });
        }
        if (allowedOptions.length > 0 && arr.some((item) => !allowedOptions.includes(item))) {
          return res.status(400).json({ error: `Invalid option selected for: "${q.questionText}"` });
        }
        if (arr.length > 0) cleanedAnswers[key] = arr;
      } else if (q.questionType === 'single_choice') {
        const text = typeof val === 'string' || typeof val === 'number' ? String(val).trim() : '';
        if (q.isRequired && text.length === 0) {
          return res.status(400).json({ error: `Please answer: "${q.questionText}"` });
        }
        if (text.length > 0) {
          if (allowedOptions.length > 0 && !allowedOptions.includes(text)) {
            return res.status(400).json({ error: `Invalid option selected for: "${q.questionText}"` });
          }
          cleanedAnswers[key] = text.slice(0, 400);
        }
      } else if (q.questionType === 'rating') {
        const num = val !== null && val !== undefined && String(val).trim() !== '' ? Number(val) : NaN;
        if (q.isRequired && (!Number.isFinite(num) || num < 1 || num > 5)) {
          return res.status(400).json({ error: `Please select a 1–5 rating for: "${q.questionText}"` });
        }
        if (Number.isFinite(num) && num >= 1 && num <= 5) {
          cleanedAnswers[key] = Math.round(num);
        }
      } else if (q.questionType === 'number') {
        const hasInput = val !== null && val !== undefined && String(val).trim() !== '';
        const num = hasInput ? Number(val) : NaN;
        if (q.isRequired && !Number.isFinite(num)) {
          return res.status(400).json({ error: `Please enter a valid number for: "${q.questionText}"` });
        }
        if (hasInput && !Number.isFinite(num)) {
          return res.status(400).json({ error: `Invalid number for: "${q.questionText}"` });
        }
        if (Number.isFinite(num)) {
          cleanedAnswers[key] = num;
        }
      } else {
        const text = typeof val === 'string' || typeof val === 'number' ? String(val).trim() : '';
        if (q.isRequired && text.length === 0) {
          return res.status(400).json({ error: `Please answer: "${q.questionText}"` });
        }
        if (text.length > 0) {
          cleanedAnswers[key] = text.slice(0, 4000);
        }
      }
    }

    const now = new Date();
    const [saved] = await db
      .insert(surveyResponses)
      .values({
        surveyId,
        userId: currentUser.id,
        answersJson: cleanedAnswers,
        submittedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [surveyResponses.surveyId, surveyResponses.userId],
        set: {
          answersJson: cleanedAnswers,
          updatedAt: now,
        },
      })
      .returning();

    res.json({
      response: {
        id: saved.id,
        answersJson: saved.answersJson,
        submittedAt: saved.submittedAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/account/surveys/:id/submit:', error);
    res.status(500).json({ error: 'Failed to submit survey response.' });
  }
});

const NEW_USER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

router.get('/active-promo', optionalAuth, async (req: AuthRequest, res) => {
  try {
    // With checkout off there's nothing to buy, so don't advertise a sale.
    if (!getPaddleConfig().enabled) {
      return res.json({ promo: null });
    }
    await ensureSeeded();
    const currentUser = req.dbUser;
    let isPremiumUser = false;
    let isNewUser = false;
    const now = new Date();

    if (currentUser) {
      const effectiveSub = await getEffectiveSubscription(currentUser.id);
      isPremiumUser =
        currentUser.role === 'admin' || computeSubscriptionEntitlement(effectiveSub).isPremium;
      isNewUser =
        !isPremiumUser &&
        now.getTime() - new Date(currentUser.createdAt).getTime() <= NEW_USER_WINDOW_MS;
    }

    const promo = await getActivePromoForUser({
      user: currentUser || null,
      isPremium: isPremiumUser,
      isNewUser,
    });

    res.json({ promo });
  } catch (error) {
    console.error('Error in GET /api/account/active-promo:', error);
    res.json({ promo: null });
  }
});

router.get('/news', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const now = new Date();
    const activeRows = await db
      .select()
      .from(newsAnnouncements)
      .where(eq(newsAnnouncements.isActive, true))
      .orderBy(desc(newsAnnouncements.createdAt), desc(newsAnnouncements.id));

    const scheduledRows = activeRows.filter((row) => {
      if (row.startsAt && row.startsAt.getTime() > now.getTime()) return false;
      if (row.expiresAt && row.expiresAt.getTime() < now.getTime()) return false;
      return true;
    });

    if (scheduledRows.length === 0) {
      return res.json({ items: [], pendingPopup: null });
    }

    const currentUser = req.dbUser;
    let isPremiumUser = false;
    let isNewUser = false;
    let dismissedSet = new Set<number>();

    if (currentUser) {
      const effectiveSub = await getEffectiveSubscription(currentUser.id);
      isPremiumUser =
        currentUser.role === 'admin' || computeSubscriptionEntitlement(effectiveSub).isPremium;
      isNewUser =
        !isPremiumUser &&
        now.getTime() - new Date(currentUser.createdAt).getTime() <= NEW_USER_WINDOW_MS;

      const dismissals = await db
        .select({ newsId: newsDismissals.newsId })
        .from(newsDismissals)
        .where(
          and(
            eq(newsDismissals.userId, currentUser.id),
            inArray(
              newsDismissals.newsId,
              scheduledRows.map((r) => r.id)
            )
          )
        );
      dismissedSet = new Set(dismissals.map((d) => d.newsId));
    }

    const targetingUser = currentUser
      ? {
          id: currentUser.id,
          role: currentUser.role,
          isNewUser,
          isPremiumUser,
        }
      : null;

    const eligibleRows = scheduledRows.filter((row) =>
      isUserTargetedByNews(row, targetingUser)
    );

    const items: NewsAnnouncementDTO[] = eligibleRows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      badgeLabel: row.badgeLabel,
      category: row.category as NewsAnnouncementDTO['category'],
      ctaLabel: row.ctaLabel ?? null,
      ctaRoute: (row.ctaRoute || 'none') as NewsAnnouncementDTO['ctaRoute'],
      targetAudience: (row.targetAudience || 'all') as NewsAnnouncementDTO['targetAudience'],
      showToGuests: Boolean(row.showToGuests),
      showAsPopup: Boolean(row.showAsPopup),
      showOnce: Boolean(row.showOnce),
      isActive: Boolean(row.isActive),
      startsAt: row.startsAt ? row.startsAt.toISOString() : null,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      dismissed: dismissedSet.has(row.id),
    }));

    const pendingPopup = items.find((item) => item.showAsPopup && !item.dismissed) ?? null;

    res.json({ items, pendingPopup });
  } catch (error) {
    console.error('Error in GET /api/account/news:', error);
    res.status(500).json({ error: 'Failed to load news and promotions.' });
  }
});

router.post('/news/:id/dismiss', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const newsId = Number(req.params.id);
    if (!Number.isInteger(newsId) || newsId <= 0) {
      return res.status(400).json({ error: 'Invalid announcement ID.' });
    }

    const [newsRow] = await db
      .select()
      .from(newsAnnouncements)
      .where(eq(newsAnnouncements.id, newsId))
      .limit(1);

    if (!newsRow) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }

    if (newsRow.targetAudience === 'specific_users') {
      const allowed = isUserTargetedByNews(newsRow, {
        id: user.id,
        role: user.role,
        isNewUser: false,
        isPremiumUser: false,
      });
      if (!allowed) {
        return res.status(404).json({ error: 'Announcement not found.' });
      }
    }

    await db
      .insert(newsDismissals)
      .values({
        newsId,
        userId: user.id,
        dismissedAt: new Date(),
      })
      .onConflictDoNothing({
        target: [newsDismissals.newsId, newsDismissals.userId],
      });

    res.json({ dismissed: true });
  } catch (error) {
    console.error('Error in POST /api/account/news/:id/dismiss:', error);
    res.status(500).json({ error: 'Failed to dismiss announcement.' });
  }
});

export default router;
