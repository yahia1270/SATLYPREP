import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  memberNumber: integer('member_number'),
  email: text('email').notNull(),
  canonicalEmail: text('canonical_email'),
  displayName: text('display_name').notNull().default('Student'),
  usernameUpdatedAt: timestamp('username_updated_at'),
  photoUrl: text('photo_url'),
  role: text('role').notNull().default('student'), // 'student' | 'admin'
  trialUsed: boolean('trial_used').notNull().default(false),
  trialStartedAt: timestamp('trial_started_at'),
  trialExpiresAt: timestamp('trial_expires_at'),
  signupRiskScore: integer('signup_risk_score').notNull().default(0),
  hideFromLeaderboard: boolean('hide_from_leaderboard').notNull().default(false),
  forceOnLeaderboard: boolean('force_on_leaderboard').notNull().default(false),
  leaderboardBonusPoints: integer('leaderboard_bonus_points').notNull().default(0),
  isBanned: boolean('is_banned').notNull().default(false),
  banReason: text('ban_reason'),
  bannedAt: timestamp('banned_at'),
  targetScore: integer('target_score').notNull().default(1450),
  previousScore: integer('previous_score'),
  gradeLevel: text('grade_level'),
  focusSection: text('focus_section'),
  weeklyStudyHours: integer('weekly_study_hours'),
  studyGoal: text('study_goal').notNull().default('Reach 1450+ on the Digital SAT'),
  dailyQuestionGoal: integer('daily_question_goal').notNull().default(15),
  examDate: text('exam_date'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  onboardingCompletedAt: timestamp('onboarding_completed_at'),
  lastDailyPromptDate: text('last_daily_prompt_date'),
  customDailyQuestionLimit: integer('custom_daily_question_limit'),
  customDailyRushLimit: integer('custom_daily_rush_limit'),
  customBookmarkLimit: integer('custom_bookmark_limit'),
  emailVerified: boolean('email_verified').notNull().default(false),
  sessionInvalidatedBefore: timestamp('session_invalidated_before'),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  twoFactorSecretEnc: text('two_factor_secret_enc'),
  twoFactorPendingSecretEnc: text('two_factor_pending_secret_enc'),
  twoFactorBackupHashesJson: jsonb('two_factor_backup_hashes_json')
    .$type<string[]>()
    .notNull()
    .default([]),
  twoFactorEnabledAt: timestamp('two_factor_enabled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('users_canonical_email_idx').on(table.canonicalEmail),
  // One account per email, case-insensitive. Created at startup by ensureUserEmailUniqueIndex()
  // only when existing data has no duplicates (src/db/emailUniqueness.ts).
  uniqueIndex('users_email_lower_unique_idx').on(sql`lower(${table.email})`),
]);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull(),
    userAgent: text('user_agent').notNull().default('Unknown device'),
    ipAddress: text('ip_address').notNull().default(''),
    twoFactorVerified: boolean('two_factor_verified').notNull().default(false),
    emailLoginVerified: boolean('email_login_verified').notNull().default(true),
    adminGateVerified: boolean('admin_gate_verified').notNull().default(false),
    adminGateVerifiedAt: timestamp('admin_gate_verified_at'),
    // Firebase `auth_time` (seconds) of the sign-in that created this session. Lets a cookie-less
    // Bearer request use ONLY the session from its own sign-in, never another device's session.
    firebaseAuthTime: bigint('firebase_auth_time', { mode: 'number' }),
    // Keyed hash of the server-issued `satly_device` cookie (anti-abuse signal; never the raw id).
    deviceIdHash: text('device_id_hash'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => [
    uniqueIndex('user_sessions_token_hash_idx').on(table.tokenHash),
    index('user_sessions_user_idx').on(table.userId, table.expiresAt),
  ]
);

// Single-use, short-lived proof that a sign-in or registration passed the server-side checks
// (rate limits, Turnstile, ban/disposable/password policy). Required by POST /api/auth/session for
// password accounts, so calling Firebase Auth directly cannot bypass those checks.
export const authTickets = pgTable(
  'auth_tickets',
  {
    id: serial('id').primaryKey(),
    kind: text('kind').notNull(), // 'login' | 'register'
    ticketHash: text('ticket_hash').notNull(),
    email: text('email').notNull(),
    ipAddress: text('ip_address').notNull().default(''),
    riskScore: integer('risk_score').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
  },
  (table) => [
    uniqueIndex('auth_tickets_hash_idx').on(table.ticketHash),
    index('auth_tickets_expires_idx').on(table.expiresAt),
  ]
);

// Rate-limit counters shared by every server instance (src/server/middleware/sharedRateLimitStore.ts).
// One row per bucket + hashed key; hits holds the ms timestamps of allowed attempts still inside the
// window. Rows past expires_at_ms are deleted in small batches by the app.
// Firebase sign-ins (user + Firebase `auth_time`) that were ended by signing out, by revoking that
// device on the Security page, or by a password change. A Firebase ID token or refresh token from an
// ended sign-in keeps passing Firebase's own checks, so the server refuses it here instead: it can no
// longer open a new session (POST /api/auth/session) or call the API with a Bearer header.
// See docs/security/SIGN_OUT_TOKENS.md.
export const endedSignIns = pgTable(
  'ended_sign_ins',
  {
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    firebaseAuthTime: bigint('firebase_auth_time', { mode: 'number' }).notNull(),
    reason: text('reason').notNull().default('logout'),
    endedAt: timestamp('ended_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.firebaseAuthTime], name: 'ended_sign_ins_pkey' }),
    index('ended_sign_ins_ended_at_idx').on(table.endedAt),
  ]
);

// Administrator passkeys (WebAuthn): a second way to pass admin two-factor verification, for
// example with Windows Hello on a PC. Only the public key is stored. A passkey works only while
// the admin's authenticator-app 2FA stays enabled; that 2FA and its backup codes are the recovery.
export const adminPasskeys = pgTable(
  'admin_passkeys',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    credentialId: text('credential_id').notNull(), // base64url
    publicKey: text('public_key').notNull(), // base64url COSE public key
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    transportsJson: jsonb('transports_json').$type<string[]>().notNull().default([]),
    deviceType: text('device_type').notNull().default('singleDevice'),
    backedUp: boolean('backed_up').notNull().default(false),
    name: text('name').notNull().default('Passkey'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastUsedAt: timestamp('last_used_at'),
  },
  (table) => [
    uniqueIndex('admin_passkeys_credential_id_idx').on(table.credentialId),
    index('admin_passkeys_user_idx').on(table.userId),
  ]
);

// Single-use WebAuthn challenges, bound to the sign-in session that asked for them.
export const webauthnChallenges = pgTable(
  'webauthn_challenges',
  {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id')
      .references(() => userSessions.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    purpose: text('purpose').notNull(), // 'register' | 'authenticate'
    challenge: text('challenge').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [
    index('webauthn_challenges_session_idx').on(table.sessionId, table.purpose),
    index('webauthn_challenges_expires_idx').on(table.expiresAt),
  ]
);

export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    bucket: text('bucket').notNull(),
    keyHash: text('key_hash').notNull(),
    hits: bigint('hits', { mode: 'number' }).array().notNull().default(sql`'{}'::bigint[]`),
    lastAllowed: boolean('last_allowed').notNull().default(true),
    expiresAtMs: bigint('expires_at_ms', { mode: 'number' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.bucket, table.keyHash], name: 'rate_limit_buckets_pkey' }),
    index('rate_limit_buckets_expires_idx').on(table.expiresAtMs),
  ]
);

export const adminGateSettings = pgTable('admin_gate_settings', {
  id: serial('id').primaryKey(),
  codeHash: text('code_hash').notNull(),
  supportEmail: text('support_email').notNull().default('satlysupport@gmail.com'),
  alertPhone: text('alert_phone').notNull().default('0114105591'),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedByEmail: text('updated_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminGateSmsChallenges = pgTable(
  'admin_gate_sms_challenges',
  {
    id: serial('id').primaryKey(),
    requestedByUserId: integer('requested_by_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    otpHash: text('otp_hash').notNull(),
    targetEmail: text('target_email').notNull().default('satlysupport@gmail.com'),
    targetPhone: text('target_phone').notNull().default('0114105591'),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('admin_gate_sms_user_created_idx').on(table.requestedByUserId, table.createdAt),
  ]
);

export const trialPhoneClaims = pgTable(
  'trial_phone_claims',
  {
    id: serial('id').primaryKey(),
    phoneNormalized: text('phone_normalized').notNull().unique(),
    phoneMasked: text('phone_masked').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    userEmail: text('user_email').notNull(),
    verificationMethod: text('verification_method').notNull().default('firebase_otp'),
    claimedAt: timestamp('claimed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('trial_phone_claims_phone_idx').on(table.phoneNormalized),
    index('trial_phone_claims_user_idx').on(table.userId),
  ]
);

export const trialPhoneOtpChallenges = pgTable(
  'trial_phone_otp_challenges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    phoneNormalized: text('phone_normalized').notNull(),
    otpHash: text('otp_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('trial_phone_otp_user_created_idx').on(table.userId, table.createdAt),
    index('trial_phone_otp_phone_created_idx').on(table.phoneNormalized, table.createdAt),
  ]
);

export const trialClaims = pgTable(
  'trial_claims',
  {
    id: serial('id').primaryKey(),
    canonicalEmail: text('canonical_email').notNull().unique(),
    email: text('email').notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    ipHash: text('ip_hash'),
    deviceFingerprintHash: text('device_fingerprint_hash'),
    // Keyed hash of the server-issued `satly_device` cookie.
    deviceIdHash: text('device_id_hash'),
    riskScore: integer('risk_score').notNull().default(0),
    riskReasonsJson: jsonb('risk_reasons_json').$type<string[]>().notNull().default([]),
    trialStartedAt: timestamp('trial_started_at').notNull(),
    trialExpiresAt: timestamp('trial_expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('trial_claims_canonical_email_idx').on(table.canonicalEmail),
    index('trial_claims_user_idx').on(table.userId),
    index('trial_claims_ip_created_idx').on(table.ipHash, table.createdAt),
    index('trial_claims_fp_created_idx').on(table.deviceFingerprintHash, table.createdAt),
  ]
);

export const emailLoginChallenges = pgTable(
  'email_login_challenges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id')
      .references(() => userSessions.id, { onDelete: 'cascade' })
      .notNull(),
    otpHash: text('otp_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('email_login_challenges_session_idx').on(table.sessionId, table.createdAt),
  ]
);

/**
 * Small key/value store for platform-wide settings that were added after launch. Kept in its own
 * table (instead of new columns on existing tables) so a missing migration can't break reads of
 * core tables: helpers fall back to safe defaults when the table doesn't exist yet.
 */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: jsonb('value_json').notNull().default({}),
  updatedByEmail: text('updated_by_email'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const bannedAccounts = pgTable('banned_accounts', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  uid: text('uid'),
  reason: text('reason'),
  bannedByEmail: text('banned_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  plan: text('plan').notNull().default('free'), // 'free' | 'premium'
  planId: text('plan_id'), // 'free' | '1m' | '3m' | '6m' | '12m' | 'recurring_monthly' | 'recurring_yearly' | 'exam:YYYY-MM-DD' | 'trial'
  billingType: text('billing_type').notNull().default('one_time'), // 'one_time' | 'recurring'
  status: text('status').notNull().default('active'), // 'active' | 'trialing' | 'past_due' | 'suspended' | 'canceled' | 'expired' | 'refunded'
  provider: text('provider').notNull().default('free'), // 'free' | 'paymob' | 'paddle' | 'trial' | 'discount' | 'admin' | 'admin_timed'
  externalCustomerId: text('external_customer_id'),
  externalSubscriptionId: text('external_subscription_id'),
  paymobSubscriptionId: text('paymob_subscription_id'),
  paymobPlanId: text('paymob_plan_id'),
  autoRenew: boolean('auto_renew').notNull().default(false),
  currentPeriodStart: timestamp('current_period_start').defaultNow(),
  currentPeriodEnd: timestamp('current_period_end'),
  cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
  cancelledAt: timestamp('cancelled_at'),
  gracePeriodEndsAt: timestamp('grace_period_ends_at'),
  // Paddle plans only, mirrored from the subscription as Paddle last reported it: the price and
  // product on it, and any change Paddle has scheduled ('cancel' | 'pause' | 'resume') with its date.
  externalPriceId: text('external_price_id'),
  externalProductId: text('external_product_id'),
  scheduledChangeAction: text('scheduled_change_action'),
  scheduledChangeAt: timestamp('scheduled_change_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/**
 * Paddle customers, mirrored from signed customer.* webhooks (and linked to a student when one of
 * their Paddle subscriptions is). Keyed on Paddle's customer id, so repeated or out-of-order events
 * upsert the same row. Kept, unlinked, when the account is deleted, like payment records.
 */
export const paddleCustomers = pgTable(
  'paddle_customers',
  {
    customerId: text('customer_id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    email: text('email'),
    status: text('status'), // Paddle's: 'active' | 'archived'
    paddleUpdatedAt: timestamp('paddle_updated_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('paddle_customers_user_id_idx').on(table.userId)]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      // Kept (unlinked) when the account is deleted: payment records must be retained for
      // tax and accounting.
      .references(() => users.id, { onDelete: 'set null' }),
    subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    planId: text('plan_id'), // e.g. '1m' | '3m' | '6m' | '12m' | 'recurring_monthly' | 'recurring_yearly' | 'exam:YYYY-MM-DD'
    billingType: text('billing_type').notNull().default('one_time'), // 'one_time' | 'recurring'
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('EGP'),
    status: text('status').notNull().default('pending'), // 'pending' | 'succeeded' | 'failed' | 'canceled' | 'refunded' | 'refund_required' (paid, not activated: invalid discount)
    paymentMethod: text('payment_method'), // 'card' | 'wallet' | 'promo' | 'paymob'
    description: text('description').notNull(),
    externalInvoiceId: text('external_invoice_id'),
    paymobOrderId: text('paymob_order_id'),
    paymobTransactionId: text('paymob_transaction_id'),
    paymobIntentionId: text('paymob_intention_id'),
    paymobSubscriptionId: text('paymob_subscription_id'),
    specialReference: text('special_reference'),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_user_created_idx').on(table.userId, table.createdAt),
    uniqueIndex('payments_special_reference_idx').on(table.specialReference),
    uniqueIndex('payments_paymob_tx_id_idx').on(table.paymobTransactionId),
  ]
);

export const paymentEvents = pgTable(
  'payment_events',
  {
    id: serial('id').primaryKey(),
    eventId: text('event_id').notNull(),
    paymentId: integer('payment_id').references(() => payments.id, {
      onDelete: 'set null',
    }),
    subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    processedAt: timestamp('processed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payment_events_event_id_idx').on(table.eventId),
    index('payment_events_payment_id_idx').on(table.paymentId),
  ]
);

export const subscriptionHistory = pgTable(
  'subscription_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    paymentId: integer('payment_id').references(() => payments.id, {
      onDelete: 'set null',
    }),
    planId: text('plan_id').notNull(),
    billingType: text('billing_type').notNull().default('one_time'), // 'one_time' | 'recurring'
    status: text('status').notNull(),
    eventType: text('event_type').notNull(), // 'activated' | 'renewed' | 'payment_failed' | 'past_due_grace' | 'suspended' | 'cancel_scheduled' | 'canceled' | 'refunded' | 'expired' | 'trial_started' | 'admin_updated'
    startsAt: timestamp('starts_at'),
    expiresAt: timestamp('expires_at'),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('subscription_history_user_created_idx').on(table.userId, table.createdAt)]
);

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(), // 'reading-writing' | 'math'
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const domains = pgTable('domains', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const topics = pgTable('topics', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  domainId: integer('domain_id')
    .references(() => domains.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const questions = pgTable(
  'questions',
  {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  domainId: integer('domain_id')
    .references(() => domains.id, { onDelete: 'cascade' })
    .notNull(),
  topicId: integer('topic_id')
    .references(() => topics.id, { onDelete: 'cascade' })
    .notNull(),
  subtopic: text('subtopic'),
  difficulty: text('difficulty').notNull(), // 'easy' | 'medium' | 'hard' | 'boss'
  questionType: text('question_type').notNull().default('multiple_choice'),
  passageText: text('passage_text'),
  promptText: text('prompt_text').notNull(),
  diagramUrl: text('diagram_url'),
  correctChoice: text('correct_choice').notNull(), // 'A' | 'B' | 'C' | 'D'
  explanation: text('explanation').notNull(),
  hint: text('hint'),
  desmosImageUrl: text('desmos_image_url'),
  desmosGuideText: text('desmos_guide_text'),
  desmosGuideMediaUrl: text('desmos_guide_media_url'),
  desmosGuideMediaType: text('desmos_guide_media_type'),
  sourceInfo: text('source_info').notNull().default('SATLY Original'),
  isPublished: boolean('is_published').notNull().default(true),
  approvalStatus: text('approval_status').notNull().default('approved'), // 'approved' | 'waiting_for_approval'
  isPremium: boolean('is_premium').notNull().default(false),
  // Fine-grained SAT skill (e.g. "Linear equations in one variable"); null = use the topic name.
  skillTag: text('skill_tag'),
  // Seconds a well-paced student should spend; null = subject/difficulty default (src/lib/skillPacing.ts).
  expectedTimeSec: integer('expected_time_sec'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('questions_subject_published_idx').on(table.subjectId, table.isPublished),
    index('questions_topic_idx').on(table.topicId),
  ]
);

/** Uploaded figures for questions (served at /api/question-bank/diagrams/:id). */
export const questionDiagrams = pgTable('question_diagrams', {
  id: serial('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  imageDataBase64: text('image_data_base64').notNull(),
  altText: text('alt_text').notNull().default(''),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/** Uploaded Desmos solution photos/videos (served at /api/question-bank/desmos-media/:id). */
export const desmosGuideMedia = pgTable('desmos_guide_media', {
  id: serial('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  mediaKind: text('media_kind').notNull(), // 'image' | 'video'
  dataBase64: text('data_base64').notNull(),
  altText: text('alt_text').notNull().default(''),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const answerChoices = pgTable(
  'answer_choices',
  {
    id: serial('id').primaryKey(),
    questionId: integer('question_id')
      .references(() => questions.id, { onDelete: 'cascade' })
      .notNull(),
    label: text('label').notNull(), // 'A' | 'B' | 'C' | 'D'
    choiceText: text('choice_text').notNull(),
    wrongExplanation: text('wrong_explanation'),
  },
  (table) => [uniqueIndex('answer_choices_q_label_idx').on(table.questionId, table.label)]
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: integer('question_id')
      .references(() => questions.id, { onDelete: 'cascade' })
      .notNull(),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bookmarks_user_question_idx').on(table.userId, table.questionId)]
);

export const questionAnnotations = pgTable(
  'question_annotations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: integer('question_id')
      .references(() => questions.id, { onDelete: 'cascade' })
      .notNull(),
    highlightsJson: jsonb('highlights_json').notNull().default([]),
    noteText: text('note_text').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('question_annotations_user_question_idx').on(table.userId, table.questionId),
  ]
);

export const practiceSessions = pgTable(
  'practice_sessions',
  {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
  mode: text('mode').notNull(), // 'dynamic' | 'all_topics' | 'custom' | 'mistakes' | 'saved'
  configJson: jsonb('config_json').notNull().default({}),
  questionIdsJson: jsonb('question_ids_json').notNull().default([]),
  totalQuestions: integer('total_questions').notNull().default(0),
  correctCount: integer('correct_count').notNull().default(0),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('practice_sessions_user_started_idx').on(table.userId, table.startedAt),
  ]
);

export const questionAttempts = pgTable(
  'question_attempts',
  {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  sessionId: integer('session_id').references(() => practiceSessions.id, {
    onDelete: 'set null',
  }),
  sourceMode: text('source_mode').notNull().default('question_bank'), // 'question_bank' | 'rush' | 'exam'
  selectedChoice: text('selected_choice').notNull(),
  isCorrect: boolean('is_correct').notNull(),
  timeSpentMs: integer('time_spent_ms').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('question_attempts_user_created_idx').on(table.userId, table.createdAt),
    index('question_attempts_session_user_idx').on(table.sessionId, table.userId),
    index('question_attempts_user_question_idx').on(table.userId, table.questionId),
    // Admin per-question accuracy stats (first attempt per student per question).
    index('question_attempts_question_user_created_idx').on(table.questionId, table.userId, table.createdAt),
  ]
);

export const rushSessions = pgTable(
  'rush_sessions',
  {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subjectSlug: text('subject_slug').notNull(), // 'math' | 'reading-writing' | 'mixed'
  difficulty: text('difficulty').notNull().default('mixed'),
  questionCount: integer('question_count').notNull(),
  secondsPerQuestion: integer('seconds_per_question').notNull(),
  totalTimeLimitSec: integer('total_time_limit_sec').notNull(),
  totalAttempted: integer('total_attempted').notNull().default(0),
  correctCount: integer('correct_count').notNull().default(0),
  incorrectCount: integer('incorrect_count').notNull().default(0),
  expiredCount: integer('expired_count').notNull().default(0),
  totalTimeMs: integer('total_time_ms').notNull().default(0),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
  configJson: jsonb('config_json').notNull().default({}),
  questionIdsJson: jsonb('question_ids_json').notNull().default([]),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('rush_sessions_user_started_idx').on(table.userId, table.startedAt),
  ]
);

export const rushSessionAnswers = pgTable(
  'rush_session_answers',
  {
  id: serial('id').primaryKey(),
  rushSessionId: integer('rush_session_id')
    .references(() => rushSessions.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  questionOrder: integer('question_order').notNull(),
  selectedChoice: text('selected_choice'),
  isCorrect: boolean('is_correct').notNull().default(false),
  isExpired: boolean('is_expired').notNull().default(false),
  timeSpentMs: integer('time_spent_ms').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('rush_session_answers_session_idx').on(table.rushSessionId),
  ]
);

export const exams = pgTable('exams', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('Practice Papers'),
  tagsJson: jsonb('tags_json').$type<string[]>().notNull().default([]),
  sortOrder: integer('sort_order').notNull().default(0),
  estimatedDifficulty: text('estimated_difficulty').notNull().default('Standard Adaptive'),
  totalQuestions: integer('total_questions').notNull().default(98),
  totalDurationMinutes: integer('total_duration_minutes').notNull().default(134),
  isPremium: boolean('is_premium').notNull().default(false),
  isPublished: boolean('is_published').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const examModules = pgTable('exam_modules', {
  id: serial('id').primaryKey(),
  examId: integer('exam_id')
    .references(() => exams.id, { onDelete: 'cascade' })
    .notNull(),
  section: text('section').notNull(), // 'reading-writing' | 'math'
  moduleNumber: integer('module_number').notNull(), // 1 | 2
  variant: text('variant').notNull().default('base'), // 'base' | 'easier' | 'harder'
  title: text('title').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  questionCount: integer('question_count').notNull(),
  routingThresholdPct: integer('routing_threshold_pct').notNull().default(65),
});

export const examQuestions = pgTable('exam_questions', {
  id: serial('id').primaryKey(),
  moduleId: integer('module_id')
    .references(() => examModules.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  questionOrder: integer('question_order').notNull(),
});

export const examAttempts = pgTable(
  'exam_attempts',
  {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  examId: integer('exam_id')
    .references(() => exams.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
  timerMode: text('timer_mode').notNull().default('timed'), // 'timed' | 'untimed'
  selectedModuleIdsJson: jsonb('selected_module_ids_json').notNull().default([]),
  currentSection: text('current_section').notNull().default('reading-writing'), // 'reading-writing' | 'math'
  currentModuleNumber: integer('current_module_number').notNull().default(1),
  rwModule2Variant: text('rw_module2_variant'), // 'easier' | 'harder'
  mathModule2Variant: text('math_module2_variant'), // 'easier' | 'harder'
  rwEstimatedScore: integer('rw_estimated_score'),
  mathEstimatedScore: integer('math_estimated_score'),
  totalEstimatedScore: integer('total_estimated_score'),
  totalTimeUsedSec: integer('total_time_used_sec').notNull().default(0),
  moduleStartedAt: timestamp('module_started_at').defaultNow().notNull(),
  // Set while the student has left full screen / the tab; the module clock is frozen until resume.
  pausedAt: timestamp('paused_at'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('exam_attempts_user_status_idx').on(table.userId, table.status),
  ]
);

export const examAnswers = pgTable(
  'exam_answers',
  {
    id: serial('id').primaryKey(),
    attemptId: integer('attempt_id')
      .references(() => examAttempts.id, { onDelete: 'cascade' })
      .notNull(),
    moduleId: integer('module_id')
      .references(() => examModules.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: integer('question_id')
      .references(() => questions.id, { onDelete: 'cascade' })
      .notNull(),
    selectedChoice: text('selected_choice'),
    isCorrect: boolean('is_correct'),
    isMarkedForReview: boolean('is_marked_for_review').notNull().default(false),
    timeSpentMs: integer('time_spent_ms').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('exam_answers_attempt_mod_q_idx').on(
      table.attemptId,
      table.moduleId,
      table.questionId
    ),
  ]
);

export const reportedQuestions = pgTable('reported_questions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  reason: text('reason').notNull(),
  details: text('details'),
  status: text('status').notNull().default('open'), // 'open' | 'reviewed' | 'resolved'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studyPlans = pgTable('study_plans', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  title: text('title').notNull().default('My Digital SAT Study Plan'),
  targetDate: text('target_date'),
  weeklyHours: integer('weekly_hours').notNull().default(8),
  focusSubject: text('focus_subject').notNull().default('balanced'),
  tasksJson: jsonb('tasks_json').notNull().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rushSettings = pgTable('rush_settings', {
  id: serial('id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  allowedTimePresetsJson: jsonb('allowed_time_presets_json').notNull().default([15, 30, 45, 60]),
  defaultQuestions: integer('default_questions').notNull().default(10),
  freeDailyLimit: integer('free_daily_limit').notNull().default(3),
  freeDailyQuestionLimit: integer('free_daily_question_limit').notNull().default(25),
  freeBookmarkLimit: integer('free_bookmark_limit').notNull().default(15),
  monthlyPriceEgp: integer('monthly_price_egp').notNull().default(250),
  studentIdleTimeoutMinutes: integer('student_idle_timeout_minutes').notNull().default(30),
  adminIdleTimeoutMinutes: integer('admin_idle_timeout_minutes').notNull().default(15),
  idleWarningSeconds: integer('idle_warning_seconds').notNull().default(60),
  referralRewardDays: integer('referral_reward_days').notNull().default(3),
  referralRequiredQuestions: integer('referral_required_questions').notNull().default(25),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dailyQuestions = pgTable('daily_questions', {
  id: serial('id').primaryKey(),
  dateKey: text('date_key').notNull().unique(),
  rwQuestionId: integer('rw_question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  mathQuestionId: integer('math_question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const surveys = pgTable('surveys', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  targetAudience: text('target_audience').notNull().default('students'), // 'students' | 'all' | 'specific_users'
  targetUserIdsJson: jsonb('target_user_ids_json').$type<number[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  showAsPopup: boolean('show_as_popup').notNull().default(true),
  allowEdit: boolean('allow_edit').notNull().default(false),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const surveyQuestions = pgTable('survey_questions', {
  id: serial('id').primaryKey(),
  surveyId: integer('survey_id')
    .references(() => surveys.id, { onDelete: 'cascade' })
    .notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  questionText: text('question_text').notNull(),
  questionType: text('question_type').notNull().default('single_choice'), // 'single_choice' | 'multiple_choice' | 'short_text' | 'long_text' | 'rating' | 'number'
  optionsJson: jsonb('options_json').$type<string[]>().notNull().default([]),
  isRequired: boolean('is_required').notNull().default(true),
});

export const surveyResponses = pgTable(
  'survey_responses',
  {
    id: serial('id').primaryKey(),
    surveyId: integer('survey_id')
      .references(() => surveys.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    answersJson: jsonb('answers_json')
      .$type<Record<string, string | string[] | number>>()
      .notNull()
      .default({}),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('survey_responses_survey_user_idx').on(table.surveyId, table.userId)]
);

export const referralCodes = pgTable(
  'referral_codes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('referral_codes_code_idx').on(table.code)]
);

export const referrals = pgTable(
  'referrals',
  {
    id: serial('id').primaryKey(),
    referrerUserId: integer('referrer_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    referredUserId: integer('referred_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    referredEmail: text('referred_email').notNull(),
    referredDisplayName: text('referred_display_name').notNull().default('Student'),
    referralCodeUsed: text('referral_code_used').notNull(),
    rewardDaysGranted: integer('reward_days_granted').notNull().default(3),
    requiredQuestionsSnapshot: integer('required_questions_snapshot').notNull().default(25),
    status: text('status').notNull().default('credited'),
    // True when the invited account was created on the referrer's own device: the new user is
    // still rewarded, the referrer's reward is held for review.
    referrerRewardHeld: boolean('referrer_reward_held').notNull().default(false),
    creditedAt: timestamp('credited_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('referrals_referred_user_idx').on(table.referredUserId),
    uniqueIndex('referrals_referred_email_idx').on(table.referredEmail),
  ]
);

export const discountCodes = pgTable(
  'discount_codes',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull(),
    description: text('description').notNull().default(''),
    discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'fixed'
    discountValue: integer('discount_value').notNull(),
    maxDiscountEgp: integer('max_discount_egp'),
    minOrderEgp: integer('min_order_egp'),
    applicableScope: text('applicable_scope').notNull().default('all'), // 'all' | 'duration_only' | 'exam_only' | 'specific'
    applicablePlanKeysJson: jsonb('applicable_plan_keys_json').$type<string[]>().notNull().default([]),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    maxUsesPerUser: integer('max_uses_per_user').default(1),
    firstPurchaseOnly: boolean('first_purchase_only').notNull().default(false),
    startsAt: timestamp('starts_at'),
    expiresAt: timestamp('expires_at'),
    isActive: boolean('is_active').notNull().default(true),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('discount_codes_code_idx').on(table.code)]
);

export const discountRedemptions = pgTable('discount_redemptions', {
  id: serial('id').primaryKey(),
  discountCodeId: integer('discount_code_id')
    .references(() => discountCodes.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
      // Kept (unlinked) when the account is deleted: payment records must be retained for
      // tax and accounting.
      .references(() => users.id, { onDelete: 'set null' }),
  codeUsed: text('code_used').notNull(),
  planKey: text('plan_key').notNull(),
  originalPriceEgp: integer('original_price_egp').notNull(),
  discountAmountEgp: integer('discount_amount_egp').notNull(),
  finalPriceEgp: integer('final_price_egp').notNull(),
  merchantOrderId: text('merchant_order_id'),
  status: text('status').notNull().default('redeemed'), // 'pending' | 'failed' | 'redeemed' | 'canceled' | 'expired' | 'refunded' (active = pending/failed/redeemed)
  // Usage slots: an active redemption (pending/failed/redeemed) occupies slot N of the code's
  // per-student limit and of its global limit. Unique indexes below make it impossible for the
  // database to hold more active redemptions than the limits allow, whatever the application does.
  userSlot: integer('user_slot'),
  globalSlot: integer('global_slot'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  redeemedAt: timestamp('redeemed_at'),
}, (table) => [
  uniqueIndex('discount_redemptions_user_slot_idx')
    .on(table.discountCodeId, table.userId, table.userSlot)
    .where(sql`status in ('pending', 'failed', 'redeemed') and user_slot is not null`),
  uniqueIndex('discount_redemptions_global_slot_idx')
    .on(table.discountCodeId, table.globalSlot)
    .where(sql`status in ('pending', 'failed', 'redeemed') and global_slot is not null`),
  // One active redemption per order/payment. (A limit-guard trigger is added by discountGuards.ts.)
  uniqueIndex('discount_redemptions_active_order_idx')
    .on(table.merchantOrderId)
    .where(sql`status in ('pending', 'failed', 'redeemed') and merchant_order_id is not null`),
]);

export const checkoutOrders = pgTable('checkout_orders', {
  id: serial('id').primaryKey(),
  merchantOrderId: text('merchant_order_id').notNull().unique(),
  paymobOrderId: text('paymob_order_id'),
  userId: integer('user_id')
      // Kept (unlinked) when the account is deleted: payment records must be retained for
      // tax and accounting.
      .references(() => users.id, { onDelete: 'set null' }),
  planKey: text('plan_key').notNull(),
  planKind: text('plan_kind').notNull(), // 'duration' | 'exam'
  planLabel: text('plan_label').notNull(),
  durationDays: integer('duration_days').notNull(),
  examDate: text('exam_date'),
  expectedAmountCents: integer('expected_amount_cents').notNull(),
  currency: text('currency').notNull().default('EGP'),
  discountCodeId: integer('discount_code_id').references(() => discountCodes.id, {
    onDelete: 'set null',
  }),
  discountCodeUsed: text('discount_code_used'),
  discountAmountEgp: integer('discount_amount_egp').notNull().default(0),
  status: text('status').notNull().default('pending'), // 'pending' | 'paid' | 'failed' | 'refunded' | 'voided' | 'canceled' | 'refund_required'
  paymobTransactionId: text('paymob_transaction_id'),
  // When the buyer asked for access to start right away at checkout, accepting that the EU/UK
  // 14-day cancellation right ends once access starts. Null for orders made before this step.
  immediateAccessConsentAt: timestamp('immediate_access_consent_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const securityAuditLogs = pgTable('security_audit_logs', {
  id: serial('id').primaryKey(),
  eventType: text('event_type').notNull(),
  severity: text('severity').notNull().default('info'), // 'info' | 'warning' | 'alert'
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  userEmail: text('user_email'),
  ipAddress: text('ip_address').notNull(),
  endpoint: text('endpoint').notNull(),
  questionCount: integer('question_count').notNull().default(0),
  detailsJson: jsonb('details_json').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studentGradeImages = pgTable(
  'student_grade_images',
  {
    id: serial('id').primaryKey(),
    studentName: text('student_name').notNull().default('Verified Student'),
    scoreText: text('score_text').notNull().default(''),
    rwScore: integer('rw_score'),
    mathScore: integer('math_score'),
    examSession: text('exam_session').notNull().default(''),
    caption: text('caption').notNull().default(''),
    mimeType: text('mime_type').notNull(), // 'image/png' | 'image/jpeg' | 'image/webp'
    imageDataBase64: text('image_data_base64').notNull(),
    watermarkStampText: text('watermark_stamp_text')
      .notNull()
      .default('SatlyPrep · Verified Student Result'),
    sortOrder: integer('sort_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('student_grade_images_pub_sort_idx').on(
      table.isPublished,
      table.sortOrder,
      table.createdAt
    ),
  ]
);

/**
 * Admin confirmation that a published score belongs to a SatlyPrep student who prepared on the
 * platform. Separate table so existing student_grade_images queries keep working pre-migration.
 */
export const studentGradeVerifications = pgTable('student_grade_verifications', {
  gradeImageId: integer('grade_image_id')
    .primaryKey()
    .references(() => studentGradeImages.id, { onDelete: 'cascade' }),
  isVerifiedPlatformStudent: boolean('is_verified_platform_student').notNull().default(false),
  confirmedByEmail: text('confirmed_by_email'),
  confirmedAt: timestamp('confirmed_at'),
});

/**
 * Each time a user accepts the Terms & Conditions and Privacy Policy (by document version).
 * Kept as its own table so a pending migration can't break reads of the users table.
 */
export const legalAcceptances = pgTable(
  'legal_acceptances',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    documentVersion: text('document_version').notNull(),
    acceptedAt: timestamp('accepted_at').defaultNow().notNull(),
    ipAddress: text('ip_address').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
  },
  (table) => [
    uniqueIndex('legal_acceptances_user_version_idx').on(table.userId, table.documentVersion),
  ]
);

export const newsAnnouncements = pgTable(
  'news_announcements',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    badgeLabel: text('badge_label').notNull().default('News'),
    category: text('category').notNull().default('promo'), // 'promo' | 'news' | 'update' | 'alert'
    promoCode: text('promo_code'),
    ctaLabel: text('cta_label'),
    ctaRoute: text('cta_route').notNull().default('none'), // 'none' | 'subscribe' | 'settings' | 'question-bank' | 'rush' | 'tests' | 'referral' | 'planner'
    targetAudience: text('target_audience').notNull().default('all'), // 'all' | 'new_users' | 'free_users' | 'premium_users' | 'specific_users'
    targetUserIdsJson: jsonb('target_user_ids_json').$type<number[]>().notNull().default([]),
    showToGuests: boolean('show_to_guests').notNull().default(true),
    showAsPopup: boolean('show_as_popup').notNull().default(true),
    showOnce: boolean('show_once').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    startsAt: timestamp('starts_at'),
    expiresAt: timestamp('expires_at'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('news_announcements_active_created_idx').on(table.isActive, table.createdAt)]
);

export const newsDismissals = pgTable(
  'news_dismissals',
  {
    id: serial('id').primaryKey(),
    newsId: integer('news_id')
      .references(() => newsAnnouncements.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    dismissedAt: timestamp('dismissed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('news_dismissals_news_user_idx').on(table.newsId, table.userId)]
);

// Relations
export const subjectsRelations = relations(subjects, ({ many }) => ({
  domains: many(domains),
  topics: many(topics),
  questions: many(questions),
}));

export const domainsRelations = relations(domains, ({ one, many }) => ({
  subject: one(subjects, { fields: [domains.subjectId], references: [subjects.id] }),
  topics: many(topics),
  questions: many(questions),
}));

export const topicsRelations = relations(topics, ({ one, many }) => ({
  subject: one(subjects, { fields: [topics.subjectId], references: [subjects.id] }),
  domain: one(domains, { fields: [topics.domainId], references: [domains.id] }),
  questions: many(questions),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
  subject: one(subjects, { fields: [questions.subjectId], references: [subjects.id] }),
  domain: one(domains, { fields: [questions.domainId], references: [domains.id] }),
  topic: one(topics, { fields: [questions.topicId], references: [topics.id] }),
  choices: many(answerChoices),
}));

export const answerChoicesRelations = relations(answerChoices, ({ one }) => ({
  question: one(questions, { fields: [answerChoices.questionId], references: [questions.id] }),
}));

export const examsRelations = relations(exams, ({ many }) => ({
  modules: many(examModules),
  attempts: many(examAttempts),
}));

export const examModulesRelations = relations(examModules, ({ one, many }) => ({
  exam: one(exams, { fields: [examModules.examId], references: [exams.id] }),
  examQuestions: many(examQuestions),
}));

export const examQuestionsRelations = relations(examQuestions, ({ one }) => ({
  module: one(examModules, { fields: [examQuestions.moduleId], references: [examModules.id] }),
  question: one(questions, { fields: [examQuestions.questionId], references: [questions.id] }),
}));

export const surveysRelations = relations(surveys, ({ many }) => ({
  questions: many(surveyQuestions),
  responses: many(surveyResponses),
}));

export const surveyQuestionsRelations = relations(surveyQuestions, ({ one }) => ({
  survey: one(surveys, { fields: [surveyQuestions.surveyId], references: [surveys.id] }),
}));

export const surveyResponsesRelations = relations(surveyResponses, ({ one }) => ({
  survey: one(surveys, { fields: [surveyResponses.surveyId], references: [surveys.id] }),
  user: one(users, { fields: [surveyResponses.userId], references: [users.id] }),
}));

// SAT Vocabulary Learning System
export const vocabWords = pgTable(
  'vocab_words',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    word: text('word').notNull().unique(),
    partOfSpeech: text('part_of_speech').notNull(), // 'verb' | 'adjective' | 'noun' | 'adverb'
    definitionEn: text('definition_en').notNull(),
    translationsJson: jsonb('translations_json')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    exampleSentence: text('example_sentence').notNull(),
    synonymsJson: jsonb('synonyms_json').$type<string[]>().notNull().default([]),
    antonymsJson: jsonb('antonyms_json').$type<string[]>().notNull().default([]),
    wordRoot: text('word_root').notNull().default(''),
    difficulty: text('difficulty').notNull().default('core'), // 'foundation' | 'core' | 'advanced'
    sortOrder: integer('sort_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vocab_words_pub_order_idx').on(table.isPublished, table.sortOrder),
    index('vocab_words_difficulty_idx').on(table.difficulty),
  ]
);

export const vocabQuestions = pgTable(
  'vocab_questions',
  {
    id: serial('id').primaryKey(),
    wordId: integer('word_id')
      .references(() => vocabWords.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull().unique(),
    questionType: text('question_type').notNull(), // 'context' | 'definition' | 'recognition' | 'sentence_completion' | 'synonym_antonym'
    promptText: text('prompt_text').notNull(),
    passageText: text('passage_text'),
    correctChoice: text('correct_choice').notNull(), // 'A' | 'B' | 'C' | 'D'
    explanation: text('explanation').notNull(),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('vocab_questions_word_type_idx').on(table.wordId, table.questionType),
    index('vocab_questions_type_pub_idx').on(table.questionType, table.isPublished),
  ]
);

export const vocabChoices = pgTable(
  'vocab_choices',
  {
    id: serial('id').primaryKey(),
    questionId: integer('question_id')
      .references(() => vocabQuestions.id, { onDelete: 'cascade' })
      .notNull(),
    label: text('label').notNull(), // 'A' | 'B' | 'C' | 'D'
    choiceText: text('choice_text').notNull(),
    explanation: text('explanation').notNull().default(''),
  },
  (table) => [uniqueIndex('vocab_choices_q_label_idx').on(table.questionId, table.label)]
);

export const vocabStudentProgress = pgTable(
  'vocab_student_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    wordId: integer('word_id')
      .references(() => vocabWords.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('new'), // 'new' | 'learning' | 'mastered'
    learnedInSession: boolean('learned_in_session').notNull().default(false),
    reviewsCount: integer('reviews_count').notNull().default(0),
    practiceAttempts: integer('practice_attempts').notNull().default(0),
    correctCount: integer('correct_count').notNull().default(0),
    incorrectCount: integer('incorrect_count').notNull().default(0),
    consecutiveCorrect: integer('consecutive_correct').notNull().default(0),
    srsIntervalMinutes: integer('srs_interval_minutes').notNull().default(0),
    srsEaseFactorPct: integer('srs_ease_factor_pct').notNull().default(250),
    lastDifficultyRating: text('last_difficulty_rating'), // 'again' | 'hard' | 'good' | 'easy'
    lastReviewedAt: timestamp('last_reviewed_at'),
    nextReviewAt: timestamp('next_review_at'),
    masteredAt: timestamp('mastered_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vocab_student_progress_user_word_idx').on(table.userId, table.wordId),
    index('vocab_student_progress_user_status_idx').on(table.userId, table.status),
    index('vocab_student_progress_user_due_idx').on(table.userId, table.nextReviewAt),
  ]
);

export const vocabFlashcardReviews = pgTable(
  'vocab_flashcard_reviews',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    wordId: integer('word_id')
      .references(() => vocabWords.id, { onDelete: 'cascade' })
      .notNull(),
    rating: text('rating').notNull(), // 'again' | 'hard' | 'good' | 'easy'
    previousIntervalMinutes: integer('previous_interval_minutes').notNull().default(0),
    nextIntervalMinutes: integer('next_interval_minutes').notNull(),
    scheduledNextReviewAt: timestamp('scheduled_next_review_at').notNull(),
    reviewedAt: timestamp('reviewed_at').defaultNow().notNull(),
  },
  (table) => [
    index('vocab_flashcard_reviews_user_date_idx').on(table.userId, table.reviewedAt),
    index('vocab_flashcard_reviews_user_word_idx').on(table.userId, table.wordId),
  ]
);

export const vocabCollections = pgTable(
  'vocab_collections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('vocab_collections_user_name_idx').on(table.userId, sql`lower(${table.name})`)]
);

export const vocabSavedWords = pgTable(
  'vocab_saved_words',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    wordId: integer('word_id')
      .references(() => vocabWords.id, { onDelete: 'cascade' })
      .notNull(),
    collectionId: integer('collection_id').references(() => vocabCollections.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vocab_saved_words_user_word_idx').on(table.userId, table.wordId),
    index('vocab_saved_words_user_col_idx').on(table.userId, table.collectionId),
  ]
);

export const vocabSessions = pgTable(
  'vocab_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionType: text('session_type').notNull(), // 'learn' | 'practice'
    quizMode: text('quiz_mode').notNull().default('context'), // 'context' | 'definition' | 'recognition' | 'sentence_completion' | 'synonym_antonym' | 'mixed'
    scope: text('scope').notNull().default('all'), // 'all' | 'due' | 'saved' | 'learning' | 'collection'
    collectionId: integer('collection_id').references(() => vocabCollections.id, {
      onDelete: 'set null',
    }),
    batchNumber: integer('batch_number').notNull().default(1),
    wordIdsJson: jsonb('word_ids_json').$type<number[]>().notNull().default([]),
    questionIdsJson: jsonb('question_ids_json').$type<number[]>().notNull().default([]),
    stage: text('stage').notNull().default('study'), // 'study' | 'quiz' | 'completed'
    currentWordIndex: integer('current_word_index').notNull().default(0),
    totalQuestions: integer('total_questions').notNull().default(0),
    answeredCount: integer('answered_count').notNull().default(0),
    correctCount: integer('correct_count').notNull().default(0),
    status: text('status').notNull().default('in_progress'), // 'in_progress' | 'completed'
    startedAt: timestamp('started_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('vocab_sessions_user_type_status_idx').on(table.userId, table.sessionType, table.status),
    index('vocab_sessions_user_started_idx').on(table.userId, table.startedAt),
  ]
);

export const vocabAttempts = pgTable(
  'vocab_attempts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: integer('session_id')
      .references(() => vocabSessions.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: integer('question_id')
      .references(() => vocabQuestions.id, { onDelete: 'cascade' })
      .notNull(),
    wordId: integer('word_id')
      .references(() => vocabWords.id, { onDelete: 'cascade' })
      .notNull(),
    questionType: text('question_type').notNull(),
    selectedChoice: text('selected_choice').notNull(),
    isCorrect: boolean('is_correct').notNull(),
    timeSpentMs: integer('time_spent_ms').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vocab_attempts_session_question_idx').on(table.sessionId, table.questionId),
    index('vocab_attempts_user_created_idx').on(table.userId, table.createdAt),
    index('vocab_attempts_user_word_idx').on(table.userId, table.wordId),
  ]
);

export const vocabMatchingRounds = pgTable(
  'vocab_matching_rounds',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    matchType: text('match_type').notNull(), // 'definition' | 'synonym'
    pairCount: integer('pair_count').notNull(),
    matchedPairs: integer('matched_pairs').notNull(),
    mistakesCount: integer('mistakes_count').notNull().default(0),
    score: integer('score').notNull().default(0),
    accuracyPct: integer('accuracy_pct').notNull().default(100),
    timedMode: boolean('timed_mode').notNull().default(false),
    elapsedSeconds: integer('elapsed_seconds').notNull().default(0),
    wordIdsJson: jsonb('word_ids_json').$type<number[]>().notNull().default([]),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (table) => [index('vocab_matching_rounds_user_date_idx').on(table.userId, table.completedAt)]
);

export const vocabUserSettings = pgTable('vocab_user_settings', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  dailyGoal: integer('daily_goal').notNull().default(10),
  preferredLanguage: text('preferred_language').notNull().default('ar'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vocabWordsRelations = relations(vocabWords, ({ many }) => ({
  questions: many(vocabQuestions),
  studentProgress: many(vocabStudentProgress),
}));

export const vocabQuestionsRelations = relations(vocabQuestions, ({ one, many }) => ({
  word: one(vocabWords, { fields: [vocabQuestions.wordId], references: [vocabWords.id] }),
  choices: many(vocabChoices),
}));

export const vocabChoicesRelations = relations(vocabChoices, ({ one }) => ({
  question: one(vocabQuestions, { fields: [vocabChoices.questionId], references: [vocabQuestions.id] }),
}));

