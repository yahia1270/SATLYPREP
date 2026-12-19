import type { Response } from 'express';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  examAttempts,
  examModules,
  examQuestions,
  practiceSessions,
  questionAttempts,
} from '../../db/schema.ts';
import { isUserPremium } from './analytics.ts';

export type AccessLevel = 'None' | 'Own' | 'Own (Restricted)' | 'Public / Plan' | 'Plan' | 'Unlocked' | 'All' | 'Explicit Flow';

export interface TablePermissionRule {
  table: string;
  category:
    | 'Accounts & Auth'
    | 'Billing & Promos'
    | 'Curriculum & Content'
    | 'Practice & Exams'
    | 'Community & Feedback'
    | 'Referrals & Surveys';
  student: {
    read: string;
    insert: string;
    update: string;
    delete: string;
  };
  admin: {
    read: string;
    insert: string;
    update: string;
    delete: string;
  };
  enforcementSummary: string;
}

/**
 * Authoritative Backend RBAC Matrix covering every PostgreSQL table in src/db/schema.ts.
 * All enforcement happens strictly in Express middleware and route handlers; the frontend
 * only adapts UI presentation to server-enforced responses.
 */
export const DATABASE_RBAC_POLICY: TablePermissionRule[] = [
  {
    table: 'users',
    category: 'Accounts & Auth',
    student: {
      read: 'Own profile only (2FA secrets stripped)',
      insert: 'Verified auth auto-provision only with locked role="student"',
      update: 'Own safe profile fields only (role, ban, quotas, trialUsed, 2FA secrets locked)',
      delete: 'Own account only (DELETE /api/account/me)',
    },
    admin: {
      read: 'Manage all (2FA secrets stripped)',
      insert: 'Manage via auth/user flows',
      update: 'Manage roles, bans, profile, onboarding, quotas',
      delete: 'Delete non-permanent users',
    },
    enforcementSummary:
      'Enforced via requireAuth/requireAdmin, strict column whitelists in PATCH /api/account/me, and sanitizeAccountUser.',
  },
  {
    table: 'user_sessions',
    category: 'Accounts & Auth',
    student: {
      read: 'Own active sessions only (tokenHash never returned)',
      insert: 'System via verified Firebase ID token in POST /api/auth/session',
      update: 'System touch/2FA verification only',
      delete: 'Own sessions only (logout, logout-all, DELETE /api/auth/sessions/:id)',
    },
    admin: {
      read: 'Own active sessions (or revoke target on ban)',
      insert: 'System session minting',
      update: 'System 2FA verification',
      delete: 'Revoke own sessions + revoke banned user sessions',
    },
    enforcementSummary:
      'HttpOnly/Secure/SameSite cookie hashed with SHA-256; all session lookups scoped by userId.',
  },
  {
    table: 'banned_accounts',
    category: 'Accounts & Auth',
    student: {
      read: 'No direct access (403 ACCOUNT_BANNED when blocked)',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Ban email/account',
      update: 'Upsert ban reason',
      delete: 'Unblock email/account',
    },
    enforcementSummary:
      'All management endpoints sit behind requireAuth + requireAdmin; resolveAuth enforces ban check on every request.',
  },
  {
    table: 'subscriptions',
    category: 'Billing & Promos',
    student: {
      read: 'Own subscription status only (GET /api/subscriptions/me, read-only)',
      insert: 'System-only via verified Paymob webhook, 100% promo, or atomic 1-time 3-day trial',
      update: 'Own cancellation scheduling only (POST /api/subscriptions/cancel)',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Grant/assign subscription plan',
      update: 'Update plan, status, and expiration',
      delete: 'Cascade on user deletion',
    },
    enforcementSummary:
      'Students cannot set plan="premium" or period dates; Paymob webhooks verify HMAC-SHA512, order amount/currency, and manage recurring renewals, grace periods, cancellations, and refunds automatically.',
  },
  {
    table: 'payments',
    category: 'Billing & Promos',
    student: {
      read: 'Own payment history & own payment status only (never stores card numbers or CVVs)',
      insert: 'System-only via POST /api/payments/create or verified Paymob renewal webhooks',
      update: 'System-only status update on verified webhook/refund',
      delete: 'None',
    },
    admin: {
      read: 'Revenue summary & billing management',
      insert: 'System ledger only',
      update: 'Admin refund triage',
      delete: 'Cascade on user deletion',
    },
    enforcementSummary:
      'Scoped strictly by req.dbUser.id; enforces unique specialReference and paymobTransactionId plus constant-time HMAC verification.',
  },
  {
    table: 'payment_events',
    category: 'Billing & Promos',
    student: {
      read: 'None',
      insert: 'None (verified Paymob webhook idempotency ledger only)',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Audit webhook deliveries via billing/security diagnostics',
      insert: 'System-only on verified Paymob webhook',
      update: 'None (immutable webhook event ledger)',
      delete: 'None',
    },
    enforcementSummary:
      'Unique eventId guarantees duplicate Paymob webhooks never double-credit or double-extend subscriptions.',
  },
  {
    table: 'subscription_history',
    category: 'Billing & Promos',
    student: {
      read: 'Own subscription lifecycle history only (GET /api/subscriptions/history)',
      insert: 'System-only on activation, renewal, failure, cancellation, or expiration',
      update: 'None',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'View subscription history audits',
      insert: 'System-only',
      update: 'None',
      delete: 'Cascade on user deletion',
    },
    enforcementSummary:
      'Scoped strictly to req.dbUser.id for read-only billing timeline visibility.',
  },
  {
    table: 'subjects',
    category: 'Curriculum & Content',
    student: {
      read: 'Read-only public catalog',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Seed/manage',
      update: 'Manage',
      delete: 'Manage',
    },
    enforcementSummary: 'No student write endpoints exist.',
  },
  {
    table: 'domains',
    category: 'Curriculum & Content',
    student: {
      read: 'Read-only public catalog',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Seed/manage',
      update: 'Manage',
      delete: 'Manage',
    },
    enforcementSummary: 'No student write endpoints exist.',
  },
  {
    table: 'topics',
    category: 'Curriculum & Content',
    student: {
      read: 'Read-only public catalog',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Create under /api/admin/curriculum/topics',
      update: 'Update under /api/admin/curriculum/topics/:id',
      delete: 'Manage',
    },
    enforcementSummary: 'Curriculum writes strictly requireAdmin.',
  },
  {
    table: 'questions',
    category: 'Curriculum & Content',
    student: {
      read: 'Published & plan-allowed only (correctChoice & explanation strictly withheld until solved/revealed/completed)',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all (including drafts, answer keys, CSV export)',
      insert: 'Create & bulk import',
      update: 'Edit content, status, and plan gating',
      delete: 'Single & bulk delete',
    },
    enforcementSummary:
      'canAccessQuestion enforces isPublished + isPremium; answers withheld until submitted/revealed or exam/rush completed.',
  },
  {
    table: 'answer_choices',
    category: 'Curriculum & Content',
    student: {
      read: 'Choice text for accessible published questions only (wrongExplanation withheld until permitted)',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Create with question',
      update: 'Edit choice text & hints',
      delete: 'Cascade on question deletion',
    },
    enforcementSummary:
      'wrongExplanation omitted in practice start, exam modules, rush active rounds, and unattempted bookmarks.',
  },
  {
    table: 'daily_questions',
    category: 'Curriculum & Content',
    student: {
      read: 'Published non-premium daily prompt previews only',
      insert: 'System-selected non-premium pair only',
      update: 'System repair if pair unpublished',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'System / Manage',
      update: 'Manage',
      delete: 'Manage',
    },
    enforcementSummary:
      'getOrCreateDailyPair selects from isPublished=true and isPremium=false.',
  },
  {
    table: 'rush_settings',
    category: 'Curriculum & Content',
    student: {
      read: 'Read-only public/effective FLASH presets, pricing & quota limits',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Initialize defaults',
      update: 'Update pricing, limits, and FLASH presets',
      delete: 'None',
    },
    enforcementSummary:
      'Only /api/admin/rush-settings (protected by requireAuth + requireAdmin) modifies configuration.',
  },
  {
    table: 'bookmarks',
    category: 'Practice & Exams',
    student: {
      read: 'Own bookmarks only (answers locked unless question attempted or revealed)',
      insert: 'Own accessible published questions up to free quota',
      update: 'None',
      delete: 'Own bookmarks only',
    },
    admin: {
      read: 'Own bookmarks / Manage',
      insert: 'Own bookmarks without quota block',
      update: 'None',
      delete: 'Own bookmarks',
    },
    enforcementSummary:
      'Scoped by userId; validates question access & freeBookmarkLimit; GET /bookmarks enforces getPermittedAnswerQuestionIds.',
  },
  {
    table: 'question_annotations',
    category: 'Practice & Exams',
    student: {
      read: 'Own highlights and notes only',
      insert: 'Own highlights/notes on accessible published questions',
      update: 'Own highlights/notes only',
      delete: 'Own highlights/notes only',
    },
    admin: {
      read: 'Own annotations',
      insert: 'Own annotations',
      update: 'Own annotations',
      delete: 'Own annotations',
    },
    enforcementSummary:
      'Every query filters by userId; PUT verifies question exists & is accessible to the user plan.',
  },
  {
    table: 'practice_sessions',
    category: 'Practice & Exams',
    student: {
      read: 'Own practice sessions only',
      insert: 'Own sessions via POST /api/question-bank/practice/start & /daily/start',
      update: 'System grading/reveal tracking on own sessions only',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'Manage / aggregate telemetry',
      insert: 'Own sessions',
      update: 'Own sessions',
      delete: 'Manage',
    },
    enforcementSummary:
      'submit/reveal/complete verify session.userId === userId AND questionIdsJson includes questionId.',
  },
  {
    table: 'question_attempts',
    category: 'Practice & Exams',
    student: {
      read: 'Own attempts & aggregated mistakes/stats only',
      insert: 'System-recorded when answering valid in-session/in-module questions',
      update: 'None (immutable grading log)',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'Manage / overview telemetry',
      insert: 'System-recorded',
      update: 'None',
      delete: 'Manage',
    },
    enforcementSummary:
      'No direct client writes; inserts only occur after server-side validation of session/module membership.',
  },
  {
    table: 'rush_sessions',
    category: 'Practice & Exams',
    student: {
      read: 'Own sessions only; answer review blocked while status="in_progress"',
      insert: 'Own FLASH sessions up to freeDailyLimit',
      update: 'System completion & attempt counters on own sessions',
      delete: 'System discard when finishing with 0 answered items',
    },
    admin: {
      read: 'Own sessions & platform overview counts',
      insert: 'Own sessions without daily cap',
      update: 'Own sessions',
      delete: 'System discard / Manage',
    },
    enforcementSummary:
      'GET /api/rush/:sessionId rejects in_progress sessions for non-admins with 403 SESSION_IN_PROGRESS.',
  },
  {
    table: 'rush_session_answers',
    category: 'Practice & Exams',
    student: {
      read: 'Own completed session answers only',
      insert: 'Once per question inside own in_progress FLASH session (questionIdsJson validated)',
      update: 'None (one answer per question)',
      delete: 'Cascade on discarded session',
    },
    admin: {
      read: 'Own session answers / Manage',
      insert: 'Own sessions',
      update: 'None',
      delete: 'Cascade',
    },
    enforcementSummary:
      'POST /api/rush/:sessionId/answer verifies ownership, status="in_progress", and session.questionIdsJson membership.',
  },
  {
    table: 'exams',
    category: 'Curriculum & Content',
    student: {
      read: 'Published exam metadata only (locked flag applied if isPremium)',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all (including unpublished)',
      insert: 'Create adaptive exams',
      update: 'Edit metadata, premium gating, publish state',
      delete: 'Manage',
    },
    enforcementSummary:
      'GET/POST /api/exams filter isPublished=true for students and require active subscription for exam.isPremium.',
  },
  {
    table: 'exam_modules',
    category: 'Curriculum & Content',
    student: {
      read: 'Published exam module metadata & active module questions during attempt',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Created with exam',
      update: 'Update routingThresholdPct via PATCH /api/admin/exams/:id',
      delete: 'Cascade with exam',
    },
    enforcementSummary:
      'Module transitions and routing happen exclusively server-side inside submit-module.',
  },
  {
    table: 'exam_questions',
    category: 'Curriculum & Content',
    student: {
      read: 'Questions in currently active exam module only (no answers)',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Inspect module assignments',
      insert: 'Assign questions during exam creation',
      update: 'Manage',
      delete: 'Cascade with exam/module',
    },
    enforcementSummary:
      'POST /answer validates that questionId belongs to the currently active exam module.',
  },
  {
    table: 'exam_attempts',
    category: 'Practice & Exams',
    student: {
      read: 'Own exam attempts only; /results blocked until status="completed"',
      insert: 'Start published/plan-permitted exam',
      update: 'System module progression & score calculation only',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'Manage & overview counts',
      insert: 'Own test runs',
      update: 'Own runs',
      delete: 'Manage',
    },
    enforcementSummary:
      'GET /attempts/:attemptId/results blocks in_progress attempts with 403 EXAM_IN_PROGRESS.',
  },
  {
    table: 'exam_answers',
    category: 'Practice & Exams',
    student: {
      read: 'Own selectedChoice during active module; full review only after attempt completed',
      insert: 'Save/flag answer for currently active module & verified module question only',
      update: 'Change selectedChoice/flag while module is active only',
      delete: 'Cascade on attempt deletion',
    },
    admin: {
      read: 'Own/Manage',
      insert: 'Own runs',
      update: 'Own runs',
      delete: 'Cascade',
    },
    enforcementSummary:
      'Enforces attempt.userId === userId, attempt.status==="in_progress", moduleId === currentModule.id, and exam_questions membership.',
  },
  {
    table: 'reported_questions',
    category: 'Community & Feedback',
    student: {
      read: 'None',
      insert: 'Report accessible published questions only',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Review all reports',
      insert: 'Submit report',
      update: 'Update report triage status',
      delete: 'Cascade',
    },
    enforcementSummary:
      'Students can only submit reports for valid published accessible questions; list/triage requires requireAdmin.',
  },
  {
    table: 'study_plans',
    category: 'Community & Feedback',
    student: {
      read: 'Own study plan only',
      insert: 'Own study plan only',
      update: 'Own study plan only',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'Own study plan',
      insert: 'Own study plan',
      update: 'Own study plan',
      delete: 'Cascade',
    },
    enforcementSummary:
      'GET/PUT /api/account/study-plan scoped strictly to req.dbUser.id with explicit column whitelist.',
  },
  {
    table: 'surveys',
    category: 'Referrals & Surveys',
    student: {
      read: 'Active eligible surveys only',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all surveys & analytics',
      insert: 'Create surveys',
      update: 'Edit surveys & popup settings',
      delete: 'Delete surveys',
    },
    enforcementSummary: 'Admin CRUD mounted under /api/admin/surveys (requireAuth + requireAdmin).',
  },
  {
    table: 'survey_questions',
    category: 'Referrals & Surveys',
    student: {
      read: 'Questions belonging to active eligible surveys only',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Manage all',
      insert: 'Add survey questions',
      update: 'Edit survey questions',
      delete: 'Remove survey questions',
    },
    enforcementSummary: 'Validated by adminSurveysRouter under requireAdmin.',
  },
  {
    table: 'survey_responses',
    category: 'Referrals & Surveys',
    student: {
      read: 'Own response to active surveys only',
      insert: 'Submit own response once (or edit if survey.allowEdit=true)',
      update: 'Own response only when survey.allowEdit=true',
      delete: 'None',
    },
    admin: {
      read: 'View full survey response reports',
      insert: 'Submit response',
      update: 'Own response if allowEdit',
      delete: 'Cascade on survey/user delete',
    },
    enforcementSummary:
      'Unique (surveyId, userId) index plus backend allowEdit and targetAudience enforcement.',
  },
  {
    table: 'referral_codes',
    category: 'Referrals & Surveys',
    student: {
      read: 'Own referral code + public code validity preview (displayName only)',
      insert: 'Generate/rotate own referral code',
      update: 'Deactivate previous own code when regenerating',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'Own/Manage',
      insert: 'Own referral code',
      update: 'Own referral code',
      delete: 'Cascade',
    },
    enforcementSummary:
      'Validation preview exposes zero PII; generation is transactionally scoped to req.dbUser.id.',
  },
  {
    table: 'referrals',
    category: 'Referrals & Surveys',
    student: {
      read: 'Own referral history (masked emails) & own referrer attribution only',
      insert: 'System claim only for <24h new non-self account (atomic anti-duplicate constraints)',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Own referral history / Manage',
      insert: 'System claim only',
      update: 'None',
      delete: 'None',
    },
    enforcementSummary:
      'Enforces non-self check, <24h window, unique email/userId constraints, and transactionally credits referrer.',
  },
  {
    table: 'discount_codes',
    category: 'Billing & Promos',
    student: {
      read: 'Validate single code eligibility against chosen plan only (cannot list all codes)',
      insert: 'None',
      update: 'System atomic usedCount increment on confirmed redemption only',
      delete: 'None',
    },
    admin: {
      read: 'Manage all discount codes',
      insert: 'Create discount codes',
      update: 'Edit code rules, caps, active status',
      delete: 'Delete discount codes',
    },
    enforcementSummary:
      'Students cannot list codes; atomic conditional SQL prevents exceeding maxUses.',
  },
  {
    table: 'discount_redemptions',
    category: 'Billing & Promos',
    student: {
      read: 'Own per-user usage count checked server-side during validation/checkout',
      insert: 'System-only during checkout / 100% promo redemption',
      update: 'System pending -> redeemed transition on verified Paymob callback',
      delete: 'Cascade on code/user deletion',
    },
    admin: {
      read: 'Manage / audit',
      insert: 'System-only',
      update: 'System-only',
      delete: 'Cascade',
    },
    enforcementSummary:
      'All writes occur server-side within billing transactions.',
  },
  {
    table: 'checkout_orders',
    category: 'Billing & Promos',
    student: {
      read: 'None directly (server-authored checkout verification only)',
      insert: 'System-only during POST /api/account/billing/checkout',
      update: 'System-only during verified Paymob webhook (paid/failed/refunded/voided)',
      delete: 'Cascade on user deletion',
    },
    admin: {
      read: 'Billing & order audit',
      insert: 'System-only',
      update: 'System/admin refund triage',
      delete: 'Cascade on user deletion',
    },
    enforcementSummary:
      'Stores server-computed EGP totals and merchantOrderId expectations (zero card/CVV data) to validate webhook amount and currency.',
  },
  {
    table: 'security_audit_logs',
    category: 'Accounts & Auth',
    student: {
      read: 'None (admins only)',
      insert: 'System audit logger only (rate limits, payment anomalies & bulk-extraction alerts)',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'View paginated security & bulk-download audit logs',
      insert: 'System audit logger only',
      update: 'None (immutable audit trail)',
      delete: 'None (immutable audit trail)',
    },
    enforcementSummary:
      'No client write endpoints; GET /api/admin/security-logs sits behind requireAuth + requireAdmin.',
  },
  {
    table: 'rate_limit_buckets',
    category: 'Accounts & Auth',
    student: {
      read: 'None',
      insert: 'System rate limiter only (one row per limit and hashed key)',
      update: 'System rate limiter only',
      delete: 'None',
    },
    admin: {
      read: 'None (no admin endpoint)',
      insert: 'System-only',
      update: 'System-only',
      delete: 'System cleanup of expired rows',
    },
    enforcementSummary:
      'Shared rate-limit counters for every server instance; keys are SHA-256 hashes, so no IPs or emails are stored. No client endpoints.',
  },
  {
    table: 'admin_passkeys',
    category: 'Accounts & Auth',
    student: {
      read: 'None',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'Own passkeys only (GET /api/auth/passkeys)',
      insert: 'Own only, from a 2FA-verified session with the admin gate unlocked (POST /api/auth/passkeys/register/verify)',
      update: 'System-only (sign counter and last use on verification)',
      delete: 'Own only, from a 2FA-verified session (DELETE /api/auth/passkeys/:id); all removed when 2FA is disabled',
    },
    enforcementSummary:
      'WebAuthn public keys for administrator passkey 2FA. Only public keys are stored. Usable only while authenticator-app 2FA stays enabled.',
  },
  {
    table: 'webauthn_challenges',
    category: 'Accounts & Auth',
    student: {
      read: 'None',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'None (no admin endpoint)',
      insert: 'System-only (passkey options endpoints, bound to the current session)',
      update: 'None',
      delete: 'System-only (consumed once on verification; expired rows removed)',
    },
    enforcementSummary:
      'Single-use, 5-minute WebAuthn challenges bound to the sign-in session that requested them. No client read endpoints.',
  },
  {
    table: 'ended_sign_ins',
    category: 'Accounts & Auth',
    student: {
      read: 'None',
      insert: 'Own sign-ins only (logout, DELETE /api/auth/sessions/:id, POST /api/auth/password-changed)',
      update: 'None',
      delete: 'None (removed with the account)',
    },
    admin: {
      read: 'None (no admin endpoint)',
      insert: 'Own sign-ins only',
      update: 'None',
      delete: 'None (removed with the account)',
    },
    enforcementSummary:
      'Firebase sign-ins (user + auth_time) that were signed out; their leftover tokens are refused by requireAuth and POST /api/auth/session. No client read endpoints.',
  },
  {
    table: 'student_grade_images',
    category: 'Community & Feedback',
    student: {
      read: 'Published watermarked student grade entries only (GET /api/student-grades)',
      insert: 'None',
      update: 'None',
      delete: 'None',
    },
    admin: {
      read: 'View published and draft grade entries',
      insert: 'Upload validated PNG/JPEG/WebP watermarked grade images',
      update: 'Edit grade metadata, sort order, and publish state',
      delete: 'Delete grade entries',
    },
    enforcementSummary:
      'All upload/edit/delete routes sit behind requireAuth + requireAdmin with magic-byte MIME validation and binary image serving.',
  },
];

export interface AdminPrivilegeUser {
  role?: string | null;
  twoFactorEnabled?: boolean | null;
}

export function isAdminUser(
  user?: AdminPrivilegeUser | null,
  twoFactorVerified?: boolean,
  adminGateVerified?: boolean
): boolean {
  if (user?.role !== 'admin') return false;
  // Admin powers (drafts, answer keys, other users' data) require enrolled AND verified 2FA.
  if (!user.twoFactorEnabled || !twoFactorVerified) return false;
  if (!adminGateVerified) return false;
  return true;
}

export async function hasPremiumEntitlement(
  userId: number,
  adminUser?: AdminPrivilegeUser | null,
  twoFactorVerified?: boolean,
  adminGateVerified?: boolean
): Promise<boolean> {
  if (isAdminUser(adminUser, twoFactorVerified, adminGateVerified)) return true;
  // Unlimited *study* access for every admin account, even before the admin gate is unlocked.
  // (Admin powers such as drafts and answer keys still require isAdminUser().)
  if (adminUser?.role === 'admin') return true;
  return isUserPremium(userId);
}

export function canAccessQuestion(
  question: { isPublished: boolean; isPremium: boolean; approvalStatus?: string | null },
  opts: { isAdmin: boolean; hasPremium: boolean }
): boolean {
  if (opts.isAdmin) return true;
  if (question.approvalStatus && question.approvalStatus !== 'approved') return false;
  if (!question.isPublished) return false;
  if (question.isPremium && !opts.hasPremium) return false;
  return true;
}

export function isSessionQuestionIdValid(questionIdsJson: unknown, questionId: number): boolean {
  if (!Array.isArray(questionIdsJson)) return false;
  return questionIdsJson.some((id) => Number(id) === questionId);
}

export function parsePositiveIntId(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

/**
 * Returns the subset of questionIds whose answer keys and explanations the student is permitted
 * to inspect (because they have already submitted an attempt or explicitly revealed the answer).
 */
export async function getPermittedAnswerQuestionIds(
  userId: number,
  questionIds: number[]
): Promise<Set<number>> {
  const permitted = new Set<number>();
  if (questionIds.length === 0) return permitted;

  const targetSet = new Set(questionIds);

  const [attemptedRows, sessionRows] = await Promise.all([
    db
      .select({ questionId: questionAttempts.questionId })
      .from(questionAttempts)
      .where(
        and(
          eq(questionAttempts.userId, userId),
          inArray(questionAttempts.questionId, questionIds)
        )
      ),
    db
      .select({ configJson: practiceSessions.configJson })
      .from(practiceSessions)
      .where(eq(practiceSessions.userId, userId)),
  ]);

  for (const row of attemptedRows) {
    permitted.add(row.questionId);
  }

  for (const s of sessionRows) {
    const cfg = (s.configJson || {}) as { revealedIds?: unknown };
    if (Array.isArray(cfg.revealedIds)) {
      for (const rawId of cfg.revealedIds) {
        const qId = Number(rawId);
        if (Number.isInteger(qId) && targetSet.has(qId)) {
          permitted.add(qId);
        }
      }
    }
  }

  // Never treat answers to a live exam's questions as viewable, whatever happened before.
  const locked = await getExamLockedQuestionIds(userId);
  for (const id of locked) permitted.delete(id);

  return permitted;
}

/**
 * Questions of every full-length exam the user currently has IN PROGRESS. Exams are built from
 * question-bank questions, so while an attempt is running no practice / FLASH / review endpoint
 * may reveal, grade or explain these questions. Derived only from the database (the exam attempt
 * status), so nothing the client sends can switch "exam mode" off.
 */
/**
 * An attempt left 'in_progress' (browser closed, never finished) must not lock questions forever:
 * only attempts started within this window lock. A full test lasts about 2.5 hours; untimed and
 * paused attempts get a generous 24 hours. Restarting a test also marks the old attempt 'abandoned'.
 */
export const EXAM_LOCK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function getExamLockedQuestionIds(
  userId: number,
  now: Date = new Date()
): Promise<Set<number>> {
  const cutoff = new Date(now.getTime() - EXAM_LOCK_MAX_AGE_MS);
  const rows = await db
    .selectDistinct({ questionId: examQuestions.questionId })
    .from(examAttempts)
    .innerJoin(examModules, eq(examModules.examId, examAttempts.examId))
    .innerJoin(examQuestions, eq(examQuestions.moduleId, examModules.id))
    .where(
      and(
        eq(examAttempts.userId, userId),
        eq(examAttempts.status, 'in_progress'),
        gt(examAttempts.startedAt, cutoff)
      )
    );
  return new Set(rows.map((r) => r.questionId));
}

export function sendExamQuestionLocked(res: Response) {
  return res.status(403).json({
    error:
      'This question is part of a full-length practice test you have in progress. Finish the test to see its answers and explanations.',
    code: 'EXAM_QUESTION_LOCKED',
  });
}
