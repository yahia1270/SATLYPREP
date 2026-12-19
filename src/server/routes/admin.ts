import express, { Router, type Response } from 'express';
import { wafGuardMiddleware } from '../middleware/serverSecurity.ts';
import { invalidateQuestionCatalog } from '../helpers/questionCatalogCache.ts';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  answerChoices,
  bannedAccounts,
  checkoutOrders,
  discountCodes,
  discountRedemptions,
  domains,
  examAttempts,
  examModules,
  examQuestions,
  exams,
  payments,
  questionDiagrams,
  questions,
  referrals,
  reportedQuestions,
  rushSessions,
  rushSettings,
  securityAuditLogs,
  subjects,
  subscriptions,
  topics,
  trialClaims,
  trialPhoneClaims,
  users,
  vocabWords,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { backfillMemberNumbers, emailEquals, isPermanentAdminEmail } from '../../db/users.ts';
import { scheduleAdminClaimSync, syncAdminClaim } from '../helpers/adminClaims.ts';
import { createAdminDesmosMediaRouter } from './adminDesmosMedia.ts';
import { configuredMediaBucketName, getMediaStorage } from '../services/mediaStorage.ts';
import { parseMediaRef, toInternalRef } from '../helpers/desmosMediaRefs.ts';
import { isValidDiscountCodeFormat, normalizeDiscountCode } from '../../lib/discountCodes.ts';
import { stripNoOpExplanationSteps } from '../../lib/explanationSteps.ts';
import {
  QUESTION_APPROVAL_APPROVED,
  QUESTION_APPROVAL_WAITING,
  formatApprovalStatusLabel,
  isValidApprovalStatusInput,
  normalizeApprovalStatus,
} from '../../lib/questionApproval.ts';
import { questionTemplateKey } from '../../lib/questionTemplates.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  SPR_QUESTION_TYPE,
  isSprQuestionType,
  joinAcceptedAnswers,
  splitAcceptedAnswers,
  validateAcceptedAnswers,
} from '../../lib/studentProducedResponse.ts';
import { validateDisplayName } from '../../lib/usernameValidation.ts';
import { AuthRequest, requireAdmin, requireAuth } from '../../middleware/auth.ts';
import { expireStaleSubscriptions } from '../helpers/analytics.ts';
import { parsePositiveIntId } from '../helpers/dbPermissions.ts';
import {
  evaluateAllPendingReferralsGlobal,
  getReferralPolicy,
  getSolvedQuestionCountMapForUsers,
} from '../helpers/referralRewards.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { loadTrialAbuseSummary } from '../helpers/trialAbuseSummary.ts';
import { canonicalizeEmail } from '../../lib/emailCanonical.ts';
import { adminActionAudit } from '../helpers/securityMonitor.ts';
import {
  getRequire2faForSensitiveActions,
  requireAdmin2faForSensitive,
  setRequire2faForSensitiveActions,
  verifiedAdminRateLimit,
} from '../helpers/adminSecurity.ts';
import {
  getExamCategories,
  getExamTags,
  getHiddenTabs,
  getPeerComparisonEnabled,
  setExamCategories,
  setExamTags,
  setHiddenTabs,
  setPeerComparisonEnabled,
} from '../helpers/uiSettings.ts';
import { HIDEABLE_TAB_IDS } from '../../lib/uiSettings.ts';
import {
  DEFAULT_EXAM_CATEGORY,
  MAX_EXAM_CATEGORIES,
  MAX_EXAM_TAGS,
  MAX_EXAM_TAG_LENGTH,
  inferExamCategoryFromTitle,
  isYearCategory,
  normalizeExamCategoryName,
  normalizeExamTagName,
  resolveExamCategory,
  sanitizeExamCategories,
  sanitizeExamTags,
  sortExamCategoriesDesc,
} from '../../lib/examCategories.ts';
import {
  EXAM_MODULE_DEFS,
  type ExamModuleKey,
  defaultCodePrefixFromTitle,
  normalizeExamImportRow,
  resolveExamModuleKey,
} from '../helpers/examImport.ts';
import {
  REQUIRED_MODULE_QUESTION_COUNT,
  autoFillExamModules,
  getShortExamModules,
  requiredQuestionCountForModule,
} from '../helpers/examBuilder.ts';
import { recordSubscriptionHistoryEntry, wasActivationRejected } from '../services/paymentActivation.ts';
import { isPaddlePayment } from '../services/paddle.ts';
import { cancelPaddleSubscriptionImmediately } from '../services/paddleSubscriptions.ts';
import adminSurveysRouter from './adminSurveys.ts';
import adminNewsRouter from './adminNews.ts';
import { adminStudentGradesRouter, parseAndValidateImageDataUrl } from './studentGrades.ts';
import { QUESTION_LIST_COLUMNS } from '../helpers/questionColumns.ts';
import { isSafeDesmosMediaUrl, resolveDesmosMediaKind } from '../../lib/desmosGuide.ts';
import { sanitizeAccountUser } from './auth.ts';
import { getQuestionStats } from '../helpers/questionStats.ts';
import { applySkillTagImport, expectedTimeField, skillTagField } from '../helpers/skillTagImport.ts';
import { deleteAccountWithCleanup, emailLookupKeys } from '../helpers/dataRetention.ts';

const router = Router();

const MAX_ADMIN_QUESTION_PAGE_LIMIT = 200;
// Question imports can be large. Parsed only here, after requireAuth/requireAdmin below.
const adminImportJsonParser = [express.json({ limit: '50mb' }), wafGuardMiddleware];

router.use(requireAuth, requireAdmin, verifiedAdminRateLimit);
// Any admin write may change questions or the taxonomy: drop this instance's practice catalog
// cache once the response is sent (other instances pick it up within CATALOG_TTL_MS).
router.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.on('finish', () => invalidateQuestionCatalog());
  }
  next();
});
router.use('/desmos-media', createAdminDesmosMediaRouter({ storage: getMediaStorage }));
// Every state-changing admin request is recorded (route, target, outcome; never bodies).
router.use(adminActionAudit((p) => void logSecurityEvent(p)));
router.use('/surveys', adminSurveysRouter);
router.use('/news', adminNewsRouter);
router.use('/student-grades', adminStudentGradesRouter);

router.get('/overview', async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    await backfillMemberNumbers();
    await expireStaleSubscriptions();
    const [{ value: userCount }] = await db.select({ value: count() }).from(users);
    const [{ value: premiumCount }] = await db
      .select({ value: count() })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.plan, 'premium'),
          inArray(subscriptions.status, ['active', 'trialing'])
        )
      );
    const [{ value: questionCount }] = await db.select({ value: count() }).from(questions);
    const [{ value: approvedQuestionCount }] = await db
      .select({ value: count() })
      .from(questions)
      .where(eq(questions.approvalStatus, QUESTION_APPROVAL_APPROVED));
    const [{ value: waitingApprovalQuestionCount }] = await db
      .select({ value: count() })
      .from(questions)
      .where(eq(questions.approvalStatus, QUESTION_APPROVAL_WAITING));
    const [{ value: publishedQuestionCount }] = await db
      .select({ value: count() })
      .from(questions)
      .where(
        and(
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, QUESTION_APPROVAL_APPROVED)
        )
      );
    const [{ value: openReports }] = await db
      .select({ value: count() })
      .from(reportedQuestions)
      .where(eq(reportedQuestions.status, 'open'));
    const [{ value: examAttemptCount }] = await db.select({ value: count() }).from(examAttempts);
    const [{ value: rushSessionCount }] = await db.select({ value: count() }).from(rushSessions);

    // Older Paymob payments are in EGP and Paddle payments in USD or local currency, so revenue is summed per currency.
    const isUsd = sql`upper(coalesce(${payments.currency}, 'EGP')) = 'USD'`;
    const [revRow] = await db
      .select({
        totalCents: sql<number>`coalesce(sum(${payments.amountCents}) filter (where not (${isUsd})), 0)`,
        usdCents: sql<number>`coalesce(sum(${payments.amountCents}) filter (where ${isUsd}), 0)`,
      })
      .from(payments)
      .where(eq(payments.status, 'succeeded'));

    // Read-only extras for the overview header (sign-up trend, content counts, recent revenue).
    const [{ value: newUsers7d }] = await db
      .select({ value: count() })
      .from(users)
      .where(sql`${users.createdAt} >= now() - interval '7 days'`);
    const [{ value: newUsers30d }] = await db
      .select({ value: count() })
      .from(users)
      .where(sql`${users.createdAt} >= now() - interval '30 days'`);
    const [{ value: examCount }] = await db.select({ value: count() }).from(exams);
    const [{ value: publishedExamCount }] = await db
      .select({ value: count() })
      .from(exams)
      .where(eq(exams.isPublished, true));
    // Vocab tables are created lazily; a fresh database without them should still load the overview.
    const [{ value: vocabWordCount }] = await db
      .select({ value: count() })
      .from(vocabWords)
      .catch(() => [{ value: 0 }]);
    const [rev30Row] = await db
      .select({
        totalCents: sql<number>`coalesce(sum(${payments.amountCents}) filter (where not (${isUsd})), 0)`,
        usdCents: sql<number>`coalesce(sum(${payments.amountCents}) filter (where ${isUsd}), 0)`,
      })
      .from(payments)
      .where(
        and(
          eq(payments.status, 'succeeded'),
          sql`coalesce(${payments.paidAt}, ${payments.createdAt}) >= now() - interval '30 days'`
        )
      );
    const recentSignupRows = await db
      .select({
        id: users.id,
        memberNumber: users.memberNumber,
        displayName: users.displayName,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(6);
    // Sign-up and trial abuse counts (last 7 days). A failure here must not break the overview.
    const trialAbuse = await loadTrialAbuseSummary(7).catch((err) => {
      console.error('Failed to load trial abuse summary:', err);
      return null;
    });

    res.json({
      trialAbuse,
      totalUsers: Number(userCount),
      newUsers7d: Number(newUsers7d),
      newUsers30d: Number(newUsers30d),
      totalExams: Number(examCount),
      publishedExams: Number(publishedExamCount),
      vocabWords: Number(vocabWordCount),
      revenueLast30dCents: Number(rev30Row?.totalCents ?? 0),
      revenueLast30dUsdCents: Number(rev30Row?.usdCents ?? 0),
      recentSignups: recentSignupRows.map((u) => ({
        id: u.id,
        memberNumber: u.memberNumber,
        displayName: u.displayName,
        email: u.email,
        createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
      })),
      premiumSubscribers: Number(premiumCount),
      totalQuestions: Number(questionCount),
      approvedQuestions: Number(approvedQuestionCount),
      waitingApprovalQuestions: Number(waitingApprovalQuestionCount),
      publishedQuestions: Number(publishedQuestionCount),
      openReports: Number(openReports),
      examAttempts: Number(examAttemptCount),
      rushSessions: Number(rushSessionCount),
      totalRevenueCents: Number(revRow?.totalCents ?? 0),
      totalRevenueUsdCents: Number(revRow?.usdCents ?? 0),
    });
  } catch (error) {
    console.error('Error in GET /api/admin/overview:', error);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

router.get('/curriculum', async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const allSubjects = await db.select().from(subjects).orderBy(subjects.sortOrder);
    const allDomains = await db.select().from(domains).orderBy(domains.sortOrder);
    const allTopics = await db.select().from(topics).orderBy(topics.sortOrder);
    res.json({ subjects: allSubjects, domains: allDomains, topics: allTopics });
  } catch (error) {
    console.error('Error in GET /api/admin/curriculum:', error);
    res.status(500).json({ error: 'Failed to load curriculum.' });
  }
});

router.post('/curriculum/topics', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      subjectId: z.number().int().positive(),
      domainId: z.number().int().positive(),
      name: z.string().min(2).max(150),
      description: z.string().max(500).default(''),
      sortOrder: z.number().int().default(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid topic payload.' });

    const [domain] = await db
      .select({ id: domains.id, subjectId: domains.subjectId })
      .from(domains)
      .where(eq(domains.id, parsed.data.domainId))
      .limit(1);
    if (!domain || domain.subjectId !== parsed.data.subjectId) {
      return res.status(400).json({ error: 'Selected domain does not belong to the chosen subject.' });
    }

    const slug = `${parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${Date.now().toString().slice(-4)}`;

    const [created] = await db
      .insert(topics)
      .values({
        subjectId: parsed.data.subjectId,
        domainId: parsed.data.domainId,
        slug,
        name: parsed.data.name,
        description: parsed.data.description,
        sortOrder: parsed.data.sortOrder,
      })
      .returning();

    res.json({ topic: created });
  } catch (error) {
    console.error('Error creating topic:', error);
    res.status(500).json({ error: 'Failed to create topic.' });
  }
});

router.patch('/curriculum/topics/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid topic ID.' });

    const schema = z.object({
      name: z.string().min(2).max(150).optional(),
      description: z.string().max(500).optional(),
      domainId: z.number().int().positive().optional(),
      sortOrder: z.number().int().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid topic update.' });

    const [existingTopic] = await db
      .select({ id: topics.id, subjectId: topics.subjectId })
      .from(topics)
      .where(eq(topics.id, id))
      .limit(1);
    if (!existingTopic) return res.status(404).json({ error: 'Topic not found.' });

    if (parsed.data.domainId !== undefined) {
      const [domain] = await db
        .select({ id: domains.id, subjectId: domains.subjectId })
        .from(domains)
        .where(eq(domains.id, parsed.data.domainId))
        .limit(1);
      if (!domain || domain.subjectId !== existingTopic.subjectId) {
        return res.status(400).json({ error: 'Domain does not belong to this topic subject.' });
      }
    }

    const updateSet: Partial<typeof topics.$inferInsert> = {};
    if (parsed.data.name !== undefined) updateSet.name = parsed.data.name;
    if (parsed.data.description !== undefined) updateSet.description = parsed.data.description;
    if (parsed.data.domainId !== undefined) updateSet.domainId = parsed.data.domainId;
    if (parsed.data.sortOrder !== undefined) updateSet.sortOrder = parsed.data.sortOrder;

    const [updated] = await db
      .update(topics)
      .set(updateSet)
      .where(eq(topics.id, id))
      .returning();
    res.json({ topic: updated });
  } catch (error) {
    console.error('Error updating topic:', error);
    res.status(500).json({ error: 'Failed to update topic.' });
  }
});

// Question Management (Paginated)
const adminQuestionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_ADMIN_QUESTION_PAGE_LIMIT)
    .default(100),
  search: z.string().max(120).optional(),
  quality: z
    .enum(['all', 'missing_diagram', 'has_diagram', 'short_explanation', 'grid_in', 'multiple_choice'])
    .optional(),
  approvalStatus: z.enum(['all', 'approved', 'waiting_for_approval']).optional(),
});

/** Drops no-op steps ("Divide by 1", "Subtract 0") from explanations before they're saved. */
function cleanExplanation(text: string): string {
  const cleaned = stripNoOpExplanationSteps(text);
  return cleaned.length >= 3 ? cleaned : text;
}

/** Explanations shorter than this are flagged as weak. */
const SHORT_EXPLANATION_CHARS = 60;
const FIGURE_MENTION_REGEX =
  '(figure|diagram|scatter ?plot|graph|table|shown|number line|histogram|dot plot|box plot|bar chart|line plot)';
const FILLER_STEP_REGEX =
  '(divide[sd]?( both sides)?( of [^.]*)? by \\$?1\\$?([^0-9./]|$)|multipl(y|ied)( both sides)?( of [^.]*)? by \\$?1\\$?([^0-9./]|$)|subtract(ed|ing)? \\$?0\\$?([^0-9./]|$)|add(ed|ing)? \\$?0\\$?([^0-9./]|$))';

/** Extra WHERE conditions for the admin question-quality filters. */
function adminQualityWhere(quality: string | undefined) {
  switch (quality) {
    case 'missing_diagram':
      return and(
        or(isNull(questions.diagramUrl), eq(questions.diagramUrl, '')),
        or(
          sql`${questions.promptText} ~* ${FIGURE_MENTION_REGEX}`,
          sql`coalesce(${questions.passageText}, '') ~* ${FIGURE_MENTION_REGEX}`
        )
      );
    case 'has_diagram':
      return and(isNotNull(questions.diagramUrl), ne(questions.diagramUrl, ''));
    case 'short_explanation':
      return or(
        sql`char_length(btrim(${questions.explanation})) < ${SHORT_EXPLANATION_CHARS}`,
        sql`${questions.explanation} ~* ${FILLER_STEP_REGEX}`
      );
    case 'grid_in':
      return eq(questions.questionType, SPR_QUESTION_TYPE);
    case 'multiple_choice':
      return ne(questions.questionType, SPR_QUESTION_TYPE);
    default:
      return undefined;
  }
}

router.get('/questions', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const parsedQuery = adminQuestionsQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      return res.status(400).json({
        error: `Invalid pagination parameters. Page must be >= 1 and limit between 1 and ${MAX_ADMIN_QUESTION_PAGE_LIMIT}.`,
      });
    }

    const { page, limit, search, quality, approvalStatus } = parsedQuery.data;
    const trimmedSearch = search?.trim() || '';
    const searchPattern = trimmedSearch ? `%${trimmedSearch}%` : null;

    const searchWhere = and(
      searchPattern
        ? or(
            ilike(questions.code, searchPattern),
            ilike(questions.promptText, searchPattern),
            ilike(topics.name, searchPattern),
            ilike(subjects.name, searchPattern)
          )
        : undefined,
      adminQualityWhere(quality),
      approvalStatus && approvalStatus !== 'all'
        ? eq(questions.approvalStatus, approvalStatus)
        : undefined
    );

    const [{ value: totalRaw }] = await db
      .select({ value: count() })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .innerJoin(domains, eq(questions.domainId, domains.id))
      .innerJoin(topics, eq(questions.topicId, topics.id))
      .where(searchWhere);

    const total = Number(totalRaw);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    const rows = await db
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
      .where(searchWhere)
      .orderBy(desc(questions.id))
      .limit(limit)
      .offset(offset);

    const qIds = rows.map((r) => r.question.id);
    const choicesRows =
      qIds.length > 0
        ? await db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
        : [];

    res.json({
      questions: rows.map((r) => {
        const { sourceInfo: _sourceInfo, ...questionRest } = r.question;
        return {
          ...questionRest,
          hasDesmosGuide: Boolean(r.question.hasDesmosGuide),
          subjectName: r.subjectName,
          domainName: r.domainName,
          topicName: r.topicName,
          choices: choicesRows
            .filter((c) => c.questionId === r.question.id)
            .sort((a, b) => a.label.localeCompare(b.label)),
        };
      }),
      total,
      page: safePage,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error('Error in GET /api/admin/questions:', error);
    res.status(500).json({ error: 'Failed to load questions.' });
  }
});

/**
 * Groups near-duplicate ("templated") questions: same prompt once numbers and whitespace are
 * normalised. Returns groups with 2+ members, largest first.
 */
router.get('/questions/template-groups', async (req: AuthRequest, res) => {
  try {
    const subjectSlug = typeof req.query.subject === 'string' ? req.query.subject : 'all';
    const approvalStatusParam =
      req.query.approvalStatus === 'approved' || req.query.approvalStatus === 'waiting_for_approval'
        ? req.query.approvalStatus
        : undefined;
    const minSize = Math.max(2, Math.min(1000, Number(req.query.minSize) || 2));
    const whereClause = and(
      subjectSlug === 'all' ? undefined : eq(subjects.slug, subjectSlug),
      approvalStatusParam ? eq(questions.approvalStatus, approvalStatusParam) : undefined
    );
    const rows = await db
      .select({
        id: questions.id,
        code: questions.code,
        promptText: questions.promptText,
        passageText: questions.passageText,
        subjectSlug: subjects.slug,
        topicName: topics.name,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .innerJoin(topics, eq(questions.topicId, topics.id))
      .where(whereClause);

    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const key = questionTemplateKey(r.promptText, r.passageText);
      const list = groups.get(key);
      if (list) list.push(r);
      else groups.set(key, [r]);
    }
    const result = Array.from(groups.entries())
      .filter(([, list]) => list.length >= minSize)
      .map(([key, list]) => ({
        key,
        size: list.length,
        topicName: list[0].topicName,
        subjectSlug: list[0].subjectSlug,
        samplePrompt: list[0].promptText.slice(0, 220),
        questions: list.slice(0, 50).map((q) => ({ id: q.id, code: q.code })),
      }))
      .sort((a, b) => b.size - a.size);

    res.json({
      totalQuestions: rows.length,
      groupCount: result.length,
      questionsInGroups: result.reduce((sum, g) => sum + g.size, 0),
      groups: result.slice(0, 500),
    });
  } catch (error) {
    console.error('Error grouping template questions:', error);
    res.status(500).json({ error: 'Failed to group near-duplicate questions.' });
  }
});

router.get('/questions/ids', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const trimmedSearch = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
    const searchPattern = trimmedSearch ? `%${trimmedSearch}%` : null;
    const quality = typeof req.query.quality === 'string' ? req.query.quality : undefined;
    const approvalStatusParam =
      req.query.approvalStatus === 'approved' || req.query.approvalStatus === 'waiting_for_approval'
        ? req.query.approvalStatus
        : undefined;

    const searchWhere = and(
      searchPattern
        ? or(
            ilike(questions.code, searchPattern),
            ilike(questions.promptText, searchPattern),
            ilike(topics.name, searchPattern),
            ilike(subjects.name, searchPattern)
          )
        : undefined,
      adminQualityWhere(quality),
      approvalStatusParam ? eq(questions.approvalStatus, approvalStatusParam) : undefined
    );

    const rows = await db
      .select({ id: questions.id })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .innerJoin(domains, eq(questions.domainId, domains.id))
      .innerJoin(topics, eq(questions.topicId, topics.id))
      .where(searchWhere)
      .orderBy(desc(questions.id));

    res.json({
      ids: rows.map((r) => r.id),
      total: rows.length,
    });
  } catch (error) {
    console.error('Error in GET /api/admin/questions/ids:', error);
    res.status(500).json({ error: 'Failed to load matching question IDs.' });
  }
});

function isSafeDiagramUrl(val: string | null | undefined): boolean {
  if (val === null || val === undefined) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Never persist a signed or token URL for our own bucket: store the stable internal reference. */
function normalizeDesmosMediaForStorage(value: string | null): string | null {
  if (!value) return value;
  const objectName = parseMediaRef(value, configuredMediaBucketName());
  return objectName ? toInternalRef(objectName) : value;
}

async function getEnrichedAdminQuestion(questionId: number) {
  const [row] = await db
    .select({
      question: questions,
      subjectName: subjects.name,
      domainName: domains.name,
      topicName: topics.name,
    })
    .from(questions)
    .innerJoin(subjects, eq(questions.subjectId, subjects.id))
    .innerJoin(domains, eq(questions.domainId, domains.id))
    .innerJoin(topics, eq(questions.topicId, topics.id))
    .where(eq(questions.id, questionId))
    .limit(1);

  if (!row) return null;

  const choicesRows = await db
    .select()
    .from(answerChoices)
    .where(eq(answerChoices.questionId, questionId));

  const { sourceInfo: _sourceInfo, ...questionRest } = row.question;
  // Stored media in our bucket is shown as its stable internal reference, plus a short-lived signed
  // URL for the editor preview only. Legacy token/signed URLs are normalised to the reference, so
  // saving the question migrates it.
  let resolvedDesmosMediaUrl = questionRest.desmosImageUrl || questionRest.desmosGuideMediaUrl || null;
  let desmosMediaPreviewUrl: string | null = null;
  const storedObject = parseMediaRef(resolvedDesmosMediaUrl, configuredMediaBucketName());
  if (storedObject) {
    resolvedDesmosMediaUrl = toInternalRef(storedObject);
    try {
      desmosMediaPreviewUrl = (await (await getMediaStorage()).signRead(storedObject)).url;
    } catch {
      desmosMediaPreviewUrl = null;
    }
  }
  return {
    ...questionRest,
    desmosImageUrl: resolvedDesmosMediaUrl,
    desmosGuideMediaUrl: resolvedDesmosMediaUrl,
    desmosMediaPreviewUrl,
    subjectName: row.subjectName,
    domainName: row.domainName,
    topicName: row.topicName,
    choices: choicesRows.sort((a, b) => a.label.localeCompare(b.label)),
  };
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface QuestionExportFilters {
  approvalStatus?: 'approved' | 'waiting_for_approval';
  subjectSlug?: 'reading-writing' | 'math';
  ids?: number[];
  topicIds?: number[];
}

function parseExportApproval(raw: unknown): QuestionExportFilters['approvalStatus'] {
  return raw === 'approved' || raw === 'waiting_for_approval' ? raw : undefined;
}

function parseExportSubject(raw: unknown): QuestionExportFilters['subjectSlug'] {
  return raw === 'reading-writing' || raw === 'math' ? raw : undefined;
}

async function sendQuestionsExport(req: AuthRequest, res: Response, filters: QuestionExportFilters) {
  try {
    await ensureSeeded();
    const approvalFilter = filters.approvalStatus;
    const conditions = [
      approvalFilter ? eq(questions.approvalStatus, approvalFilter) : undefined,
      filters.subjectSlug ? eq(subjects.slug, filters.subjectSlug) : undefined,
      filters.ids ? inArray(questions.id, filters.ids) : undefined,
      filters.topicIds ? inArray(questions.topicId, filters.topicIds) : undefined,
    ].filter((c): c is NonNullable<typeof c> => Boolean(c));
    const rows = await db
      .select({
        question: questions,
        subjectSlug: subjects.slug,
        domainSlug: domains.slug,
        topicSlug: topics.slug,
      })
      .from(questions)
      .innerJoin(subjects, eq(questions.subjectId, subjects.id))
      .innerJoin(domains, eq(questions.domainId, domains.id))
      .innerJoin(topics, eq(questions.topicId, topics.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(
        asc(subjects.sortOrder),
        asc(domains.sortOrder),
        asc(topics.sortOrder),
        asc(questions.id)
      );

    const choicesRows = rows.length > 0 ? await db.select().from(answerChoices) : [];
    const choicesByQId = new Map<
      number,
      Record<string, { choiceText: string; wrongExplanation: string | null }>
    >();
    for (const c of choicesRows) {
      let entry = choicesByQId.get(c.questionId);
      if (!entry) {
        entry = {};
        choicesByQId.set(c.questionId, entry);
      }
      entry[c.label] = {
        choiceText: c.choiceText,
        wrongExplanation: c.wrongExplanation,
      };
    }

    const headers = [
      'code',
      'subjectSlug',
      'domainSlug',
      'topicSlug',
      'difficulty',
      'passageText',
      'promptText',
      'choiceA',
      'choiceB',
      'choiceC',
      'choiceD',
      'correctChoice',
      'explanation',
      'hintA',
      'hintB',
      'hintC',
      'hintD',
      'isPublished',
      'approvalStatus',
      'isPremium',
      'diagramUrl',
      'subtopic',
      'questionType',
      'acceptedAnswers',
      'hint',
      'desmosImageUrl',
      'desmosGuideText',
      'desmosGuideMediaUrl',
      'desmosGuideMediaType',
      'skillTag',
      'expectedTimeSec',
    ];

    const lines = [headers.join(',')];
    for (const r of rows) {
      const q = r.question;
      const choiceMap = choicesByQId.get(q.id) || {};
      const exportedDesmosUrl = q.desmosImageUrl ?? q.desmosGuideMediaUrl ?? '';
      const rowValues = [
        q.code,
        r.subjectSlug,
        r.domainSlug,
        r.topicSlug,
        q.difficulty,
        q.passageText ?? '',
        q.promptText,
        choiceMap.A?.choiceText ?? '',
        choiceMap.B?.choiceText ?? '',
        choiceMap.C?.choiceText ?? '',
        choiceMap.D?.choiceText ?? '',
        q.correctChoice,
        q.explanation,
        choiceMap.A?.wrongExplanation ?? '',
        choiceMap.B?.wrongExplanation ?? '',
        choiceMap.C?.wrongExplanation ?? '',
        choiceMap.D?.wrongExplanation ?? '',
        q.isPublished ? 'true' : 'false',
        q.approvalStatus || QUESTION_APPROVAL_APPROVED,
        q.isPremium ? 'true' : 'false',
        q.diagramUrl ?? '',
        q.subtopic ?? '',
        q.questionType,
        isSprQuestionType(q.questionType) ? q.correctChoice : '',
        q.hint ?? '',
        exportedDesmosUrl,
        q.desmosGuideText ?? '',
        exportedDesmosUrl,
        q.desmosGuideMediaType ?? '',
        q.skillTag ?? '',
        q.expectedTimeSec === null || q.expectedTimeSec === undefined ? '' : String(q.expectedTimeSec),
      ];
      lines.push(rowValues.map(escapeCsvCell).join(','));
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    await logSecurityEvent({
      eventType: 'ADMIN_QUESTIONS_EXPORT',
      severity: 'info',
      req,
      endpoint: `${req.method} /api/admin/questions/export`,
      questionCount: rows.length,
    });
    const basePrefix =
      approvalFilter === QUESTION_APPROVAL_WAITING
        ? 'satlyprep_waiting_approval_questions'
        : approvalFilter === QUESTION_APPROVAL_APPROVED
        ? 'satlyprep_approved_questions'
        : 'satlyprep_all_questions';
    const filePrefix = [
      basePrefix,
      filters.subjectSlug ? filters.subjectSlug.replace('-', '_') : null,
      filters.ids || filters.topicIds ? 'selected' : null,
    ]
      .filter(Boolean)
      .join('_');
    res.json({
      csv: `\uFEFF${lines.join('\r\n')}`,
      count: rows.length,
      filename: `${filePrefix}_${dateStamp}.csv`,
    });
  } catch (error) {
    console.error(`Error in ${req.method} /api/admin/questions/export:`, error);
    res.status(500).json({ error: 'Failed to export questions CSV.' });
  }
}

router.get('/questions/export', requireAdmin2faForSensitive('export the question bank'), (req: AuthRequest, res) =>
  sendQuestionsExport(req, res, {
    approvalStatus: parseExportApproval(req.query.approvalStatus),
    subjectSlug: parseExportSubject(req.query.subject),
  })
);

const questionExportBodySchema = z.object({
  approvalStatus: z.enum(['approved', 'waiting_for_approval']).optional(),
  subjectSlug: z.enum(['reading-writing', 'math']).optional(),
  ids: z.array(z.number().int().positive()).min(1).max(20000).optional(),
  topicIds: z.array(z.number().int().positive()).min(1).max(500).optional(),
});

// Bulk export of a chosen set (e.g. selected Waiting-for-Approval questions). The ids travel in
// the body because a large selection would overflow a query string.
router.post('/questions/export', requireAdmin2faForSensitive('export the question bank'), (req: AuthRequest, res) => {
  const parsed = questionExportBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid export request.' });
    return;
  }
  return sendQuestionsExport(req, res, parsed.data);
});

router.get('/questions/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }
    const enriched = await getEnrichedAdminQuestion(id);
    if (!enriched) {
      return res.status(404).json({ error: 'Question not found.' });
    }
    res.json({ question: enriched });
  } catch (error) {
    console.error('Error in GET /api/admin/questions/:id:', error);
    res.status(500).json({ error: 'Failed to load question.' });
  }
});

const questionPayloadSchema = z.object({
  code: z.string().trim().min(2).max(60),
  subjectId: z.number().int().positive(),
  domainId: z.number().int().positive(),
  topicId: z.number().int().positive(),
  subtopic: z.string().nullable().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard', 'boss']),
  passageText: z.string().nullable().optional(),
  promptText: z.string().min(3),
  diagramUrl: z
    .string()
    .max(2048)
    .refine(isSafeDiagramUrl, {
      message: 'Diagram URL must be an http(s) URL or a relative path starting with /.',
    })
    .nullable()
    .optional(),
  questionType: z.enum(['multiple_choice', SPR_QUESTION_TYPE]).optional(),
  // Multiple choice: "A"–"D". Student-produced response: accepted answers joined by "|".
  correctChoice: z.string().trim().min(1).max(200),
  // Optional convenience for grid-in questions (overrides correctChoice when given).
  acceptedAnswers: z.array(z.string().trim().min(1).max(12)).max(20).optional(),
  explanation: z.string().min(3),
  hint: z.string().max(4000).nullable().optional(),
  desmosGuideText: z.string().max(8000).nullable().optional(),
  desmosImageUrl: z
    .string()
    .max(2048)
    .refine(isSafeDesmosMediaUrl, {
      message: 'Desmos image URL must be an http(s) URL or a relative path starting with /.',
    })
    .nullable()
    .optional(),
  desmosGuideMediaUrl: z
    .string()
    .max(2048)
    .refine(isSafeDesmosMediaUrl, {
      message: 'Desmos guide media URL must be an http(s) URL or a relative path starting with /.',
    })
    .nullable()
    .optional(),
  desmosGuideMediaType: z.enum(['image', 'video']).nullable().optional(),
  skillTag: skillTagField,
  expectedTimeSec: expectedTimeField,
  isPublished: z.boolean().default(true),
  approvalStatus: z.enum([QUESTION_APPROVAL_APPROVED, QUESTION_APPROVAL_WAITING]).default(QUESTION_APPROVAL_APPROVED),
  isPremium: z.boolean().default(false),
  choices: z
    .array(
      z.object({
        label: z.enum(['A', 'B', 'C', 'D']),
        choiceText: z.string().min(1),
        wrongExplanation: z.string().nullable().optional(),
      })
    )
    .max(4),
});

/**
 * Checks/normalises the answer fields for a question's type. Returns the value to store in
 * correct_choice, or an error message.
 */
function resolveAnswerFields(input: {
  questionType: string;
  correctChoice: string | undefined;
  acceptedAnswers?: string[];
  choices?: Array<{ label: string }>;
  choicesRequired: boolean;
}): { ok: true; correctChoice: string | undefined } | { ok: false; error: string } {
  if (isSprQuestionType(input.questionType)) {
    const answers =
      input.acceptedAnswers ??
      (input.correctChoice !== undefined ? splitAcceptedAnswers(input.correctChoice) : undefined);
    if (answers === undefined) return { ok: true, correctChoice: undefined };
    const check = validateAcceptedAnswers(answers);
    if (!check.ok) return { ok: false, error: check.error! };
    if (input.choices && input.choices.length > 0) {
      return { ok: false, error: 'Student-produced response questions have no A–D choices.' };
    }
    return { ok: true, correctChoice: joinAcceptedAnswers(answers) };
  }
  if (input.correctChoice !== undefined && !/^[ABCD]$/.test(input.correctChoice)) {
    return { ok: false, error: 'Correct choice must be A, B, C or D for multiple-choice questions.' };
  }
  if (input.choicesRequired || input.choices !== undefined) {
    const labels = new Set((input.choices ?? []).map((c) => c.label));
    if (labels.size !== 4) {
      return { ok: false, error: 'Multiple-choice questions need exactly 4 choices (A–D).' };
    }
  }
  return { ok: true, correctChoice: input.correctChoice };
}

router.post('/questions', async (req: AuthRequest, res) => {
  try {
    const parsed = questionPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Invalid question fields.';
      return res.status(400).json({ error: msg });
    }
    const d = parsed.data;
    d.explanation = cleanExplanation(d.explanation);
    const questionType = d.questionType ?? 'multiple_choice';
    const answerFields = resolveAnswerFields({
      questionType,
      correctChoice: d.correctChoice,
      acceptedAnswers: d.acceptedAnswers,
      choices: d.choices,
      choicesRequired: true,
    });
    if (!answerFields.ok) return res.status(400).json({ error: answerFields.error });
    const [domainRow] = await db
      .select({ id: domains.id, subjectId: domains.subjectId })
      .from(domains)
      .where(eq(domains.id, d.domainId))
      .limit(1);
    if (!domainRow || domainRow.subjectId !== d.subjectId) {
      return res.status(400).json({ error: 'Domain does not belong to the selected subject.' });
    }

    const [topicRow] = await db
      .select({ id: topics.id, subjectId: topics.subjectId, domainId: topics.domainId })
      .from(topics)
      .where(eq(topics.id, d.topicId))
      .limit(1);
    if (!topicRow || topicRow.subjectId !== d.subjectId || topicRow.domainId !== d.domainId) {
      return res.status(400).json({ error: 'Topic does not belong to the selected domain and subject.' });
    }

    const [existing] = await db
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.code, d.code))
      .limit(1);

    if (existing) {
      return res.status(409).json({ error: `Question code "${d.code}" already exists.` });
    }

    const effectiveApprovalStatus = d.approvalStatus ?? QUESTION_APPROVAL_APPROVED;
    const effectivePublished =
      effectiveApprovalStatus === QUESTION_APPROVAL_WAITING ? false : d.isPublished;

    const resolvedDesmosMediaUrl = normalizeDesmosMediaForStorage(
      (d.desmosImageUrl !== undefined ? d.desmosImageUrl : d.desmosGuideMediaUrl)?.trim() || null
    );

    const createdId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(questions)
        .values({
          code: d.code,
          subjectId: d.subjectId,
          domainId: d.domainId,
          topicId: d.topicId,
          subtopic: d.subtopic?.trim() || null,
          difficulty: d.difficulty,
          passageText: d.passageText?.trim() || null,
          promptText: d.promptText,
          diagramUrl: d.diagramUrl?.trim() || null,
          questionType,
          correctChoice: answerFields.correctChoice ?? d.correctChoice,
          explanation: d.explanation,
          hint: d.hint?.trim() || null,
          desmosImageUrl: resolvedDesmosMediaUrl,
          desmosGuideText: d.desmosGuideText?.trim() || null,
          desmosGuideMediaUrl: resolvedDesmosMediaUrl,
          desmosGuideMediaType: resolvedDesmosMediaUrl
            ? d.desmosGuideMediaType ?? resolveDesmosMediaKind(resolvedDesmosMediaUrl)
            : null,
          skillTag: d.skillTag ?? null,
          expectedTimeSec: d.expectedTimeSec ?? null,
          isPublished: effectivePublished,
          approvalStatus: effectiveApprovalStatus,
          isPremium: d.isPremium,
        })
        .returning();

      for (const c of isSprQuestionType(questionType) ? [] : d.choices) {
        await tx.insert(answerChoices).values({
          questionId: created.id,
          label: c.label,
          choiceText: c.choiceText,
          wrongExplanation: c.wrongExplanation?.trim() || null,
        });
      }

      return created.id;
    });

    const enriched = await getEnrichedAdminQuestion(createdId);
    res.json({ question: enriched });
  } catch (error) {
    console.error('Error creating question:', error);
    res.status(500).json({ error: 'Failed to create question.' });
  }
});

router.patch('/questions/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const partialSchema = questionPayloadSchema.partial();
    const parsed = partialSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Invalid question update.';
      return res.status(400).json({ error: msg });
    }

    const { choices, acceptedAnswers, ...rawFields } = parsed.data;
    if (rawFields.explanation !== undefined) rawFields.explanation = cleanExplanation(rawFields.explanation);
    const [existingQ] = await db
      .select({
        id: questions.id,
        subjectId: questions.subjectId,
        domainId: questions.domainId,
        topicId: questions.topicId,
        questionType: questions.questionType,
        approvalStatus: questions.approvalStatus,
      })
      .from(questions)
      .where(eq(questions.id, id))
      .limit(1);

    if (!existingQ) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const nextType = rawFields.questionType ?? existingQ.questionType;
    const switchingType = rawFields.questionType !== undefined && rawFields.questionType !== existingQ.questionType;
    if (switchingType && rawFields.correctChoice === undefined && acceptedAnswers === undefined) {
      return res.status(400).json({ error: 'Provide the correct answer when changing the question type.' });
    }
    const answerFields = resolveAnswerFields({
      questionType: nextType,
      correctChoice: rawFields.correctChoice,
      acceptedAnswers,
      choices: isSprQuestionType(nextType) ? undefined : choices,
      choicesRequired: switchingType && !isSprQuestionType(nextType),
    });
    if (!answerFields.ok) return res.status(400).json({ error: answerFields.error });
    if (answerFields.correctChoice !== undefined) rawFields.correctChoice = answerFields.correctChoice;

    if (
      rawFields.subjectId !== undefined ||
      rawFields.domainId !== undefined ||
      rawFields.topicId !== undefined
    ) {
      const nextSubjectId = rawFields.subjectId ?? existingQ.subjectId;
      const nextDomainId = rawFields.domainId ?? existingQ.domainId;
      const nextTopicId = rawFields.topicId ?? existingQ.topicId;

      const [domainRow] = await db
        .select({ id: domains.id, subjectId: domains.subjectId })
        .from(domains)
        .where(eq(domains.id, nextDomainId))
        .limit(1);
      if (!domainRow || domainRow.subjectId !== nextSubjectId) {
        return res.status(400).json({ error: 'Domain does not belong to the selected subject.' });
      }

      const [topicRow] = await db
        .select({ id: topics.id, subjectId: topics.subjectId, domainId: topics.domainId })
        .from(topics)
        .where(eq(topics.id, nextTopicId))
        .limit(1);
      if (!topicRow || topicRow.subjectId !== nextSubjectId || topicRow.domainId !== nextDomainId) {
        return res.status(400).json({ error: 'Topic does not belong to the selected domain and subject.' });
      }
    }

    if (rawFields.code !== undefined) {
      const [duplicate] = await db
        .select({ id: questions.id })
        .from(questions)
        .where(and(eq(questions.code, rawFields.code), ne(questions.id, id)))
        .limit(1);
      if (duplicate) {
        return res
          .status(409)
          .json({ error: `Question code "${rawFields.code}" already exists.` });
      }
    }

    const effectiveApprovalStatus = rawFields.approvalStatus ?? existingQ.approvalStatus;
    const updateSet: Partial<typeof questions.$inferInsert> = {
      ...rawFields,
      updatedAt: new Date(),
    };
    if (effectiveApprovalStatus === QUESTION_APPROVAL_WAITING) {
      updateSet.isPublished = false;
    }
    if (rawFields.diagramUrl !== undefined) {
      updateSet.diagramUrl = rawFields.diagramUrl?.trim() || null;
    }
    if (rawFields.passageText !== undefined) {
      updateSet.passageText = rawFields.passageText?.trim() || null;
    }
    if (rawFields.subtopic !== undefined) {
      updateSet.subtopic = rawFields.subtopic?.trim() || null;
    }
    if (rawFields.hint !== undefined) {
      updateSet.hint = rawFields.hint?.trim() || null;
    }
    if (rawFields.desmosGuideText !== undefined) {
      updateSet.desmosGuideText = rawFields.desmosGuideText?.trim() || null;
    }
    if (rawFields.desmosImageUrl !== undefined || rawFields.desmosGuideMediaUrl !== undefined) {
      const rawUrl =
        rawFields.desmosImageUrl !== undefined
          ? rawFields.desmosImageUrl
          : rawFields.desmosGuideMediaUrl;
      const cleanedMediaUrl = normalizeDesmosMediaForStorage(rawUrl?.trim() || null);
      updateSet.desmosImageUrl = cleanedMediaUrl;
      updateSet.desmosGuideMediaUrl = cleanedMediaUrl;
      updateSet.desmosGuideMediaType = cleanedMediaUrl
        ? rawFields.desmosGuideMediaType ?? resolveDesmosMediaKind(cleanedMediaUrl)
        : null;
    } else if (rawFields.desmosGuideMediaType !== undefined) {
      updateSet.desmosGuideMediaType = rawFields.desmosGuideMediaType;
    }

    await db.transaction(async (tx) => {
      await tx.update(questions).set(updateSet).where(eq(questions.id, id));

      if (isSprQuestionType(nextType)) {
        await tx.delete(answerChoices).where(eq(answerChoices.questionId, id));
      } else if (choices) {
        for (const c of choices) {
          await tx
            .insert(answerChoices)
            .values({
              questionId: id,
              label: c.label,
              choiceText: c.choiceText,
              wrongExplanation: c.wrongExplanation?.trim() || null,
            })
            .onConflictDoUpdate({
              target: [answerChoices.questionId, answerChoices.label],
              set: {
                choiceText: c.choiceText,
                wrongExplanation: c.wrongExplanation?.trim() || null,
              },
            });
        }
      }
    });

    const enriched = await getEnrichedAdminQuestion(id);
    res.json({ question: enriched });
  } catch (error) {
    console.error('Error updating question:', error);
    res.status(500).json({ error: 'Failed to update question.' });
  }
});

router.delete('/questions/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid question ID.' });
    const [removed] = await db
      .delete(questions)
      .where(eq(questions.id, id))
      .returning({ id: questions.id });
    if (!removed) return res.status(404).json({ error: 'Question not found.' });
    res.json({ deleted: true });
  } catch (error) {
    console.error('Error deleting question:', error);
    res.status(500).json({ error: 'Failed to delete question.' });
  }
});

router.post('/questions/bulk-delete', requireAdmin2faForSensitive('bulk-delete questions'), async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      ids: z
        .array(z.number().int().positive())
        .min(1, 'Select at least one question.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error:
          parsed.error.issues[0]?.message ||
          'Provide at least one valid question ID to delete.',
      });
    }

    const uniqueIds = Array.from(new Set(parsed.data.ids));
    const DELETE_CHUNK_SIZE = 500;
    const deletedIds: number[] = [];

    await db.transaction(async (tx) => {
      for (let i = 0; i < uniqueIds.length; i += DELETE_CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + DELETE_CHUNK_SIZE);
        const removed = await tx
          .delete(questions)
          .where(inArray(questions.id, chunk))
          .returning({ id: questions.id });
        deletedIds.push(...removed.map((row) => row.id));
      }
    });

    await logSecurityEvent({
      eventType: 'ADMIN_QUESTIONS_BULK_DELETE',
      severity: 'warning',
      req,
      endpoint: 'POST /api/admin/questions/bulk-delete',
      questionCount: deletedIds.length,
      details: { requestedIdsCount: uniqueIds.length },
    });

    res.json({ deleted: true, deletedCount: deletedIds.length, deletedIds });
  } catch (error) {
    console.error('Error bulk deleting questions:', error);
    res.status(500).json({ error: 'Failed to delete selected questions.' });
  }
});

router.post('/questions/bulk-approval', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      ids: z.array(z.number().int().positive()).min(1, 'Select at least one question.'),
      approvalStatus: z.enum([QUESTION_APPROVAL_APPROVED, QUESTION_APPROVAL_WAITING]),
      publish: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Provide at least one valid question ID.',
      });
    }

    const uniqueIds = Array.from(new Set(parsed.data.ids));
    const CHUNK_SIZE = 500;
    const updatedIds: number[] = [];
    const targetApproval = parsed.data.approvalStatus;

    const updateFields: Partial<typeof questions.$inferInsert> = {
      approvalStatus: targetApproval,
      updatedAt: new Date(),
    };
    if (targetApproval === QUESTION_APPROVAL_WAITING) {
      updateFields.isPublished = false;
    } else if (parsed.data.publish !== undefined) {
      updateFields.isPublished = parsed.data.publish;
    }

    await db.transaction(async (tx) => {
      for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
        const rows = await tx
          .update(questions)
          .set(updateFields)
          .where(inArray(questions.id, chunk))
          .returning({ id: questions.id });
        updatedIds.push(...rows.map((row) => row.id));
      }
    });

    await logSecurityEvent({
      eventType:
        targetApproval === QUESTION_APPROVAL_APPROVED
          ? 'ADMIN_QUESTIONS_BULK_APPROVE'
          : 'ADMIN_QUESTIONS_BULK_MARK_WAITING',
      severity: 'info',
      req,
      endpoint: 'POST /api/admin/questions/bulk-approval',
      questionCount: updatedIds.length,
      details: { approvalStatus: targetApproval, publish: parsed.data.publish },
    });

    res.json({
      updatedCount: updatedIds.length,
      updatedIds,
      approvalStatus: targetApproval,
    });
  } catch (error) {
    console.error('Error updating bulk approval status:', error);
    res.status(500).json({ error: 'Failed to update question approval status.' });
  }
});

// Bulk Import (with duplicate-code Edit/Skip preview & field-level diff summary)
/**
 * Common topic names used by question writers → the official Digital SAT topic slugs in
 * src/db/curriculum.ts. Only used when the exact slug doesn't exist in the database.
 */
const TOPIC_SLUG_ALIASES: Record<string, string> = {
  'systems-of-linear-equations': 'systems-linear-equations',
  inequalities: 'linear-inequalities',
  'linear-models': 'linear-functions',
  'linear-equations-two-variable': 'linear-equations-two-variables',
  'quadratic-equations': 'nonlinear-equations-systems',
  'quadratic-functions': 'nonlinear-functions',
  'exponential-functions': 'nonlinear-functions',
  'function-notation': 'nonlinear-functions',
  'polynomial-expressions': 'equivalent-expressions',
  'rational-expressions': 'equivalent-expressions',
  statistics: 'one-variable-data',
  'mean-median-mode': 'one-variable-data',
  'scatterplots': 'two-variable-data',
  'ratios-rates-proportions': 'ratios-rates-proportions-units',
  probability: 'probability-conditional',
  'right-triangles': 'right-triangles-trigonometry',
  trigonometry: 'right-triangles-trigonometry',
  'similar-triangles': 'lines-angles-triangles',
  angles: 'lines-angles-triangles',
  'coordinate-geometry': 'lines-angles-triangles',
};

const bulkImportRowSchema = z.object({
  code: z.string().trim().min(2),
  subjectSlug: z.enum(['reading-writing', 'math']),
  domainSlug: z.string().trim().min(2),
  topicSlug: z.string().trim().min(2),
  difficulty: z.enum(['easy', 'medium', 'hard', 'boss']),
  passageText: z.string().nullable().optional(),
  promptText: z.string().min(3),
  // questionType: "multiple_choice" (default) or "student_produced_response" (grid-in).
  questionType: z
    .preprocess((val) => {
      const s = String(val ?? '').trim().toLowerCase();
      if (!s) return undefined;
      if (
        s === 'spr' ||
        s === 'grid-in' ||
        s === 'grid_in' ||
        s === 'student-produced-response' ||
        s === 'student_produced_response'
      ) {
        return SPR_QUESTION_TYPE;
      }
      if (s === 'mc' || s === 'multiple_choice' || s === 'multiple-choice') {
        return 'multiple_choice';
      }
      return val;
    }, z.enum(['multiple_choice', SPR_QUESTION_TYPE]).optional()),
  choiceA: z.string().nullable().optional(),
  choiceB: z.string().nullable().optional(),
  choiceC: z.string().nullable().optional(),
  choiceD: z.string().nullable().optional(),
  correctChoice: z.string().trim().max(200).nullable().optional(),
  // Grid-in only: accepted answers separated by "|" or ";" (e.g. "1/2|0.5").
  acceptedAnswers: z.string().trim().max(200).nullable().optional(),
  explanation: z.string().min(3),
  hint: z.string().max(4000).nullable().optional(),
  sprHint: z.string().max(4000).nullable().optional(),
  hintA: z.string().nullable().optional(),
  hintB: z.string().nullable().optional(),
  hintC: z.string().nullable().optional(),
  hintD: z.string().nullable().optional(),
  wrongExplanationA: z.string().nullable().optional(),
  wrongExplanationB: z.string().nullable().optional(),
  wrongExplanationC: z.string().nullable().optional(),
  wrongExplanationD: z.string().nullable().optional(),
  isPublished: z.boolean().default(true),
  approvalStatus: z
    .preprocess((val) => {
      if (val === undefined || val === null || String(val).trim() === '') return undefined;
      if (!isValidApprovalStatusInput(val)) return val;
      return normalizeApprovalStatus(val);
    }, z.enum([QUESTION_APPROVAL_APPROVED, QUESTION_APPROVAL_WAITING]).optional()),
  waitingForApproval: z
    .preprocess((val) => {
      if (val === undefined || val === null || String(val).trim() === '') return undefined;
      if (typeof val === 'boolean') return val;
      const s = String(val).trim().toLowerCase();
      if (['true', '1', 'yes', 'waiting', 'pending'].includes(s)) return true;
      if (['false', '0', 'no'].includes(s)) return false;
      return val;
    }, z.boolean().optional()),
  isPremium: z.boolean().nullable().optional(),
  diagramUrl: z.string().nullable().optional(),
  subtopic: z.string().nullable().optional(),
  desmosImageUrl: z.string().max(2048).nullable().optional(),
  desmos_image_url: z.string().max(2048).nullable().optional(),
  desmosGuideText: z.string().max(8000).nullable().optional(),
  desmosGuideMediaUrl: z.string().max(2048).nullable().optional(),
  desmosGuideMediaType: z
    .preprocess((val) => {
      const s = String(val ?? '').trim().toLowerCase();
      if (!s) return undefined;
      if (s === 'image' || s === 'photo') return 'image';
      if (s === 'video') return 'video';
      return val;
    }, z.enum(['image', 'video']).nullable().optional()),
  // Optional: absent column = leave the stored value alone; blank cell = clear it.
  skillTag: skillTagField,
  expectedTimeSec: expectedTimeField,
});

type BulkImportRowInput = z.infer<typeof bulkImportRowSchema>;

interface BulkImportFieldDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

interface PreparedBulkRow {
  rowNumber: number;
  data: BulkImportRowInput;
  subjectId: number;
  domainId: number;
  topicId: number;
  choiceMap: Array<{ label: 'A' | 'B' | 'C' | 'D'; text: string; hint: string | null }>;
}

function normalizeDiffText(val: string | null | undefined): string {
  return (val ?? '').trim();
}

async function analyzeBulkImportRows(
  rawRows: unknown[],
  options: { fetchChoices?: boolean; choiceCodeFilter?: Set<string> } = {}
) {
  const fetchChoices = options.fetchChoices ?? true;
  const [allSubjects, allDomains, allTopics] = await Promise.all([
    db.select().from(subjects),
    db.select().from(domains),
    db.select().from(topics),
  ]);

  const subjBySlug = new Map(allSubjects.map((s) => [s.slug, s]));
  const subjById = new Map(allSubjects.map((s) => [s.id, s]));
  const domBySlug = new Map(allDomains.map((d) => [d.slug, d]));
  const domById = new Map(allDomains.map((d) => [d.id, d]));
  const topBySlug = new Map(allTopics.map((t) => [t.slug, t]));
  const topById = new Map(allTopics.map((t) => [t.id, t]));

  const errors: Array<{ row: number; code?: string; message: string }> = [];
  const preparedRows: PreparedBulkRow[] = [];
  const seenCodes = new Map<string, number>();

  for (let i = 0; i < rawRows.length; i++) {
    const rawRow = rawRows[i];
    const parsed = bulkImportRowSchema.safeParse(rawRow);
    if (!parsed.success) {
      const rawCode =
        rawRow && typeof rawRow === 'object' && 'code' in rawRow
          ? String((rawRow as { code?: unknown }).code || '').trim() || undefined
          : undefined;
      errors.push({
        row: i + 1,
        ...(rawCode ? { code: rawCode } : {}),
        message: 'Missing required fields or invalid values.',
      });
      continue;
    }

    const r = parsed.data;
    r.explanation = cleanExplanation(r.explanation);
    const resolvedApproval =
      r.approvalStatus ??
      (r.waitingForApproval === true ? QUESTION_APPROVAL_WAITING : QUESTION_APPROVAL_APPROVED);
    r.approvalStatus = resolvedApproval;
    if (resolvedApproval === QUESTION_APPROVAL_WAITING) {
      r.isPublished = false;
    }
    const rowType = r.questionType ?? 'multiple_choice';
    const hasExplicitHintField =
      r.hint !== undefined ||
      r.sprHint !== undefined ||
      (isSprQuestionType(rowType) && (r.hintA !== undefined || r.wrongExplanationA !== undefined));
    if (hasExplicitHintField) {
      const candidateHint = isSprQuestionType(rowType)
        ? r.hint?.trim() || r.sprHint?.trim() || r.hintA?.trim() || r.wrongExplanationA?.trim() || ''
        : r.hint?.trim() || r.sprHint?.trim() || '';
      r.hint = candidateHint || null;
    }
    if (isSprQuestionType(rowType)) {
      const answers = (r.acceptedAnswers || r.correctChoice || '')
        .split(/[|;]/)
        .map((a) => a.trim())
        .filter(Boolean);
      const check = validateAcceptedAnswers(answers);
      if (!check.ok) {
        errors.push({ row: i + 1, code: r.code, message: check.error! });
        continue;
      }
      r.correctChoice = joinAcceptedAnswers(answers);
    } else {
      const missing = (['choiceA', 'choiceB', 'choiceC', 'choiceD'] as const).filter(
        (k) => !r[k]?.trim()
      );
      if (missing.length > 0 || !/^[ABCD]$/.test(r.correctChoice ?? '')) {
        errors.push({
          row: i + 1,
          code: r.code,
          message:
            missing.length > 0
              ? `Multiple-choice rows need ${missing.join(', ')}.`
              : 'correctChoice must be A, B, C or D (or set questionType to student_produced_response).',
        });
        continue;
      }
    }
    const prevRow = seenCodes.get(r.code);
    if (prevRow !== undefined) {
      errors.push({
        row: i + 1,
        code: r.code,
        message: `Duplicate question code "${r.code}" inside uploaded file (already in row ${prevRow}).`,
      });
      continue;
    }
    seenCodes.set(r.code, i + 1);

    const subj = subjBySlug.get(r.subjectSlug);
    const dom = domBySlug.get(r.domainSlug);
    const top =
      topBySlug.get(r.topicSlug) ?? topBySlug.get(TOPIC_SLUG_ALIASES[r.topicSlug] ?? '');
    if (!subj || !dom || !top) {
      errors.push({
        row: i + 1,
        code: r.code,
        message: `Unknown curriculum slug (${r.subjectSlug}/${r.domainSlug}/${r.topicSlug})`,
      });
      continue;
    }
    if (dom.subjectId !== subj.id || top.domainId !== dom.id || top.subjectId !== subj.id) {
      errors.push({
        row: i + 1,
        code: r.code,
        message: `Curriculum hierarchy mismatch (${r.subjectSlug}/${r.domainSlug}/${r.topicSlug})`,
      });
      continue;
    }

    if (r.diagramUrl && r.diagramUrl.trim()) {
      const trimmedUrl = r.diagramUrl.trim();
      const isRelative = trimmedUrl.startsWith('/') && !trimmedUrl.startsWith('//');
      let isSafeHttp = false;
      if (!isRelative) {
        try {
          const parsedUrl = new URL(trimmedUrl);
          isSafeHttp = parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
        } catch {
          isSafeHttp = false;
        }
      }
      if (!isRelative && !isSafeHttp) {
        errors.push({
          row: i + 1,
          code: r.code,
          message: 'diagramUrl must be a valid http(s) URL or relative path starting with /.',
        });
        continue;
      }
    }

    const incomingDesmosUrl =
      r.desmosImageUrl !== undefined
        ? r.desmosImageUrl
        : r.desmos_image_url !== undefined
        ? r.desmos_image_url
        : r.desmosGuideMediaUrl;
    if (incomingDesmosUrl !== undefined) {
      if (incomingDesmosUrl && incomingDesmosUrl.trim()) {
        if (!isSafeDesmosMediaUrl(incomingDesmosUrl)) {
          errors.push({
            row: i + 1,
            code: r.code,
            message: 'desmosImageUrl must be a valid http(s) URL or relative path starting with /.',
          });
          continue;
        }
        const trimmedDesmos = incomingDesmosUrl.trim();
        r.desmosImageUrl = trimmedDesmos;
        r.desmosGuideMediaUrl = trimmedDesmos;
        r.desmosGuideMediaType =
          r.desmosGuideMediaType ?? resolveDesmosMediaKind(trimmedDesmos);
      } else {
        r.desmosImageUrl = null;
        r.desmosGuideMediaUrl = null;
      }
    }

    preparedRows.push({
      rowNumber: i + 1,
      data: r,
      subjectId: subj.id,
      domainId: dom.id,
      topicId: top.id,
      choiceMap: isSprQuestionType(rowType) ? [] : [
        {
          label: 'A',
          text: r.choiceA ?? '',
          hint: (r.hintA?.trim() || r.wrongExplanationA?.trim() || '') || null,
        },
        {
          label: 'B',
          text: r.choiceB ?? '',
          hint: (r.hintB?.trim() || r.wrongExplanationB?.trim() || '') || null,
        },
        {
          label: 'C',
          text: r.choiceC ?? '',
          hint: (r.hintC?.trim() || r.wrongExplanationC?.trim() || '') || null,
        },
        {
          label: 'D',
          text: r.choiceD ?? '',
          hint: (r.hintD?.trim() || r.wrongExplanationD?.trim() || '') || null,
        },
      ],
    });
  }

  const uniqueCandidateCodes = Array.from(new Set(preparedRows.map((p) => p.data.code)));
  const DB_IN_CHUNK_SIZE = 2000;
  const codeChunks: string[][] = [];
  for (let i = 0; i < uniqueCandidateCodes.length; i += DB_IN_CHUNK_SIZE) {
    codeChunks.push(uniqueCandidateCodes.slice(i, i + DB_IN_CHUNK_SIZE));
  }
  const existingRowBatches = await Promise.all(
    codeChunks.map((chunk) => db.select().from(questions).where(inArray(questions.code, chunk)))
  );
  const existingRows = existingRowBatches.flat();

  const choicesByQuestionId = new Map<
    number,
    Record<string, { choiceText: string; wrongExplanation: string | null }>
  >();

  if (fetchChoices && existingRows.length > 0) {
    const choiceCodeFilter = options.choiceCodeFilter;
    const existingIds = (
      choiceCodeFilter
        ? existingRows.filter((q) => choiceCodeFilter.has(q.code))
        : existingRows
    ).map((q) => q.id);

    if (existingIds.length > 0) {
      const idChunks: number[][] = [];
      for (let i = 0; i < existingIds.length; i += DB_IN_CHUNK_SIZE) {
        idChunks.push(existingIds.slice(i, i + DB_IN_CHUNK_SIZE));
      }
      const choicesBatches = await Promise.all(
        idChunks.map((chunk) =>
          db.select().from(answerChoices).where(inArray(answerChoices.questionId, chunk))
        )
      );
      for (const c of choicesBatches.flat()) {
        let map = choicesByQuestionId.get(c.questionId);
        if (!map) {
          map = {};
          choicesByQuestionId.set(c.questionId, map);
        }
        map[c.label] = { choiceText: c.choiceText, wrongExplanation: c.wrongExplanation };
      }
    }
  }

  const existingByCode = new Map(existingRows.map((q) => [q.code, q]));

  const computeQuestionDiffs = (
    existing: typeof questions.$inferSelect,
    incoming: PreparedBulkRow
  ): BulkImportFieldDiff[] => {
    const diffs: BulkImportFieldDiff[] = [];
    const r = incoming.data;
    const oldSubj = subjById.get(existing.subjectId)?.slug || String(existing.subjectId);
    const oldDom = domById.get(existing.domainId)?.slug || String(existing.domainId);
    const oldTop = topById.get(existing.topicId)?.slug || String(existing.topicId);
    const oldChoices = choicesByQuestionId.get(existing.id) || {};

    const pushIfChanged = (
      field: string,
      label: string,
      beforeRaw: string | null | undefined,
      afterRaw: string | null | undefined
    ) => {
      const before = normalizeDiffText(beforeRaw);
      const after = normalizeDiffText(afterRaw);
      if (before !== after) {
        diffs.push({ field, label, before, after });
      }
    };

    pushIfChanged('subjectSlug', 'Subject', oldSubj, r.subjectSlug);
    pushIfChanged('domainSlug', 'Domain', oldDom, r.domainSlug);
    pushIfChanged('topicSlug', 'Topic', oldTop, r.topicSlug);
    pushIfChanged('difficulty', 'Difficulty', existing.difficulty, r.difficulty);
    pushIfChanged('questionType', 'Question Type', existing.questionType, r.questionType);
    pushIfChanged('passageText', 'Passage', existing.passageText, r.passageText);
    pushIfChanged('promptText', 'Question', existing.promptText, r.promptText);

    for (const c of incoming.choiceMap) {
      const oldChoice = oldChoices[c.label];
      pushIfChanged(`choice${c.label}`, `Choice ${c.label}`, oldChoice?.choiceText, c.text);
      pushIfChanged(`hint${c.label}`, `Hint (${c.label})`, oldChoice?.wrongExplanation, c.hint);
    }

    pushIfChanged('correctChoice', 'Correct Choice', existing.correctChoice, r.correctChoice);
    pushIfChanged('explanation', 'Explanation', existing.explanation, r.explanation);
    if (r.hint !== undefined) {
      pushIfChanged('hint', 'Hint', existing.hint, r.hint);
    }

    if (existing.isPublished !== r.isPublished) {
      diffs.push({
        field: 'isPublished',
        label: 'Published Status',
        before: existing.isPublished ? 'Published' : 'Draft',
        after: r.isPublished ? 'Published' : 'Draft',
      });
    }

    const existingApproval = existing.approvalStatus || QUESTION_APPROVAL_APPROVED;
    const incomingApproval = r.approvalStatus || QUESTION_APPROVAL_APPROVED;
    if (existingApproval !== incomingApproval) {
      diffs.push({
        field: 'approvalStatus',
        label: 'Approval Status',
        before: formatApprovalStatusLabel(existingApproval),
        after: formatApprovalStatusLabel(incomingApproval),
      });
    }

    if (r.isPremium !== undefined && existing.isPremium !== r.isPremium) {
      diffs.push({
        field: 'isPremium',
        label: 'Premium Tier',
        before: existing.isPremium ? 'Premium' : 'Free',
        after: r.isPremium ? 'Premium' : 'Free',
      });
    }

    if (r.diagramUrl !== undefined) {
      pushIfChanged('diagramUrl', 'Diagram URL', existing.diagramUrl, r.diagramUrl);
    }
    if (r.subtopic !== undefined) {
      pushIfChanged('subtopic', 'Subtopic', existing.subtopic, r.subtopic);
    }
    if (r.desmosGuideText !== undefined) {
      pushIfChanged('desmosGuideText', 'Desmos Guide Text', existing.desmosGuideText, r.desmosGuideText);
    }
    if (r.skillTag !== undefined) {
      pushIfChanged('skillTag', 'Skill Tag', existing.skillTag, r.skillTag);
    }
    if (r.expectedTimeSec !== undefined) {
      pushIfChanged(
        'expectedTimeSec',
        'Expected Time (s)',
        existing.expectedTimeSec === null ? null : String(existing.expectedTimeSec),
        r.expectedTimeSec === null ? null : String(r.expectedTimeSec)
      );
    }
    if (r.desmosImageUrl !== undefined || r.desmosGuideMediaUrl !== undefined) {
      pushIfChanged(
        'desmosImageUrl',
        'Desmos Guide Media',
        existing.desmosImageUrl || existing.desmosGuideMediaUrl,
        r.desmosImageUrl ?? r.desmosGuideMediaUrl
      );
    }

    return diffs;
  };

  return {
    preparedRows,
    existingByCode,
    errors,
    computeQuestionDiffs,
  };
}

/**
 * Sets only skill tags and expected times, matched by question code (see applySkillTagImport).
 * Never touches question content, answers, difficulty or Premium flags.
 */
router.post('/questions/skill-tags', async (req: AuthRequest, res) => {
  try {
    const result = await applySkillTagImport(req.body?.rows, { dryRun: req.body?.dryRun === true });
    if (!result.ok) return res.status(400).json({ error: result.error });
    if (!result.dryRun && result.updated > 0) {
      await logSecurityEvent({
        eventType: 'ADMIN_QUESTION_SKILL_TAGS_IMPORT',
        severity: 'info',
        req,
        endpoint: 'POST /api/admin/questions/skill-tags',
        questionCount: result.updated,
      });
    }
    const { ok: _ok, ...body } = result;
    res.json(body);
  } catch (error) {
    console.error('Error importing skill tags:', error);
    res.status(500).json({ error: 'Failed to import skill tags.' });
  }
});

router.post('/questions/import-preview', adminImportJsonParser, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: 'No rows provided for import.' });
    }

    const { preparedRows, existingByCode, errors, computeQuestionDiffs } =
      await analyzeBulkImportRows(rows, { fetchChoices: true });

    const duplicates: Array<{
      row: number;
      code: string;
      existingQuestionId: number;
      hasChanges: boolean;
      changedFields: BulkImportFieldDiff[];
    }> = [];
    const unchangedRowNumbers: number[] = [];
    let newCount = 0;
    let unchangedCount = 0;

    for (const item of preparedRows) {
      const existing = existingByCode.get(item.data.code);
      if (existing) {
        const changedFields = computeQuestionDiffs(existing, item);
        if (changedFields.length === 0) {
          // Matches existing question identically — skip automatically.
          unchangedCount += 1;
          unchangedRowNumbers.push(item.rowNumber);
          continue;
        }
        duplicates.push({
          row: item.rowNumber,
          code: item.data.code,
          existingQuestionId: existing.id,
          hasChanges: true,
          changedFields,
        });
      } else {
        newCount += 1;
      }
    }

    res.json({
      totalRows: rows.length,
      newCount,
      unchangedCount,
      unchangedRowNumbers,
      duplicateCount: duplicates.length,
      errorCount: errors.length,
      duplicates,
      errors,
    });
  } catch (error) {
    console.error('Error previewing bulk import:', error);
    res.status(500).json({ error: 'Failed to inspect bulk import rows.' });
  }
});

router.post('/questions/import', adminImportJsonParser, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: 'No rows provided for import.' });
    }

    const decisionsSchema = z.record(z.string(), z.enum(['edit', 'skip'])).optional();
    const parsedDecisions = decisionsSchema.safeParse(req.body?.conflictDecisions);
    const conflictDecisions = parsedDecisions.success ? parsedDecisions.data || {} : {};
    const editCodeFilter = new Set(
      Object.entries(conflictDecisions)
        .filter(([, decision]) => decision === 'edit')
        .map(([code]) => code)
    );

    const { preparedRows, existingByCode, errors, computeQuestionDiffs } =
      await analyzeBulkImportRows(rows, {
        fetchChoices: editCodeFilter.size > 0,
        choiceCodeFilter: editCodeFilter,
      });

    const toInsert: PreparedBulkRow[] = [];
    const toUpdate: Array<{
      item: PreparedBulkRow;
      existing: typeof questions.$inferSelect;
      changedFields: BulkImportFieldDiff[];
      updateValues: Partial<typeof questions.$inferInsert>;
    }> = [];
    const updatedQuestions: Array<{
      row: number;
      code: string;
      editedFields: string[];
      changedFields: BulkImportFieldDiff[];
    }> = [];
    const skippedQuestions: Array<{ row: number; code: string }> = [];

    for (const item of preparedRows) {
      const r = item.data;
      const existing = existingByCode.get(r.code);

      if (existing) {
        const decision = conflictDecisions[r.code] ?? 'skip';
        if (decision !== 'edit') {
          skippedQuestions.push({ row: item.rowNumber, code: r.code });
          continue;
        }

        const changedFields = computeQuestionDiffs(existing, item);
        if (changedFields.length === 0) {
          skippedQuestions.push({ row: item.rowNumber, code: r.code });
          continue;
        }

        const updateValues: Partial<typeof questions.$inferInsert> = {
          subjectId: item.subjectId,
          domainId: item.domainId,
          topicId: item.topicId,
          difficulty: r.difficulty,
          passageText: r.passageText?.trim() || null,
          promptText: r.promptText,
          questionType: r.questionType ?? 'multiple_choice',
          correctChoice: r.correctChoice!,
          explanation: r.explanation,
          isPublished: r.approvalStatus === QUESTION_APPROVAL_WAITING ? false : r.isPublished,
          approvalStatus: r.approvalStatus ?? QUESTION_APPROVAL_APPROVED,
          updatedAt: new Date(),
        };
        if (r.isPremium !== undefined && r.isPremium !== null) {
          updateValues.isPremium = Boolean(r.isPremium);
        }
        if (r.diagramUrl !== undefined) {
          updateValues.diagramUrl = r.diagramUrl ? r.diagramUrl.trim() || null : null;
        }
        if (r.subtopic !== undefined) {
          updateValues.subtopic = r.subtopic ? r.subtopic.trim() || null : null;
        }
        if (r.hint !== undefined) {
          updateValues.hint = r.hint ? r.hint.trim() || null : null;
        }
        if (r.desmosGuideText !== undefined) {
          updateValues.desmosGuideText = r.desmosGuideText ? r.desmosGuideText.trim() || null : null;
        }
        if (r.skillTag !== undefined) updateValues.skillTag = r.skillTag;
        if (r.expectedTimeSec !== undefined) updateValues.expectedTimeSec = r.expectedTimeSec;
        if (r.desmosImageUrl !== undefined || r.desmosGuideMediaUrl !== undefined) {
          const mediaUrl = (r.desmosImageUrl ?? r.desmosGuideMediaUrl)?.trim() || null;
          updateValues.desmosImageUrl = mediaUrl;
          updateValues.desmosGuideMediaUrl = mediaUrl;
          updateValues.desmosGuideMediaType = mediaUrl
            ? r.desmosGuideMediaType ?? resolveDesmosMediaKind(mediaUrl)
            : null;
        }

        toUpdate.push({ item, existing, changedFields, updateValues });
        updatedQuestions.push({
          row: item.rowNumber,
          code: r.code,
          editedFields: changedFields.map((d) => d.label),
          changedFields,
        });
        continue;
      }

      toInsert.push(item);
    }

    if (toInsert.length > 0 || toUpdate.length > 0) {
      await db.transaction(async (tx) => {
        if (toUpdate.length > 0) {
          const UPDATE_CONCURRENCY = 25;
          for (let i = 0; i < toUpdate.length; i += UPDATE_CONCURRENCY) {
            const chunk = toUpdate.slice(i, i + UPDATE_CONCURRENCY);
            await Promise.all(
              chunk.map(({ existing, updateValues }) =>
                tx.update(questions).set(updateValues).where(eq(questions.id, existing.id))
              )
            );
          }

          const allUpdatedIds = toUpdate.map((u) => u.existing.id);
          const DELETE_CHUNK = 1000;
          for (let i = 0; i < allUpdatedIds.length; i += DELETE_CHUNK) {
            await tx
              .delete(answerChoices)
              .where(inArray(answerChoices.questionId, allUpdatedIds.slice(i, i + DELETE_CHUNK)));
          }

          const updatedChoices: Array<typeof answerChoices.$inferInsert> = [];
          for (const { item, existing } of toUpdate) {
            if (!isSprQuestionType(item.data.questionType)) {
              for (const c of item.choiceMap) {
                updatedChoices.push({
                  questionId: existing.id,
                  label: c.label,
                  choiceText: c.text,
                  wrongExplanation: c.hint,
                });
              }
            }
          }
          const CHOICE_BATCH = 500;
          for (let i = 0; i < updatedChoices.length; i += CHOICE_BATCH) {
            await tx.insert(answerChoices).values(updatedChoices.slice(i, i + CHOICE_BATCH));
          }
        }

        if (toInsert.length > 0) {
          const INSERT_BATCH = 200;
          const CHOICE_BATCH = 500;
          for (let i = 0; i < toInsert.length; i += INSERT_BATCH) {
            const batch = toInsert.slice(i, i + INSERT_BATCH);
            const insertedRows = await tx
              .insert(questions)
              .values(
                batch.map((item) => {
                  const r = item.data;
                  return {
                    code: r.code,
                    subjectId: item.subjectId,
                    domainId: item.domainId,
                    topicId: item.topicId,
                    difficulty: r.difficulty,
                    passageText: r.passageText ? r.passageText.trim() || null : null,
                    promptText: r.promptText,
                    questionType: r.questionType ?? 'multiple_choice',
                    correctChoice: r.correctChoice!,
                    explanation: r.explanation,
                    skillTag: r.skillTag ?? null,
                    expectedTimeSec: r.expectedTimeSec ?? null,
                    isPublished:
                      r.approvalStatus === QUESTION_APPROVAL_WAITING ? false : r.isPublished,
                    approvalStatus: r.approvalStatus ?? QUESTION_APPROVAL_APPROVED,
                    ...(r.isPremium !== undefined && r.isPremium !== null
                      ? { isPremium: Boolean(r.isPremium) }
                      : {}),
                    ...(r.diagramUrl !== undefined
                      ? { diagramUrl: r.diagramUrl ? r.diagramUrl.trim() || null : null }
                      : {}),
                    ...(r.subtopic !== undefined
                      ? { subtopic: r.subtopic ? r.subtopic.trim() || null : null }
                      : {}),
                    ...(r.hint !== undefined
                      ? { hint: r.hint ? r.hint.trim() || null : null }
                      : {}),
                    ...(r.desmosGuideText !== undefined
                      ? { desmosGuideText: r.desmosGuideText ? r.desmosGuideText.trim() || null : null }
                      : {}),
                    ...(r.desmosImageUrl !== undefined || r.desmosGuideMediaUrl !== undefined
                      ? (() => {
                          const mediaUrl =
                            (r.desmosImageUrl ?? r.desmosGuideMediaUrl)?.trim() || null;
                          return {
                            desmosImageUrl: mediaUrl,
                            desmosGuideMediaUrl: mediaUrl,
                            desmosGuideMediaType: mediaUrl
                              ? r.desmosGuideMediaType ?? resolveDesmosMediaKind(mediaUrl)
                              : null,
                          };
                        })()
                      : {}),
                  };
                })
              )
              .returning({ id: questions.id, code: questions.code });

            const insertedIdByCode = new Map(insertedRows.map((row) => [row.code, row.id]));
            const choiceValues: Array<typeof answerChoices.$inferInsert> = [];
            for (const item of batch) {
              const qId = insertedIdByCode.get(item.data.code);
              if (!qId) continue;
              for (const c of item.choiceMap) {
                choiceValues.push({
                  questionId: qId,
                  label: c.label,
                  choiceText: c.text,
                  wrongExplanation: c.hint,
                });
              }
            }
            for (let j = 0; j < choiceValues.length; j += CHOICE_BATCH) {
              await tx.insert(answerChoices).values(choiceValues.slice(j, j + CHOICE_BATCH));
            }
          }
        }
      });
    }

    const importedCount = toInsert.length;
    const updatedCount = toUpdate.length;
    const skippedCount = skippedQuestions.length;

    await logSecurityEvent({
      eventType: 'ADMIN_QUESTIONS_BULK_IMPORT',
      severity: 'info',
      req,
      endpoint: 'POST /api/admin/questions/import',
      questionCount: importedCount + updatedCount,
      details: {
        submittedRows: rows.length,
        importedCount,
        updatedCount,
        skippedCount,
        errorCount: errors.length,
      },
    });

    res.json({
      importedCount,
      updatedCount,
      skippedCount,
      updatedQuestions,
      skippedQuestions,
      errors,
    });
  } catch (error) {
    console.error('Error in bulk import:', error);
    res.status(500).json({ error: 'Bulk import failed.' });
  }
});

// Question diagram upload (stored in Postgres like score images; served publicly)
router.post('/question-diagrams', async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        dataUrl: z.string().min(32).max(5_000_000),
        altText: z.string().trim().min(3, 'Describe the figure for screen readers (alt text).').max(300),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid upload.' });
    }
    const image = parseAndValidateImageDataUrl(parsed.data.dataUrl);
    if (!image) {
      return res.status(400).json({ error: 'Upload a PNG, JPEG or WebP image up to 3 MB.' });
    }
    let row: { id: number };
    try {
      [row] = await db
        .insert(questionDiagrams)
        .values({
          mimeType: image.mimeType,
          imageDataBase64: image.base64,
          altText: parsed.data.altText,
          uploadedByUserId: req.dbUser!.id,
        })
        .returning({ id: questionDiagrams.id });
    } catch {
      return res.status(503).json({
        error: 'The question_diagrams table is missing. Run the database migration first.',
      });
    }
    const url = `/api/question-bank/diagrams/${row.id}?alt=${encodeURIComponent(parsed.data.altText)}`;
    res.json({ id: row.id, url });
  } catch (error) {
    console.error('Error uploading question diagram:', error);
    res.status(500).json({ error: 'Failed to upload diagram.' });
  }
});

// Exam Categories Management
router.get('/exam-categories', async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const categories = await getExamCategories();
    res.json({ categories });
  } catch (error) {
    console.error('Error loading exam categories:', error);
    res.status(500).json({ error: 'Failed to load test categories.' });
  }
});

router.post('/exam-categories', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const name = normalizeExamCategoryName(req.body?.name);
    if (!name) {
      return res.status(400).json({ error: 'Category name must be between 1 and 40 characters.' });
    }
    const current = await getExamCategories();
    if (current.some((c) => c.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: `Category "${name}" already exists.` });
    }
    if (current.length >= MAX_EXAM_CATEGORIES) {
      return res.status(400).json({ error: `Maximum of ${MAX_EXAM_CATEGORIES} categories reached.` });
    }
    const nextList = isYearCategory(name)
      ? sortExamCategoriesDesc([...current, name])
      : [...current, name];
    const categories = await setExamCategories(nextList, req.dbUser!.email);
    await logSecurityEvent({
      req,
      eventType: 'ADMIN_EXAM_CATEGORY_ADDED',
      severity: 'info',
      endpoint: req.originalUrl,
      details: { name },
    });
    res.status(201).json({ categories });
  } catch (error) {
    console.error('Error adding exam category:', error);
    res.status(500).json({ error: 'Failed to add test category.' });
  }
});

router.patch('/exam-categories', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const renameParsed = z
      .object({
        oldName: z.string(),
        newName: z.string(),
      })
      .safeParse(req.body);
    if (renameParsed.success) {
      const oldName = normalizeExamCategoryName(renameParsed.data.oldName);
      const newName = normalizeExamCategoryName(renameParsed.data.newName);
      if (!oldName || !newName) {
        return res.status(400).json({ error: 'Category name must be between 1 and 40 characters.' });
      }
      const current = await getExamCategories();
      const idx = current.findIndex((c) => c.toLowerCase() === oldName.toLowerCase());
      if (idx === -1) {
        return res.status(404).json({ error: `Category "${oldName}" not found.` });
      }
      const exactOldName = current[idx];
      const duplicate = current.some(
        (c, i) => i !== idx && c.toLowerCase() === newName.toLowerCase()
      );
      if (duplicate) {
        return res.status(409).json({ error: `Category "${newName}" already exists.` });
      }
      const next = [...current];
      next[idx] = newName;
      const categories = await setExamCategories(next, req.dbUser!.email);
      await db
        .update(exams)
        .set({ category: newName })
        .where(sql`lower(${exams.category}) = ${exactOldName.toLowerCase()}`);
      await logSecurityEvent({
        req,
        eventType: 'ADMIN_EXAM_CATEGORY_RENAMED',
        severity: 'info',
        endpoint: req.originalUrl,
        details: { oldName: exactOldName, newName },
      });
      return res.json({ categories });
    }

    const reorderParsed = z
      .object({
        categories: z.array(z.string()).max(MAX_EXAM_CATEGORIES),
      })
      .safeParse(req.body);
    if (!reorderParsed.success) {
      return res.status(400).json({ error: 'Invalid category update payload.' });
    }
    const sanitized = sanitizeExamCategories(reorderParsed.data.categories);
    const categories = await setExamCategories(sanitized, req.dbUser!.email);
    res.json({ categories });
  } catch (error) {
    console.error('Error updating exam categories:', error);
    res.status(500).json({ error: 'Failed to update test categories.' });
  }
});

router.delete('/exam-categories', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const rawName = req.body?.name ?? req.query?.name;
    const name = normalizeExamCategoryName(rawName);
    if (!name) {
      return res.status(400).json({ error: 'Category name is required.' });
    }
    const current = await getExamCategories();
    const idx = current.findIndex((c) => c.toLowerCase() === name.toLowerCase());
    if (idx === -1) {
      return res.status(404).json({ error: `Category "${name}" not found.` });
    }
    const exactName = current[idx];
    const remaining = current.filter((_, i) => i !== idx);
    const fallbackCategory = remaining[remaining.length - 1] || DEFAULT_EXAM_CATEGORY;
    const categories = await setExamCategories(remaining, req.dbUser!.email);
    await db
      .update(exams)
      .set({ category: fallbackCategory })
      .where(sql`lower(${exams.category}) = ${exactName.toLowerCase()}`);
    await logSecurityEvent({
      req,
      eventType: 'ADMIN_EXAM_CATEGORY_DELETED',
      severity: 'info',
      endpoint: req.originalUrl,
      details: { removed: exactName, fallbackCategory },
    });
    res.json({ categories, fallbackCategory });
  } catch (error) {
    console.error('Error deleting exam category:', error);
    res.status(500).json({ error: 'Failed to remove test category.' });
  }
});

// Exam Tags Management
router.get('/exam-tags', async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const tags = await getExamTags();
    res.json({ tags });
  } catch (error) {
    console.error('Error loading exam tags:', error);
    res.status(500).json({ error: 'Failed to load test tags.' });
  }
});

router.post('/exam-tags', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const name = normalizeExamTagName(req.body?.name);
    if (!name) {
      return res
        .status(400)
        .json({ error: `Tag name must be between 1 and ${MAX_EXAM_TAG_LENGTH} characters.` });
    }
    const current = await getExamTags();
    if (current.some((t) => t.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: `Tag "${name}" already exists.` });
    }
    if (current.length >= MAX_EXAM_TAGS) {
      return res.status(400).json({ error: `Maximum of ${MAX_EXAM_TAGS} tags reached.` });
    }
    const tags = await setExamTags([...current, name], req.dbUser!.email);
    await logSecurityEvent({
      req,
      eventType: 'ADMIN_EXAM_TAG_ADDED',
      severity: 'info',
      endpoint: req.originalUrl,
      details: { name },
    });
    res.status(201).json({ tags });
  } catch (error) {
    console.error('Error adding exam tag:', error);
    res.status(500).json({ error: 'Failed to add test tag.' });
  }
});

router.patch('/exam-tags', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const renameParsed = z
      .object({
        oldName: z.string(),
        newName: z.string(),
      })
      .safeParse(req.body);
    if (renameParsed.success) {
      const oldName = normalizeExamTagName(renameParsed.data.oldName);
      const newName = normalizeExamTagName(renameParsed.data.newName);
      if (!oldName || !newName) {
        return res
          .status(400)
          .json({ error: `Tag name must be between 1 and ${MAX_EXAM_TAG_LENGTH} characters.` });
      }
      const current = await getExamTags();
      const idx = current.findIndex((t) => t.toLowerCase() === oldName.toLowerCase());
      if (idx === -1) {
        return res.status(404).json({ error: `Tag "${oldName}" not found.` });
      }
      const exactOldName = current[idx];
      const duplicate = current.some(
        (t, i) => i !== idx && t.toLowerCase() === newName.toLowerCase()
      );
      if (duplicate) {
        return res.status(409).json({ error: `Tag "${newName}" already exists.` });
      }
      const next = [...current];
      next[idx] = newName;
      const tags = await setExamTags(next, req.dbUser!.email);

      const allExams = await db.select({ id: exams.id, tagsJson: exams.tagsJson }).from(exams);
      for (const row of allExams) {
        const existing = sanitizeExamTags(row.tagsJson);
        const hasOld = existing.some((t) => t.toLowerCase() === exactOldName.toLowerCase());
        if (hasOld) {
          const updatedTags = sanitizeExamTags(
            existing.map((t) => (t.toLowerCase() === exactOldName.toLowerCase() ? newName : t)),
            tags
          );
          await db.update(exams).set({ tagsJson: updatedTags }).where(eq(exams.id, row.id));
        }
      }

      await logSecurityEvent({
        req,
        eventType: 'ADMIN_EXAM_TAG_RENAMED',
        severity: 'info',
        endpoint: req.originalUrl,
        details: { oldName: exactOldName, newName },
      });
      return res.json({ tags });
    }

    const reorderParsed = z
      .object({
        tags: z.array(z.string()).max(MAX_EXAM_TAGS),
      })
      .safeParse(req.body);
    if (!reorderParsed.success) {
      return res.status(400).json({ error: 'Invalid tag update payload.' });
    }
    const sanitized = sanitizeExamTags(reorderParsed.data.tags);
    const tags = await setExamTags(sanitized, req.dbUser!.email);
    res.json({ tags });
  } catch (error) {
    console.error('Error updating exam tags:', error);
    res.status(500).json({ error: 'Failed to update test tags.' });
  }
});

router.delete('/exam-tags', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const rawName = req.body?.name ?? req.query?.name;
    const name = normalizeExamTagName(rawName);
    if (!name) {
      return res.status(400).json({ error: 'Tag name is required.' });
    }
    const current = await getExamTags();
    const idx = current.findIndex((t) => t.toLowerCase() === name.toLowerCase());
    if (idx === -1) {
      return res.status(404).json({ error: `Tag "${name}" not found.` });
    }
    const exactName = current[idx];
    const remaining = current.filter((_, i) => i !== idx);
    const tags = await setExamTags(remaining, req.dbUser!.email);

    const allExams = await db.select({ id: exams.id, tagsJson: exams.tagsJson }).from(exams);
    for (const row of allExams) {
      const existing = sanitizeExamTags(row.tagsJson);
      if (existing.some((t) => t.toLowerCase() === exactName.toLowerCase())) {
        const filtered = existing.filter((t) => t.toLowerCase() !== exactName.toLowerCase());
        await db.update(exams).set({ tagsJson: filtered }).where(eq(exams.id, row.id));
      }
    }

    await logSecurityEvent({
      req,
      eventType: 'ADMIN_EXAM_TAG_DELETED',
      severity: 'info',
      endpoint: req.originalUrl,
      details: { removed: exactName },
    });
    res.json({ tags });
  } catch (error) {
    console.error('Error deleting exam tag:', error);
    res.status(500).json({ error: 'Failed to remove test tag.' });
  }
});

// Exam Management
router.get('/exams', async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [categories, tags, allExams, allModules] = await Promise.all([
      getExamCategories(),
      getExamTags(),
      db.select().from(exams).orderBy(asc(exams.sortOrder), asc(exams.id)),
      db.select().from(examModules).orderBy(examModules.id),
    ]);
    const moduleCounts =
      allModules.length > 0
        ? await db
            .select({ moduleId: examQuestions.moduleId, n: sql<number>`count(*)::int` })
            .from(examQuestions)
            .groupBy(examQuestions.moduleId)
        : [];
    const countMap = new Map(moduleCounts.map((c) => [c.moduleId, Number(c.n)]));
    res.json({
      categories,
      tags,
      exams: allExams.map((e) => ({
        ...e,
        category: resolveExamCategory(e.category, categories),
        tags: sanitizeExamTags(e.tagsJson, tags),
        modules: allModules
          .filter((m) => m.examId === e.id)
          .map((m) => ({
            ...m,
            assignedQuestionCount: countMap.get(m.id) ?? 0,
            requiredQuestionCount: Math.max(m.questionCount, requiredQuestionCountForModule(m)),
          })),
      })),
    });
  } catch (error) {
    console.error('Error loading admin exams:', error);
    res.status(500).json({ error: 'Failed to load exams.' });
  }
});

router.get(
  '/exams/:id/export',
  requireAdmin2faForSensitive('export a test as CSV'),
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const id = parsePositiveIntId(req.params.id);
      if (!id) {
        return res.status(400).json({ error: 'Invalid exam ID.' });
      }

      const [exam] = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
      if (!exam) {
        return res.status(404).json({ error: 'Exam not found.' });
      }

      const rawMods = await db.select().from(examModules).where(eq(examModules.examId, id));
      const sortedMods = [...rawMods].sort((a, b) => {
        const secA = a.section === 'reading-writing' ? 0 : 1;
        const secB = b.section === 'reading-writing' ? 0 : 1;
        if (secA !== secB) return secA - secB;
        if (a.moduleNumber !== b.moduleNumber) return a.moduleNumber - b.moduleNumber;
        const varOrder = (v: string) => (v === 'base' ? 0 : v === 'easier' ? 1 : 2);
        const vDiff = varOrder(a.variant) - varOrder(b.variant);
        if (vDiff !== 0) return vDiff;
        return a.id - b.id;
      });

      const modIds = sortedMods.map((m) => m.id);
      const rows =
        modIds.length > 0
          ? await db
              .select({
                moduleId: examQuestions.moduleId,
                questionOrder: examQuestions.questionOrder,
                question: questions,
                subjectSlug: subjects.slug,
                domainSlug: domains.slug,
                topicSlug: topics.slug,
              })
              .from(examQuestions)
              .innerJoin(questions, eq(examQuestions.questionId, questions.id))
              .innerJoin(subjects, eq(questions.subjectId, subjects.id))
              .innerJoin(domains, eq(questions.domainId, domains.id))
              .innerJoin(topics, eq(questions.topicId, topics.id))
              .where(inArray(examQuestions.moduleId, modIds))
              .orderBy(asc(examQuestions.questionOrder))
          : [];

      const qIds = Array.from(new Set(rows.map((r) => r.question.id)));
      const choicesRows =
        qIds.length > 0
          ? await db.select().from(answerChoices).where(inArray(answerChoices.questionId, qIds))
          : [];
      const choicesByQId = new Map<
        number,
        Record<string, { choiceText: string; wrongExplanation: string | null }>
      >();
      for (const c of choicesRows) {
        let entry = choicesByQId.get(c.questionId);
        if (!entry) {
          entry = {};
          choicesByQId.set(c.questionId, entry);
        }
        entry[c.label] = {
          choiceText: c.choiceText,
          wrongExplanation: c.wrongExplanation,
        };
      }

      const headers = [
        'index',
        'code',
        'module',
        'subjectSlug',
        'domainSlug',
        'topicSlug',
        'difficulty',
        'questionType',
        'passageText',
        'promptText',
        'choiceA',
        'choiceB',
        'choiceC',
        'choiceD',
        'correctChoice',
        'acceptedAnswers',
        'explanation',
        'hint',
        'hintA',
        'hintB',
        'hintC',
        'hintD',
        'isPublished',
        'approvalStatus',
        'isPremium',
        'subtopic',
        'diagramUrl',
        'desmosImageUrl',
        'desmosGuideText',
        'sourceInfo',
      ];

      const lines = [headers.join(',')];
      let rowIndex = 0;
      for (const mod of sortedMods) {
        const moduleTag =
          mod.moduleNumber === 1
            ? '1'
            : mod.variant === 'easier'
            ? '2-easier'
            : '2-harder';
        const modRows = rows.filter((r) => r.moduleId === mod.id);
        for (const r of modRows) {
          const q = r.question;
          const choiceMap = choicesByQId.get(q.id) || {};
          const exportedDesmosUrl = q.desmosImageUrl ?? q.desmosGuideMediaUrl ?? '';
          const isSpr = isSprQuestionType(q.questionType);
          const rowValues = [
            rowIndex,
            q.code,
            moduleTag,
            r.subjectSlug,
            r.domainSlug,
            r.topicSlug,
            q.difficulty,
            q.questionType,
            q.passageText ?? '',
            q.promptText,
            choiceMap.A?.choiceText ?? '',
            choiceMap.B?.choiceText ?? '',
            choiceMap.C?.choiceText ?? '',
            choiceMap.D?.choiceText ?? '',
            isSpr ? '' : q.correctChoice,
            isSpr ? q.correctChoice : '',
            q.explanation,
            q.hint ?? '',
            choiceMap.A?.wrongExplanation ?? '',
            choiceMap.B?.wrongExplanation ?? '',
            choiceMap.C?.wrongExplanation ?? '',
            choiceMap.D?.wrongExplanation ?? '',
            q.isPublished ? 'true' : 'false',
            q.approvalStatus || QUESTION_APPROVAL_APPROVED,
            q.isPremium ? 'true' : 'false',
            q.subtopic || mod.title,
            q.diagramUrl ?? '',
            exportedDesmosUrl,
            q.desmosGuideText ?? '',
            q.sourceInfo ?? '',
          ];
          lines.push(rowValues.map(escapeCsvCell).join(','));
          rowIndex += 1;
        }
      }

      const safeTitle = exam.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || `test_${exam.id}`;
      const dateStamp = new Date().toISOString().slice(0, 10);

      await logSecurityEvent({
        eventType: 'ADMIN_EXAM_EXPORTED',
        severity: 'info',
        req,
        endpoint: req.originalUrl,
        questionCount: rowIndex,
        details: { examId: exam.id, title: exam.title },
      });

      res.json({
        csv: `\uFEFF${lines.join('\r\n')}`,
        count: rowIndex,
        filename: `${safeTitle}_${dateStamp}.csv`,
      });
    } catch (error) {
      console.error('Error exporting exam CSV:', error);
      res.status(500).json({ error: 'Failed to export test CSV.' });
    }
  }
);

router.get('/exams/:id/questions', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid exam ID.' });
    }

    const [exam] = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
    if (!exam) {
      return res.status(404).json({ error: 'Exam not found.' });
    }

    const rawMods = await db.select().from(examModules).where(eq(examModules.examId, id));
    const sortedMods = [...rawMods].sort((a, b) => {
      const secA = a.section === 'reading-writing' ? 0 : 1;
      const secB = b.section === 'reading-writing' ? 0 : 1;
      if (secA !== secB) return secA - secB;
      if (a.moduleNumber !== b.moduleNumber) return a.moduleNumber - b.moduleNumber;
      return a.id - b.id;
    });

    const modIds = sortedMods.map((m) => m.id);
    const rows =
      modIds.length > 0
        ? await db
            .select({
              moduleId: examQuestions.moduleId,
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
            .where(inArray(examQuestions.moduleId, modIds))
            .orderBy(asc(examQuestions.questionOrder))
        : [];

    res.json({
      exam: { id: exam.id, title: exam.title },
      modules: sortedMods.map((m) => ({
        id: m.id,
        section: m.section,
        moduleNumber: m.moduleNumber,
        variant: m.variant,
        title: m.title,
        questions: rows
          .filter((r) => r.moduleId === m.id)
          .map((r) => ({
            order: r.questionOrder,
            id: r.question.id,
            code: r.question.code,
            subjectName: r.subjectName,
            domainName: r.domainName,
            topicName: r.topicName,
            difficulty: r.question.difficulty,
            promptText: r.question.promptText,
            isPublished: r.question.isPublished,
            isPremium: r.question.isPremium,
          })),
      })),
    });
  } catch (error) {
    console.error('Error loading exam questions:', error);
    res.status(500).json({ error: 'Failed to load exam questions.' });
  }
});

router.patch('/exams/reorder', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const parsed = z
      .object({
        examIds: z.array(z.number().int().positive()).min(1).max(500),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid exam order payload.' });
    }

    const existingRows = await db
      .select({ id: exams.id })
      .from(exams)
      .orderBy(asc(exams.sortOrder), asc(exams.id));
    const existingSet = new Set(existingRows.map((r) => r.id));

    const seen = new Set<number>();
    const finalOrder: number[] = [];
    for (const id of parsed.data.examIds) {
      if (existingSet.has(id) && !seen.has(id)) {
        seen.add(id);
        finalOrder.push(id);
      }
    }
    for (const row of existingRows) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        finalOrder.push(row.id);
      }
    }

    await db.transaction(async (tx) => {
      for (let i = 0; i < finalOrder.length; i += 1) {
        await tx
          .update(exams)
          .set({ sortOrder: i + 1 })
          .where(eq(exams.id, finalOrder[i]));
      }
    });

    await logSecurityEvent({
      req,
      eventType: 'ADMIN_EXAMS_REORDERED',
      severity: 'info',
      endpoint: req.originalUrl,
      details: { examIds: finalOrder },
    });

    res.json({ examIds: finalOrder });
  } catch (error) {
    console.error('Error reordering exams:', error);
    res.status(500).json({ error: 'Failed to update exam order.' });
  }
});

router.patch('/exams/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid exam ID.' });

    const schema = z.object({
      title: z.string().min(3).optional(),
      description: z.string().optional(),
      category: z.string().trim().min(1).max(40).optional(),
      tags: z.array(z.string().trim().min(1).max(MAX_EXAM_TAG_LENGTH)).max(MAX_EXAM_TAGS).optional(),
      estimatedDifficulty: z.string().optional(),
      isPublished: z.boolean().optional(),
      isPremium: z.boolean().optional(),
      routingThresholdPct: z.number().int().min(30).max(95).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid exam update.' });

    const { routingThresholdPct, category: rawCategory, tags: rawTags, ...restExamFields } = parsed.data;
    const examFields: typeof restExamFields & { category?: string; tagsJson?: string[] } = {
      ...restExamFields,
    };
    if (rawCategory !== undefined) {
      const normalizedCat = normalizeExamCategoryName(rawCategory);
      if (!normalizedCat) {
        return res.status(400).json({ error: 'Invalid category name.' });
      }
      const existingCats = await getExamCategories();
      const matched = existingCats.find((c) => c.toLowerCase() === normalizedCat.toLowerCase());
      if (!matched) {
        return res.status(400).json({ error: `Category "${normalizedCat}" does not exist.` });
      }
      examFields.category = matched;
    }
    if (rawTags !== undefined) {
      const existingTags = await getExamTags();
      examFields.tagsJson = sanitizeExamTags(rawTags, existingTags);
    }
    if (examFields.isPublished === true) {
      const short = await getShortExamModules(id);
      if (short.length > 0) {
        return res.status(400).json({
          error: `Cannot publish: ${short
            .map((m) => `${m.title} has ${m.actual}/${m.required} questions`)
            .join('; ')}. Use "Auto-Fill Questions" first.`,
          code: 'EXAM_MODULES_SHORT',
          shortModules: short,
        });
      }
    }
    const [updated] = await db
      .update(exams)
      .set(examFields)
      .where(eq(exams.id, id))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Exam not found.' });
    }

    if (routingThresholdPct !== undefined) {
      await db
        .update(examModules)
        .set({ routingThresholdPct })
        .where(eq(examModules.examId, id));
    }

    res.json({ exam: { ...updated, tags: sanitizeExamTags(updated.tagsJson) } });
  } catch (error) {
    console.error('Error updating exam:', error);
    res.status(500).json({ error: 'Failed to update exam.' });
  }
});

router.post('/exams', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().min(3),
      description: z.string().min(5),
      category: z.string().trim().min(1).max(40).optional(),
      tags: z.array(z.string().trim().min(1).max(MAX_EXAM_TAG_LENGTH)).max(MAX_EXAM_TAGS).optional(),
      estimatedDifficulty: z.string().default('Standard Adaptive'),
      isPremium: z.boolean().default(false),
      isPublished: z.boolean().default(false),
      routingThresholdPct: z.number().int().min(30).max(95).default(65),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid exam payload.' });

    const allSubj = await db.select().from(subjects);
    const rwSubj = allSubj.find((s) => s.slug === 'reading-writing');
    const mathSubj = allSubj.find((s) => s.slug === 'math');
    if (!rwSubj || !mathSubj) {
      return res.status(400).json({ error: 'Core subjects have not been initialized yet.' });
    }

    const rwQs = await db
      .select()
      .from(questions)
      .where(
        and(
          eq(questions.subjectId, rwSubj.id),
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, QUESTION_APPROVAL_APPROVED)
        )
      );
    const mathQs = await db
      .select()
      .from(questions)
      .where(
        and(
          eq(questions.subjectId, mathSubj.id),
          eq(questions.isPublished, true),
          eq(questions.approvalStatus, QUESTION_APPROVAL_APPROVED)
        )
      );

    if (rwQs.length === 0 && mathQs.length === 0) {
      return res.status(400).json({
        error:
          'No published questions found in Question Bank. Add or import published questions before building a practice test.',
      });
    }

    const [existingCats, existingTags, maxSortRows] = await Promise.all([
      getExamCategories(),
      getExamTags(),
      db.select({ max: sql<number>`coalesce(max(${exams.sortOrder}), 0)::int` }).from(exams),
    ]);
    const inferredCat =
      parsed.data.category ??
      inferExamCategoryFromTitle(parsed.data.title, existingCats) ??
      undefined;
    const category = resolveExamCategory(inferredCat, existingCats);
    const tagsJson = sanitizeExamTags(parsed.data.tags, existingTags);
    const nextSortOrder = Number(maxSortRows[0]?.max ?? 0) + 1;
    const slug = `satly-exam-${Date.now()}`;
    const [created] = await db
      .insert(exams)
      .values({
        slug,
        title: parsed.data.title,
        description: parsed.data.description,
        category,
        tagsJson,
        sortOrder: nextSortOrder,
        estimatedDifficulty: parsed.data.estimatedDifficulty,
        totalQuestions: Math.min(98, rwQs.length + mathQs.length),
        totalDurationMinutes: 134,
        isPremium: parsed.data.isPremium,
        isPublished: parsed.data.isPublished,
      })
      .returning();

    const defs = [
      { section: 'reading-writing', moduleNumber: 1, variant: 'base', title: 'Reading & Writing — Module 1', durationMinutes: 32 },
      { section: 'reading-writing', moduleNumber: 2, variant: 'easier', title: 'Reading & Writing — Module 2 (Standard)', durationMinutes: 32 },
      { section: 'reading-writing', moduleNumber: 2, variant: 'harder', title: 'Reading & Writing — Module 2 (Upper Adaptive)', durationMinutes: 32 },
      { section: 'math', moduleNumber: 1, variant: 'base', title: 'Math — Module 1', durationMinutes: 35 },
      { section: 'math', moduleNumber: 2, variant: 'easier', title: 'Math — Module 2 (Standard)', durationMinutes: 35 },
      { section: 'math', moduleNumber: 2, variant: 'harder', title: 'Math — Module 2 (Upper Adaptive)', durationMinutes: 35 },
    ];

    await db.insert(examModules).values(
      defs.map((d) => ({
        examId: created.id,
        ...d,
        questionCount: REQUIRED_MODULE_QUESTION_COUNT[d.section],
        routingThresholdPct: parsed.data.routingThresholdPct,
      }))
    );

    const fillReport = await autoFillExamModules(created.id);
    const shortModules = fillReport.filter((r) => r.short > 0);
    let finalExam = created;
    if (shortModules.length > 0 && created.isPublished) {
      // Never leave an incomplete exam published.
      [finalExam] = await db
        .update(exams)
        .set({ isPublished: false })
        .where(eq(exams.id, created.id))
        .returning();
    }

    return res.json({ exam: finalExam, fillReport, shortModules });

  } catch (error) {
    console.error('Error creating exam:', error);
    res.status(500).json({ error: 'Failed to create practice test.' });
  }
});

router.post('/exams/:id/auto-build', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid exam ID.' });
    const [exam] = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
    if (!exam) return res.status(404).json({ error: 'Exam not found.' });

    const fillReport = await autoFillExamModules(id);
    const shortModules = fillReport.filter((r) => r.short > 0);
    await logSecurityEvent({
      req,
      eventType: 'admin_exam_auto_build',
      severity: 'info',
      endpoint: req.originalUrl,
      details: {
        examId: id,
        added: fillReport.reduce((sum, r) => sum + r.added, 0),
        shortModules: shortModules.map((m) => m.title),
      },
    });
    res.json({ fillReport, shortModules });
  } catch (error) {
    console.error('Error auto-building exam:', error);
    res.status(500).json({ error: 'Failed to auto-build exam questions.' });
  }
});

const examImportSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(2000),
  category: z.string().trim().min(1).max(40).optional(),
  tags: z.array(z.string().trim().min(1).max(MAX_EXAM_TAG_LENGTH)).max(MAX_EXAM_TAGS).optional(),
  estimatedDifficulty: z.string().trim().max(60).optional(),
  isPremium: z.boolean().default(false),
  isPublished: z.boolean().default(false),
  routingThresholdPct: z.number().int().min(30).max(95).default(65),
  codePrefix: z
    .string()
    .trim()
    .max(24)
    .regex(/^[A-Za-z0-9_-]*$/, 'Code prefix can only use letters, numbers, "-" and "_".')
    .optional(),
  questions: z.array(z.record(z.string(), z.unknown())).min(1).max(400),
});

/** Validates a full-test import; shared by the preview (dry run) and the real import. */
async function prepareExamImport(body: unknown) {
  const parsed = examImportSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]
        ? `${String(parsed.error.issues[0].path.join('.') || 'request')}: ${parsed.error.issues[0].message}`
        : 'Invalid import payload.',
    };
  }
  const input = parsed.data;
  const codePrefix =
    input.codePrefix !== undefined ? input.codePrefix : defaultCodePrefixFromTitle(input.title);

  const errors: Array<{ row: number; code?: string; message: string }> = [];
  const moduleByRow: Array<ExamModuleKey | null> = [];
  const orderByRow: number[] = [];
  const normalized = input.questions.map((raw, i) => {
    const key = resolveExamModuleKey(raw);
    moduleByRow.push(key);
    const idx = Number(raw.index);
    orderByRow.push(Number.isFinite(idx) ? idx : i);
    if (!key) {
      errors.push({
        row: i + 1,
        code: String(raw.code ?? ''),
        message:
          'Can’t tell which module this question belongs to. Add a "module" column (e.g. "1", "2-easier", "2-harder") or use a subtopic like "RW Module 2 (Harder)".',
      });
    }
    return normalizeExamImportRow(raw, codePrefix);
  });

  const { preparedRows, existingByCode, errors: rowErrors } = await analyzeBulkImportRows(normalized);
  errors.push(...rowErrors);

  for (const item of preparedRows) {
    if (existingByCode.has(item.data.code)) {
      errors.push({
        row: item.rowNumber,
        code: item.data.code,
        message: `Question code "${item.data.code}" already exists. Use a different code prefix.`,
      });
    }
  }

  const modules = EXAM_MODULE_DEFS.map((def) => {
    const rows = preparedRows
      .filter((p) => moduleByRow[p.rowNumber - 1] === def.key)
      .sort((a, b) => orderByRow[a.rowNumber - 1] - orderByRow[b.rowNumber - 1]);
    return {
      ...def,
      rows,
      count: rows.length,
      gridInCount: rows.filter((r) => isSprQuestionType(r.data.questionType)).length,
    };
  });
  for (const m of modules) {
    if (m.count === 0) {
      errors.push({ row: 0, message: `${m.title} has no questions. A full test needs all 6 modules.` });
    }
  }

  return { ok: true as const, input, codePrefix, errors, modules, totalRows: input.questions.length };
}

function summarizeExamImport(prep: Extract<Awaited<ReturnType<typeof prepareExamImport>>, { ok: true }>) {
  return {
    codePrefix: prep.codePrefix,
    totalRows: prep.totalRows,
    modules: prep.modules.map((m) => ({
      key: m.key,
      title: m.title,
      count: m.count,
      required: m.required,
      gridInCount: m.gridInCount,
      short: Math.max(0, m.required - m.count),
    })),
    errors: prep.errors.slice(0, 200),
    errorCount: prep.errors.length,
  };
}

router.post('/exams/import-preview', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const prep = await prepareExamImport(req.body);
    if (!prep.ok) return res.status(400).json({ error: prep.error });
    res.json(summarizeExamImport(prep));
  } catch (error) {
    console.error('Error previewing full-test import:', error);
    res.status(500).json({ error: 'Failed to check the full-test file.' });
  }
});

router.post('/exams/import', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const prep = await prepareExamImport(req.body);
    if (!prep.ok) return res.status(400).json({ error: prep.error });
    const summary = summarizeExamImport(prep);
    if (prep.errors.length > 0) {
      return res.status(400).json({
        error: `Nothing was imported: ${prep.errors.length} problem(s) found. Fix them and try again.`,
        ...summary,
      });
    }

    const { input } = prep;
    const anyShort = prep.modules.some((m) => m.count < m.required);
    const publish = input.isPublished && !anyShort;
    const maxOf = (a: string, b: string) =>
      Math.max(prep.modules.find((m) => m.key === a)!.count, prep.modules.find((m) => m.key === b)!.count);
    const totalQuestions =
      prep.modules.find((m) => m.key === 'reading-writing-1')!.count +
      maxOf('reading-writing-2-easier', 'reading-writing-2-harder') +
      prep.modules.find((m) => m.key === 'math-1')!.count +
      maxOf('math-2-easier', 'math-2-harder');

    const [existingCats, existingTags] = await Promise.all([getExamCategories(), getExamTags()]);
    const inferredImportCat =
      input.category ?? inferExamCategoryFromTitle(input.title, existingCats) ?? undefined;
    const importCategory = resolveExamCategory(inferredImportCat, existingCats);
    const importTags = sanitizeExamTags(input.tags, existingTags);

    // All-or-nothing: questions, exam, modules and assignments are created in one transaction.
    const created = await db.transaction(async (tx) => {
      const [maxSortRow] = await tx
        .select({ max: sql<number>`coalesce(max(${exams.sortOrder}), 0)::int` })
        .from(exams);
      const nextSortOrder = Number(maxSortRow?.max ?? 0) + 1;
      const [exam] = await tx
        .insert(exams)
        .values({
          slug: `satly-exam-import-${Date.now()}`,
          title: input.title,
          description: input.description,
          category: importCategory,
          tagsJson: importTags,
          sortOrder: nextSortOrder,
          estimatedDifficulty: input.estimatedDifficulty || 'Standard Adaptive',
          totalQuestions,
          totalDurationMinutes: 134,
          isPremium: input.isPremium,
          isPublished: publish,
        })
        .returning();

      for (const m of prep.modules) {
        const [mod] = await tx
          .insert(examModules)
          .values({
            examId: exam.id,
            section: m.section,
            moduleNumber: m.moduleNumber,
            variant: m.variant,
            title: m.title,
            durationMinutes: m.durationMinutes,
            questionCount: Math.max(m.count, m.required),
            routingThresholdPct: input.routingThresholdPct,
          })
          .returning();

        let order = 0;
        for (const item of m.rows) {
          const r = item.data;
          const raw = input.questions[item.rowNumber - 1];
          const [q] = await tx
            .insert(questions)
            .values({
              code: r.code,
              subjectId: item.subjectId,
              domainId: item.domainId,
              topicId: item.topicId,
              subtopic: r.subtopic?.trim() || null,
              difficulty: r.difficulty,
              questionType: r.questionType ?? 'multiple_choice',
              passageText: r.passageText?.trim() || null,
              promptText: r.promptText,
              diagramUrl: r.diagramUrl?.trim() || null,
              correctChoice: r.correctChoice!,
              explanation: r.explanation,
              hint: r.hint?.trim() || null,
              desmosGuideText: r.desmosGuideText?.trim() || null,
              desmosImageUrl:
                (r.desmosImageUrl ?? r.desmosGuideMediaUrl)?.trim() || null,
              desmosGuideMediaUrl:
                (r.desmosImageUrl ?? r.desmosGuideMediaUrl)?.trim() || null,
              desmosGuideMediaType: (r.desmosImageUrl ?? r.desmosGuideMediaUrl)?.trim()
                ? r.desmosGuideMediaType ??
                  resolveDesmosMediaKind(r.desmosImageUrl ?? r.desmosGuideMediaUrl)
                : null,
              sourceInfo:
                typeof raw?.sourceInfo === 'string' && raw.sourceInfo.trim()
                  ? raw.sourceInfo.trim().slice(0, 200)
                  : `Imported with full test: ${input.title}`.slice(0, 200),
              isPublished: r.approvalStatus === QUESTION_APPROVAL_WAITING ? false : r.isPublished,
              approvalStatus: r.approvalStatus ?? QUESTION_APPROVAL_APPROVED,
              isPremium: r.isPremium ?? false,
            })
            .returning({ id: questions.id });
          if (item.choiceMap.length > 0) {
            await tx.insert(answerChoices).values(
              item.choiceMap.map((c) => ({
                questionId: q.id,
                label: c.label,
                choiceText: c.text,
                wrongExplanation: c.hint,
              }))
            );
          }
          order += 1;
          await tx.insert(examQuestions).values({ moduleId: mod.id, questionId: q.id, questionOrder: order });
        }
      }
      return exam;
    });

    await logSecurityEvent({
      req,
      eventType: 'ADMIN_EXAM_IMPORTED',
      severity: 'info',
      endpoint: req.originalUrl,
      questionCount: prep.modules.reduce((sum, m) => sum + m.count, 0),
      details: { examId: created.id, title: created.title, published: publish },
    });

    res.status(201).json({
      exam: created,
      published: publish,
      ...summary,
    });
  } catch (error) {
    console.error('Error importing full test:', error);
    res.status(500).json({ error: 'Full-test import failed. Nothing was saved.' });
  }
});

router.delete(
  '/exams/:id',
  requireAdmin2faForSensitive('delete full-length tests'),
  async (req: AuthRequest, res) => {
    try {
      const id = parsePositiveIntId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid exam ID.' });
      const [exam] = await db.select().from(exams).where(eq(exams.id, id)).limit(1);
      if (!exam) return res.status(404).json({ error: 'Exam not found.' });

      const [{ value: attemptCount }] = await db
        .select({ value: count() })
        .from(examAttempts)
        .where(eq(examAttempts.examId, id));
      const confirmTitle = typeof req.body?.confirmTitle === 'string' ? req.body.confirmTitle.trim() : '';
      // Deleting a test also deletes students' attempts and scores for it (database cascade),
      // so that case needs the admin to type the test title.
      if (Number(attemptCount) > 0 && confirmTitle !== exam.title.trim()) {
        return res.status(409).json({
          error: `${attemptCount} student attempt(s) exist for this test and would be deleted too. Type the test title to confirm.`,
          code: 'EXAM_HAS_ATTEMPTS',
          attemptCount: Number(attemptCount),
        });
      }

      // Removes the exam, its modules and question assignments (and attempts, via cascade).
      // The questions themselves stay in the Question Bank.
      await db.delete(exams).where(eq(exams.id, id));

      await logSecurityEvent({
        req,
        eventType: 'ADMIN_EXAM_DELETED',
        severity: 'warning',
        endpoint: req.originalUrl,
        details: { examId: id, title: exam.title, attemptsDeleted: Number(attemptCount) },
      });
      res.json({ deleted: true, attemptsDeleted: Number(attemptCount) });
    } catch (error) {
      console.error('Error deleting exam:', error);
      res.status(500).json({ error: 'Failed to delete the test.' });
    }
  }
);

// Rush & Global Free Quota Settings
router.get('/rush-settings', async (_req: AuthRequest, res) => {
  try {
    let [settings] = await db.select().from(rushSettings).limit(1);
    if (!settings) {
      [settings] = await db.insert(rushSettings).values({}).returning();
    }
    res.json({ settings });
  } catch (error) {
    console.error('Error loading rush settings:', error);
    res.status(500).json({ error: 'Failed to load FLASH settings.' });
  }
});

router.patch('/rush-settings', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      enabled: z.boolean().optional(),
      allowedTimePresetsJson: z.array(z.number().int().min(5).max(300)).optional(),
      defaultQuestions: z.number().int().min(5).max(30).optional(),
      freeDailyLimit: z.number().int().min(0).max(500).optional(),
      freeDailyQuestionLimit: z.number().int().min(0).max(5000).optional(),
      freeBookmarkLimit: z.number().int().min(0).max(5000).optional(),
      monthlyPriceEgp: z.number().int().min(1).max(100000).optional(),
      studentIdleTimeoutMinutes: z.number().int().min(2).max(240).optional(),
      adminIdleTimeoutMinutes: z.number().int().min(2).max(240).optional(),
      idleWarningSeconds: z.number().int().min(15).max(180).optional(),
      referralRewardDays: z.number().int().min(1).max(90).optional(),
      referralRequiredQuestions: z.number().int().min(0).max(500).optional(),
      clearUserOverrides: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid quota or FLASH settings.' });

    const { clearUserOverrides, ...settingsUpdates } = parsed.data;
    const [existing] = await db.select().from(rushSettings).limit(1);
    let savedSettings;
    if (!existing) {
      const [created] = await db.insert(rushSettings).values(settingsUpdates).returning();
      savedSettings = created;
    } else {
      const [updated] = await db
        .update(rushSettings)
        .set({ ...settingsUpdates, updatedAt: new Date() })
        .where(eq(rushSettings.id, existing.id))
        .returning();
      savedSettings = updated;
    }

    if (clearUserOverrides) {
      await db.update(users).set({
        customDailyQuestionLimit: null,
        customDailyRushLimit: null,
        customBookmarkLimit: null,
        updatedAt: new Date(),
      });
    }

    if (settingsUpdates.referralRequiredQuestions !== undefined) {
      await evaluateAllPendingReferralsGlobal().catch((err) => {
        console.error('Failed to re-evaluate pending referrals after admin threshold update:', err);
      });
    }

    res.json({ settings: savedSettings, clearedUserOverrides: Boolean(clearUserOverrides) });
  } catch (error) {
    console.error('Error updating rush settings:', error);
    res.status(500).json({ error: 'Failed to update quota settings.' });
  }
});

router.get('/referrals', async (_req: AuthRequest, res) => {
  try {
    const [policy, rows] = await Promise.all([
      getReferralPolicy(),
      db
        .select()
        .from(referrals)
        .orderBy(desc(referrals.createdAt), desc(referrals.id))
        .limit(50),
    ]);

    const referredUserIds = rows
      .map((r) => r.referredUserId)
      .filter((id): id is number => typeof id === 'number' && id > 0);
    const solvedMap = await getSolvedQuestionCountMapForUsers(referredUserIds);

    const creditedCount = rows.filter((r) => r.status === 'credited').length;
    const pendingCount = rows.filter((r) => r.status === 'pending').length;
    const totalDaysGranted = rows.reduce((sum, r) => sum + (Number(r.rewardDaysGranted) || 0), 0);

    res.json({
      policy,
      stats: {
        total: rows.length,
        credited: creditedCount,
        pending: pendingCount,
        totalDaysGranted,
      },
      recent: rows.slice(0, 15).map((r) => ({
        id: r.id,
        referredDisplayName: r.referredDisplayName,
        referredEmail: r.referredEmail,
        codeUsed: r.referralCodeUsed,
        status: r.status,
        rewardDaysGranted: r.rewardDaysGranted,
        questionsSolved: r.referredUserId ? solvedMap.get(r.referredUserId) ?? 0 : 0,
        requiredQuestions:
          r.status === 'credited' ? r.requiredQuestionsSnapshot : policy.requiredQuestions,
        createdAt: r.createdAt.toISOString(),
        creditedAt: r.creditedAt ? r.creditedAt.toISOString() : null,
      })),
    });
  } catch (error) {
    console.error('Error loading admin referral overview:', error);
    res.status(500).json({ error: 'Failed to load referral stats.' });
  }
});

// User & Subscription Management
router.get('/users/picker', async (_req: AuthRequest, res) => {
  try {
    await backfillMemberNumbers();
    const allUsers = await db
      .select({
        id: users.id,
        memberNumber: users.memberNumber,
        displayName: users.displayName,
        email: users.email,
        role: users.role,
        isBanned: users.isBanned,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.isBanned, false))
      .orderBy(asc(users.memberNumber), asc(users.createdAt), asc(users.id));

    const allSubs = await db
      .select({
        userId: subscriptions.userId,
        plan: subscriptions.plan,
        status: subscriptions.status,
      })
      .from(subscriptions);
    const subMap = new Map(allSubs.map((s) => [s.userId, s]));

    res.json({
      users: allUsers.map((u, idx) => {
        const sub = subMap.get(u.id);
        const isPremiumPlan =
          u.role === 'admin' ||
          (sub?.plan === 'premium' && ['active', 'trialing', 'past_due'].includes(sub.status));
        return {
          id: u.id,
          memberNumber: u.memberNumber ?? idx + 1,
          displayName: u.displayName,
          email: u.email,
          role: u.role === 'admin' ? 'admin' : 'student',
          plan: isPremiumPlan ? 'premium' : 'free',
        };
      }),
    });
  } catch (error) {
    console.error('Error loading user picker list:', error);
    res.status(500).json({ error: 'Failed to load users list.' });
  }
});

router.get('/users', async (_req: AuthRequest, res) => {
  try {
    await backfillMemberNumbers();
    await expireStaleSubscriptions();

    const allUsers = await db
      .select()
      .from(users)
      .orderBy(asc(users.memberNumber), asc(users.createdAt), asc(users.id));
    const allSubs = await db.select().from(subscriptions);
    const subMap = new Map(allSubs.map((s) => [s.userId, s]));
    const bannedList = await db
      .select()
      .from(bannedAccounts)
      .orderBy(desc(bannedAccounts.createdAt));

    res.json({
      users: allUsers.map((u, idx) => ({
        ...sanitizeAccountUser(u),
        memberNumber: u.memberNumber ?? idx + 1,
        subscription: subMap.get(u.id) || {
          plan: 'free',
          status: 'active',
          provider: 'free',
          currentPeriodStart: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        },
      })),
      bannedAccounts: bannedList,
    });
  } catch (error) {
    console.error('Error loading admin users:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

router.patch('/users/:id/role', requireAdmin2faForSensitive('change user roles'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });

    const schema = z.object({ role: z.enum(['student', 'admin']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid role.' });

    const [targetUser] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    if (isPermanentAdminEmail(targetUser.email) && parsed.data.role !== 'admin') {
      return res.status(400).json({ error: 'Permanent admin accounts cannot be demoted.' });
    }

    const [updated] = await db
      .update(users)
      .set({ role: parsed.data.role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    // The role change is committed. Now mirror it into the Firebase admin claim (used only by
    // Storage rules). A failure never rolls the role back: it is retried in the background.
    const claimSync = await syncAdminClaim(updated.id, 'admin_role_change');
    if (!claimSync.consistent) scheduleAdminClaimSync(updated.id, 'admin_role_change_retry');
    res.json({ user: sanitizeAccountUser(updated), adminClaimSync: claimSync.status });
  } catch (error) {
    console.error('Error updating user role:', error);
    res.status(500).json({ error: 'Failed to update user role.' });
  }
});

router.patch('/users/:id/subscription', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });

    const schema = z.object({
      mode: z
        .enum([
          'free',
          'canceled',
          'refunded',
          'expired',
          'premium_lifetime',
          'premium_timed',
          'trial_3d',
        ])
        .optional(),
      plan: z.enum(['free', 'premium']).optional(),
      status: z.enum(['active', 'trialing', 'canceled', 'refunded', 'expired']).optional(),
      durationDays: z.number().positive().max(3650).optional(),
      expiresAt: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid subscription update.' });

    const [targetUser] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const { mode, plan, status: requestedStatus, durationDays, expiresAt } = parsed.data;
    const now = new Date();
    const resolvedMode =
      mode ??
      (requestedStatus === 'refunded' || requestedStatus === 'canceled' || requestedStatus === 'expired'
        ? requestedStatus
        : plan === 'free'
        ? 'free'
        : durationDays || expiresAt
        ? 'premium_timed'
        : 'premium_lifetime');

    let nextPlan: 'free' | 'premium' = 'free';
    let nextStatus = 'active';
    let nextProvider = 'admin';
    let nextPeriodStart: Date | null = now;
    let nextPeriodEnd: Date | null = null;

    if (
      resolvedMode === 'free' ||
      resolvedMode === 'canceled' ||
      resolvedMode === 'refunded' ||
      resolvedMode === 'expired'
    ) {
      nextPlan = 'free';
      nextStatus = resolvedMode === 'free' ? 'active' : resolvedMode;
      nextProvider = 'admin';
      nextPeriodEnd = resolvedMode === 'free' ? null : now;
    } else if (resolvedMode === 'trial_3d') {
      nextPlan = 'premium';
      nextStatus = 'trialing';
      nextProvider = 'admin_trial';
      nextPeriodEnd = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    } else if (resolvedMode === 'premium_timed') {
      let computedEnd: Date;
      if (expiresAt) {
        computedEnd = new Date(expiresAt);
        if (Number.isNaN(computedEnd.getTime()) || computedEnd.getTime() <= now.getTime()) {
          return res.status(400).json({ error: 'Expiration date must be in the future.' });
        }
      } else {
        const days = durationDays ?? 7;
        computedEnd = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      }
      nextPlan = 'premium';
      nextStatus = 'active';
      nextProvider = 'admin_timed';
      nextPeriodEnd = computedEnd;
    } else {
      // premium_lifetime
      nextPlan = 'premium';
      nextStatus = 'active';
      nextProvider = 'admin';
      nextPeriodEnd = null;
    }

    const [existingSub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);

    const nextPlanId =
      resolvedMode === 'free'
        ? 'free'
        : resolvedMode === 'trial_3d'
        ? 'trial'
        : resolvedMode === 'premium_timed'
        ? 'admin_timed'
        : resolvedMode === 'premium_lifetime'
        ? 'admin_lifetime'
        : existingSub?.planId || 'free';

    const [updated] = await db
      .insert(subscriptions)
      .values({
        userId: id,
        plan: nextPlan,
        planId: nextPlanId,
        billingType: 'one_time',
        status: nextStatus,
        provider: nextProvider,
        autoRenew: false,
        currentPeriodStart: nextPeriodStart,
        currentPeriodEnd: nextPeriodEnd,
        cancelAtPeriodEnd: false,
        cancelledAt:
          resolvedMode === 'canceled' || resolvedMode === 'refunded' ? now : null,
        gracePeriodEndsAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: subscriptions.userId,
        set: {
          plan: nextPlan,
          planId: nextPlanId,
          billingType: 'one_time',
          status: nextStatus,
          provider: nextProvider,
          autoRenew: false,
          currentPeriodStart: nextPeriodStart,
          currentPeriodEnd: nextPeriodEnd,
          cancelAtPeriodEnd: false,
          cancelledAt:
            resolvedMode === 'canceled' || resolvedMode === 'refunded' ? now : null,
          gracePeriodEndsAt: null,
          updatedAt: now,
        },
      })
      .returning();

    if (updated) {
      await recordSubscriptionHistoryEntry(db, {
        userId: id,
        subscriptionId: updated.id,
        planId: nextPlanId,
        billingType: 'one_time',
        status: nextStatus,
        eventType: 'admin_updated',
        startsAt: nextPeriodStart,
        expiresAt: nextPeriodEnd,
        details: { mode: resolvedMode, actorAdminId: req.dbUser?.id },
      });
    }

    if (resolvedMode === 'refunded') {
      const [latestSucceeded] = await db
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.userId, id), eq(payments.status, 'succeeded')))
        .orderBy(desc(payments.createdAt), desc(payments.id))
        .limit(1);
      if (latestSucceeded) {
        await db
          .update(payments)
          .set({ status: 'refunded', updatedAt: now })
          .where(eq(payments.id, latestSucceeded.id));
      }
    }

    void logSecurityEvent({
      eventType: 'ADMIN_SUBSCRIPTION_UPDATED',
      severity: resolvedMode === 'refunded' || resolvedMode === 'canceled' ? 'warning' : 'info',
      req,
      userId: id,
      userEmail: targetUser.email,
      endpoint: 'PATCH /api/admin/users/:id/subscription',
      details: {
        mode: resolvedMode,
        nextPlan,
        nextStatus,
        actorAdminId: req.dbUser?.id,
      },
    });

    res.json({ subscription: updated });
  } catch (error) {
    console.error('Error updating subscription:', error);
    res.status(500).json({ error: 'Failed to update subscription.' });
  }
});

router.patch('/users/:id/profile', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });

    const schema = z.object({
      displayName: z.string().trim().min(1).max(80).optional(),
      resetTrial: z.boolean().optional(),
      resetUsernameCooldown: z.boolean().optional(),
      resetOnboarding: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user profile command.' });
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.displayName !== undefined) {
      const check = validateDisplayName(parsed.data.displayName, {
        isAdmin: targetUser.role === 'admin',
      });
      if (!check.valid) {
        return res.status(400).json({ error: check.error || 'Invalid username.' });
      }
      updates.displayName = check.normalized;
    }
    if (parsed.data.resetTrial) {
      updates.trialUsed = false;
      updates.trialStartedAt = null;
      updates.trialExpiresAt = null;
    }
    if (parsed.data.resetUsernameCooldown) {
      updates.usernameUpdatedAt = null;
    }
    if (parsed.data.resetOnboarding) {
      updates.onboardingCompleted = false;
      updates.onboardingCompletedAt = null;
    }

    const [updated] = await db.transaction(async (tx) => {
      if (parsed.data.resetTrial) {
        // Trial claims are keyed by canonical email, not by user id: a claim left by an earlier
        // (deleted) account, an alias of the same inbox, or an erased-email hash still blocks the
        // trial and is synced back onto the user at the next sign-in. Remove all of them.
        const canonical = targetUser.canonicalEmail || canonicalizeEmail(targetUser.email);
        const emailKeys = emailLookupKeys(canonical, targetUser.email);
        await tx
          .delete(trialClaims)
          .where(
            emailKeys.length
              ? or(eq(trialClaims.userId, id), inArray(trialClaims.canonicalEmail, emailKeys))
              : eq(trialClaims.userId, id)
          );
        await tx.delete(trialPhoneClaims).where(eq(trialPhoneClaims.userId, id));
        // End a self-serve trial that is still running, otherwise the user reads as Pro and the
        // reset trial cannot be activated again.
        await tx
          .update(subscriptions)
          .set({
            plan: 'free',
            status: 'expired',
            currentPeriodEnd: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(subscriptions.userId, id),
              eq(subscriptions.provider, 'trial'),
              eq(subscriptions.status, 'trialing')
            )
          );
      }
      return tx
        .update(users)
        .set(updates)
        .where(eq(users.id, id))
        .returning();
    });

    res.json({ user: sanitizeAccountUser(updated) });
  } catch (error) {
    console.error('Error updating user profile:', error);
    res.status(500).json({ error: 'Failed to update user profile.' });
  }
});

router.post('/users/require-onboarding', async (req: AuthRequest, res) => {
  try {
    const includeAdmins = Boolean(req.body?.includeAdmins);
    const updatedRows = includeAdmins
      ? await db
          .update(users)
          .set({
            onboardingCompleted: false,
            onboardingCompletedAt: null,
            updatedAt: new Date(),
          })
          .returning({ id: users.id })
      : await db
          .update(users)
          .set({
            onboardingCompleted: false,
            onboardingCompletedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(users.role, 'student'))
          .returning({ id: users.id });

    res.json({ updatedCount: updatedRows.length });
  } catch (error) {
    console.error('Error prompting onboarding survey for users:', error);
    res.status(500).json({ error: 'Failed to require onboarding survey.' });
  }
});

router.patch('/users/:id/quota', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });

    const schema = z.object({
      customDailyQuestionLimit: z.number().int().min(0).max(5000).nullable().optional(),
      customDailyRushLimit: z.number().int().min(0).max(500).nullable().optional(),
      customBookmarkLimit: z.number().int().min(0).max(5000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user quota values.' });
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.customDailyQuestionLimit !== undefined) {
      updates.customDailyQuestionLimit = parsed.data.customDailyQuestionLimit;
    }
    if (parsed.data.customDailyRushLimit !== undefined) {
      updates.customDailyRushLimit = parsed.data.customDailyRushLimit;
    }
    if (parsed.data.customBookmarkLimit !== undefined) {
      updates.customBookmarkLimit = parsed.data.customBookmarkLimit;
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning();

    res.json({ user: sanitizeAccountUser(updated) });
  } catch (error) {
    console.error('Error updating user quota:', error);
    res.status(500).json({ error: 'Failed to update user quota.' });
  }
});

router.patch('/users/:id/ban', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });

    const schema = z.object({
      banned: z.boolean(),
      reason: z.string().trim().max(300).optional(),
      deleteUserData: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid ban request.' });
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    if (targetUser.id === req.dbUser!.id) {
      return res.status(400).json({ error: 'You cannot ban your own admin account.' });
    }
    if (isPermanentAdminEmail(targetUser.email)) {
      return res.status(400).json({ error: 'Permanent admin accounts cannot be banned.' });
    }

    const normalizedEmail = targetUser.email.trim().toLowerCase();
    const cleanReason = parsed.data.reason?.trim() || 'Banned by administrator';

    if (parsed.data.banned) {
      await db
        .insert(bannedAccounts)
        .values({
          email: normalizedEmail,
          uid: targetUser.uid,
          reason: cleanReason,
          bannedByEmail: req.dbUser!.email,
        })
        .onConflictDoUpdate({
          target: bannedAccounts.email,
          set: {
            uid: targetUser.uid,
            reason: cleanReason,
            bannedByEmail: req.dbUser!.email,
            createdAt: new Date(),
          },
        });

      try {
        await adminAuth.revokeRefreshTokens(targetUser.uid);
        await adminAuth.updateUser(targetUser.uid, { disabled: true });
      } catch (fbErr) {
        console.warn('Best-effort Firebase user ban disable failed:', fbErr);
      }

      if (parsed.data.deleteUserData) {
        await deleteAccountWithCleanup({
          id,
          email: targetUser.email,
          canonicalEmail: targetUser.canonicalEmail,
        });
        try {
          await adminAuth.deleteUser(targetUser.uid);
        } catch {
          // Ignore if already removed or unavailable
        }
        return res.json({ banned: true, deleted: true });
      }

      const [updated] = await db
        .update(users)
        .set({
          isBanned: true,
          banReason: cleanReason,
          bannedAt: new Date(),
          hideFromLeaderboard: true,
          forceOnLeaderboard: false,
          updatedAt: new Date(),
        })
        .where(eq(users.id, id))
        .returning();

      return res.json({ banned: true, user: sanitizeAccountUser(updated) });
    } else {
      const [updated] = await db
        .update(users)
        .set({
          isBanned: false,
          banReason: null,
          bannedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, id))
        .returning();

      await db
        .delete(bannedAccounts)
        .where(or(eq(bannedAccounts.email, normalizedEmail), eq(bannedAccounts.uid, targetUser.uid)));

      try {
        await adminAuth.updateUser(targetUser.uid, { disabled: false });
      } catch (fbErr) {
        console.warn('Best-effort Firebase user unban enable failed:', fbErr);
      }

      return res.json({ banned: false, user: sanitizeAccountUser(updated) });
    }
  } catch (error) {
    console.error('Error updating ban status:', error);
    res.status(500).json({ error: 'Failed to update ban status.' });
  }
});

router.delete('/users/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid user ID.' });
    const blockResignup =
      req.query.blockResignup === 'true' || Boolean(req.body?.blockResignup);
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : 'Account deleted and blocked by administrator';

    const [targetUser] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'User not found.' });

    if (targetUser.id === req.dbUser!.id) {
      return res.status(400).json({ error: 'You cannot delete your own admin account here.' });
    }
    if (isPermanentAdminEmail(targetUser.email)) {
      return res.status(400).json({ error: 'Permanent admin accounts cannot be deleted.' });
    }

    if (blockResignup) {
      await db
        .insert(bannedAccounts)
        .values({
          email: targetUser.email.trim().toLowerCase(),
          uid: targetUser.uid,
          reason,
          bannedByEmail: req.dbUser!.email,
        })
        .onConflictDoUpdate({
          target: bannedAccounts.email,
          set: {
            uid: targetUser.uid,
            reason,
            bannedByEmail: req.dbUser!.email,
            createdAt: new Date(),
          },
        });
    }

    await deleteAccountWithCleanup({
      id,
      email: targetUser.email,
      canonicalEmail: targetUser.canonicalEmail,
    });

    try {
      await adminAuth.deleteUser(targetUser.uid);
    } catch (fbErr) {
      console.warn('Best-effort Firebase deleteUser failed:', fbErr);
    }

    res.json({ deleted: true, blockResignup });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Failed to delete user.' });
  }
});

router.get('/banned-emails', async (_req: AuthRequest, res) => {
  try {
    const bannedList = await db
      .select()
      .from(bannedAccounts)
      .orderBy(desc(bannedAccounts.createdAt));
    res.json({ bannedAccounts: bannedList });
  } catch (error) {
    console.error('Error loading banned emails:', error);
    res.status(500).json({ error: 'Failed to load blocked emails.' });
  }
});

router.post('/banned-emails', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      reason: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    if (isPermanentAdminEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Permanent admin emails cannot be banned.' });
    }

    const cleanReason = parsed.data.reason?.trim() || 'Blocked by administrator';
    const [matchedUser] = await db
      .select()
      .from(users)
      .where(emailEquals(users.email, normalizedEmail))
      .limit(1);

    const [entry] = await db
      .insert(bannedAccounts)
      .values({
        email: normalizedEmail,
        uid: matchedUser?.uid ?? null,
        reason: cleanReason,
        bannedByEmail: req.dbUser!.email,
      })
      .onConflictDoUpdate({
        target: bannedAccounts.email,
        set: {
          uid: matchedUser?.uid ?? null,
          reason: cleanReason,
          bannedByEmail: req.dbUser!.email,
          createdAt: new Date(),
        },
      })
      .returning();

    if (matchedUser) {
      await db
        .update(users)
        .set({
          isBanned: true,
          banReason: cleanReason,
          bannedAt: new Date(),
          hideFromLeaderboard: true,
          forceOnLeaderboard: false,
          updatedAt: new Date(),
        })
        .where(eq(users.id, matchedUser.id));

      try {
        await adminAuth.revokeRefreshTokens(matchedUser.uid);
        await adminAuth.updateUser(matchedUser.uid, { disabled: true });
      } catch {
        // Best-effort
      }
    }

    await logSecurityEvent({
      req,
      eventType: 'admin_email_blocked',
      severity: 'warning',
      endpoint: req.originalUrl,
      details: { email: normalizedEmail, reason: cleanReason, matchedUserId: matchedUser?.id ?? null },
    });

    res.json({ bannedAccount: entry });
  } catch (error) {
    console.error('Error banning email:', error);
    res.status(500).json({ error: 'Failed to block email.' });
  }
});

router.delete('/banned-emails/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid ban record ID.' });
    const [removed] = await db
      .delete(bannedAccounts)
      .where(eq(bannedAccounts.id, id))
      .returning();

    if (!removed) {
      return res.status(404).json({ error: 'Ban record not found.' });
    }

    const matchedUsers = await db
      .select()
      .from(users)
      .where(emailEquals(users.email, removed.email));

    for (const u of matchedUsers) {
      await db
        .update(users)
        .set({
          isBanned: false,
          banReason: null,
          bannedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, u.id));
      try {
        await adminAuth.updateUser(u.uid, { disabled: false });
      } catch {
        // Best-effort
      }
    }

    await logSecurityEvent({
      req,
      eventType: 'admin_email_unblocked',
      severity: 'warning',
      endpoint: req.originalUrl,
      details: { banRecordId: removed.id, email: removed.email },
    });

    res.json({ unblocked: true });
  } catch (error) {
    console.error('Error removing ban record:', error);
    res.status(500).json({ error: 'Failed to unblock email.' });
  }
});

// Admin security settings
router.get('/security-settings', async (req: AuthRequest, res) => {
  try {
    const require2faForSensitiveActions = await getRequire2faForSensitiveActions();
    res.json({
      require2faForSensitiveActions,
      currentAdminHas2fa: Boolean(req.dbUser?.twoFactorEnabled),
    });
  } catch (error) {
    console.error('Error loading admin security settings:', error);
    res.status(500).json({ error: 'Failed to load security settings.' });
  }
});

router.patch(
  '/security-settings',
  // Changing this setting is itself sensitive: you need 2FA to turn it off.
  requireAdmin2faForSensitive('change admin security settings'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({ require2faForSensitiveActions: z.boolean() }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid security settings.' });
      try {
        await setRequire2faForSensitiveActions(
          parsed.data.require2faForSensitiveActions,
          req.dbUser!.email
        );
      } catch {
        return res.status(503).json({
          error: 'The app_settings table is missing. Run the database migration first.',
        });
      }
      await logSecurityEvent({
        req,
        eventType: 'ADMIN_SECURITY_SETTING_CHANGED',
        severity: 'alert',
        endpoint: req.originalUrl,
        details: { require2faForSensitiveActions: parsed.data.require2faForSensitiveActions },
      });
      res.json({ require2faForSensitiveActions: parsed.data.require2faForSensitiveActions });
    } catch (error) {
      console.error('Error updating admin security settings:', error);
      res.status(500).json({ error: 'Failed to update security settings.' });
    }
  }
);

// UI Navigation & Tab Visibility Settings
router.get('/ui-settings', async (_req: AuthRequest, res) => {
  try {
    const [hiddenTabs, peerComparisonEnabled] = await Promise.all([
      getHiddenTabs(),
      getPeerComparisonEnabled(),
    ]);
    res.json({ hiddenTabs, peerComparisonEnabled });
  } catch (error) {
    console.error('Error loading admin UI settings:', error);
    res.status(500).json({ error: 'Failed to load tab visibility settings.' });
  }
});

router.patch('/ui-settings', async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        hiddenTabs: z.array(z.enum(HIDEABLE_TAB_IDS)).max(20).optional(),
        peerComparisonEnabled: z.boolean().optional(),
      })
      .refine(
        (v) => v.hiddenTabs !== undefined || v.peerComparisonEnabled !== undefined,
        'No UI setting provided.'
      )
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid UI visibility configuration.' });
    }
    const hiddenTabs =
      parsed.data.hiddenTabs !== undefined
        ? await setHiddenTabs(parsed.data.hiddenTabs, req.dbUser!.email)
        : await getHiddenTabs();
    const peerComparisonEnabled =
      parsed.data.peerComparisonEnabled !== undefined
        ? await setPeerComparisonEnabled(parsed.data.peerComparisonEnabled, req.dbUser!.email)
        : await getPeerComparisonEnabled();
    await logSecurityEvent({
      req,
      eventType: 'ADMIN_UI_SETTINGS_UPDATED',
      severity: 'info',
      endpoint: req.originalUrl,
      details: { hiddenTabs, peerComparisonEnabled },
    });
    res.json({ hiddenTabs, peerComparisonEnabled });
  } catch (error) {
    console.error('Error updating admin UI settings:', error);
    res.status(500).json({ error: 'Failed to update UI visibility settings.' });
  }
});

// Reported Questions
router.get('/reports', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        report: reportedQuestions,
        userEmail: users.email,
        questionCode: questions.code,
        questionPrompt: questions.promptText,
      })
      .from(reportedQuestions)
      .innerJoin(users, eq(reportedQuestions.userId, users.id))
      .innerJoin(questions, eq(reportedQuestions.questionId, questions.id))
      .orderBy(desc(reportedQuestions.createdAt));

    // Attach how students actually do on each reported question, so a report can be checked
    // against the numbers (e.g. "wrong key" + most students pick the same other choice).
    // Only open reports need the numbers; keeps this query small as old reports pile up.
    const reportedIds = Array.from(
      new Set(rows.filter((r) => r.report.status === 'open').map((r) => r.report.questionId))
    );
    const stats = await getQuestionStats({ questionIds: reportedIds, limit: Math.max(1, reportedIds.length) });
    const statsById = new Map(stats.rows.map((r) => [r.questionId, r]));
    res.json({
      reports: rows.map((r) => {
        const st = statsById.get(r.report.questionId);
        return {
          ...r,
          stats: st
            ? {
                attempts: st.attempts,
                accuracyPct: st.accuracyPct,
                topWrongAnswer: st.topWrongAnswer,
                topWrongAnswerPct: st.topWrongAnswerPct,
                suggestedDifficulty: st.suggestedDifficulty,
                flags: st.flags,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    console.error('Error loading reports:', error);
    res.status(500).json({ error: 'Failed to load reported questions.' });
  }
});

const questionStatsQuerySchema = z.object({
  subject: z.enum(['math', 'reading-writing']).optional(),
  flag: z.enum(['any', 'possible_wrong_key', 'harder_than_label', 'easier_than_label', 'open_reports']).optional(),
  minAttempts: z.coerce.number().int().min(1).max(10_000).optional(),
  sort: z.enum(['priority', 'accuracy', 'attempts']).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

// Per-question accuracy across students (first attempts, admins excluded) with flags for likely
// wrong answer keys and mislabeled difficulty.
router.get('/question-stats', async (req: AuthRequest, res) => {
  try {
    const parsed = questionStatsQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid filters.' });
    const q = parsed.data;
    const result = await getQuestionStats({
      subjectSlug: q.subject,
      flag: q.flag,
      minAttempts: q.minAttempts ?? 5,
      sort: q.sort,
      limit: q.limit ?? 100,
    });
    res.json(result);
  } catch (error) {
    console.error('Error loading question stats:', error);
    res.status(500).json({ error: 'Failed to load question stats.' });
  }
});

router.patch('/reports/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid report ID.' });

    const schema = z.object({ status: z.enum(['open', 'reviewed', 'resolved']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });

    const [updated] = await db
      .update(reportedQuestions)
      .set({ status: parsed.data.status })
      .where(eq(reportedQuestions.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Report not found.' });
    res.json({ report: updated });
  } catch (error) {
    console.error('Error updating report:', error);
    res.status(500).json({ error: 'Failed to update report.' });
  }
});

// Discount Codes Management
const discountCodeSchema = z.object({
  code: z.string().trim().min(2).max(40),
  description: z.string().trim().max(300).optional().default(''),
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.number().int().min(1).max(100000),
  maxDiscountEgp: z.number().int().min(1).max(100000).nullable().optional(),
  minOrderEgp: z.number().int().min(1).max(100000).nullable().optional(),
  applicableScope: z.enum(['all', 'duration_only', 'exam_only', 'specific']).default('all'),
  applicablePlanKeysJson: z.array(z.string().trim().min(1).max(40)).max(50).optional().default([]),
  maxUses: z.number().int().min(1).max(1000000).nullable().optional(),
  maxUsesPerUser: z.number().int().min(0).max(1000).nullable().optional(),
  firstPurchaseOnly: z.boolean().optional().default(false),
  startsAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

function parseOptionalTimestamp(val: string | null | undefined): Date | null | 'invalid' {
  if (val === null || val === undefined) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return 'invalid';
  return d;
}

router.get('/discounts', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(discountCodes)
      .orderBy(desc(discountCodes.id));
    res.json({ discountCodes: rows });
  } catch (error) {
    console.error('Error in GET /api/admin/discounts:', error);
    res.status(500).json({ error: 'Failed to load discount codes.' });
  }
});

router.post('/discounts', async (req: AuthRequest, res) => {
  try {
    const parsed = discountCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid discount code fields.',
      });
    }

    const d = parsed.data;
    const cleanCode = normalizeDiscountCode(d.code);
    if (!isValidDiscountCodeFormat(cleanCode)) {
      return res.status(400).json({
        error: 'Discount code must be 2–32 characters using A–Z, 0–9, _ or -.',
      });
    }

    if (d.discountType === 'percent' && d.discountValue > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    }

    const scopePlanKeys = Array.from(new Set(d.applicablePlanKeysJson || []));
    if (d.applicableScope === 'specific' && scopePlanKeys.length === 0) {
      return res.status(400).json({
        error: 'Select at least one pack or approved exam pass when targeting specific plans.',
      });
    }

    const startsAtDate = parseOptionalTimestamp(d.startsAt);
    const expiresAtDate = parseOptionalTimestamp(d.expiresAt);
    if (startsAtDate === 'invalid' || expiresAtDate === 'invalid') {
      return res.status(400).json({ error: 'Invalid start or expiration date format.' });
    }
    if (startsAtDate && expiresAtDate && expiresAtDate.getTime() <= startsAtDate.getTime()) {
      return res.status(400).json({ error: 'Expiration date must be after start date.' });
    }

    const [existing] = await db
      .select({ id: discountCodes.id })
      .from(discountCodes)
      .where(eq(discountCodes.code, cleanCode))
      .limit(1);
    if (existing) {
      return res.status(409).json({ error: `Discount code "${cleanCode}" already exists.` });
    }

    const [created] = await db
      .insert(discountCodes)
      .values({
        code: cleanCode,
        description: d.description,
        discountType: d.discountType,
        discountValue: d.discountValue,
        maxDiscountEgp: d.discountType === 'percent' ? (d.maxDiscountEgp ?? null) : null,
        minOrderEgp: d.minOrderEgp ?? null,
        applicableScope: d.applicableScope,
        applicablePlanKeysJson: d.applicableScope === 'specific' ? scopePlanKeys : [],
        maxUses: d.maxUses ?? null,
        maxUsesPerUser: d.maxUsesPerUser === undefined ? 1 : d.maxUsesPerUser,
        firstPurchaseOnly: d.firstPurchaseOnly,
        startsAt: startsAtDate,
        expiresAt: expiresAtDate,
        isActive: d.isActive,
        createdByUserId: req.dbUser?.id ?? null,
      })
      .returning();

    res.status(201).json({ discountCode: created });
  } catch (error) {
    console.error('Error in POST /api/admin/discounts:', error);
    res.status(500).json({ error: 'Failed to create discount code.' });
  }
});

router.patch('/discounts/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid discount code ID.' });
    }

    const [existing] = await db
      .select()
      .from(discountCodes)
      .where(eq(discountCodes.id, id))
      .limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Discount code not found.' });
    }

    const parsed = discountCodeSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid discount code update.',
      });
    }

    const d = parsed.data;
    const nextCode = d.code !== undefined ? normalizeDiscountCode(d.code) : existing.code;
    if (!isValidDiscountCodeFormat(nextCode)) {
      return res.status(400).json({
        error: 'Discount code must be 2–32 characters using A–Z, 0–9, _ or -.',
      });
    }

    if (nextCode !== existing.code) {
      const [duplicate] = await db
        .select({ id: discountCodes.id })
        .from(discountCodes)
        .where(and(eq(discountCodes.code, nextCode), ne(discountCodes.id, id)))
        .limit(1);
      if (duplicate) {
        return res.status(409).json({ error: `Discount code "${nextCode}" already exists.` });
      }
    }

    const nextType = d.discountType ?? existing.discountType;
    const nextValue = d.discountValue ?? existing.discountValue;
    if (nextType === 'percent' && nextValue > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    }

    const nextScope = d.applicableScope ?? existing.applicableScope;
    const nextPlanKeys =
      d.applicablePlanKeysJson !== undefined
        ? Array.from(new Set(d.applicablePlanKeysJson))
        : existing.applicablePlanKeysJson;
    if (nextScope === 'specific' && (!Array.isArray(nextPlanKeys) || nextPlanKeys.length === 0)) {
      return res.status(400).json({
        error: 'Select at least one pack or approved exam pass when targeting specific plans.',
      });
    }

    const startsAtDate =
      d.startsAt !== undefined ? parseOptionalTimestamp(d.startsAt) : existing.startsAt;
    const expiresAtDate =
      d.expiresAt !== undefined ? parseOptionalTimestamp(d.expiresAt) : existing.expiresAt;
    if (startsAtDate === 'invalid' || expiresAtDate === 'invalid') {
      return res.status(400).json({ error: 'Invalid start or expiration date format.' });
    }
    if (startsAtDate && expiresAtDate && expiresAtDate.getTime() <= startsAtDate.getTime()) {
      return res.status(400).json({ error: 'Expiration date must be after start date.' });
    }

    const [updated] = await db
      .update(discountCodes)
      .set({
        code: nextCode,
        description: d.description ?? existing.description,
        discountType: nextType,
        discountValue: nextValue,
        maxDiscountEgp:
          nextType === 'percent'
            ? d.maxDiscountEgp !== undefined
              ? d.maxDiscountEgp
              : existing.maxDiscountEgp
            : null,
        minOrderEgp: d.minOrderEgp !== undefined ? d.minOrderEgp : existing.minOrderEgp,
        applicableScope: nextScope,
        applicablePlanKeysJson: nextScope === 'specific' ? nextPlanKeys : [],
        maxUses: d.maxUses !== undefined ? d.maxUses : existing.maxUses,
        maxUsesPerUser:
          d.maxUsesPerUser !== undefined ? d.maxUsesPerUser : existing.maxUsesPerUser,
        firstPurchaseOnly:
          d.firstPurchaseOnly !== undefined ? d.firstPurchaseOnly : existing.firstPurchaseOnly,
        startsAt: startsAtDate,
        expiresAt: expiresAtDate,
        isActive: d.isActive !== undefined ? d.isActive : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(discountCodes.id, id))
      .returning();

    res.json({ discountCode: updated });
  } catch (error) {
    console.error('Error in PATCH /api/admin/discounts/:id:', error);
    res.status(500).json({ error: 'Failed to update discount code.' });
  }
});

router.delete('/discounts/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid discount code ID.' });
    }
    const [removed] = await db
      .delete(discountCodes)
      .where(eq(discountCodes.id, id))
      .returning({ id: discountCodes.id });
    if (!removed) {
      return res.status(404).json({ error: 'Discount code not found.' });
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Error in DELETE /api/admin/discounts/:id:', error);
    res.status(500).json({ error: 'Failed to delete discount code.' });
  }
});

// Security & Bulk-Activity Audit Logs (Admin Read-Only)
router.get('/security-logs', async (req: AuthRequest, res) => {
  try {
    const querySchema = z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    });
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid pagination parameters.' });
    }

    const { page, limit } = parsed.data;
    const [{ value: totalRaw }] = await db.select({ value: count() }).from(securityAuditLogs);
    const total = Number(totalRaw);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);

    const logs = await db
      .select()
      .from(securityAuditLogs)
      .orderBy(desc(securityAuditLogs.createdAt))
      .limit(limit)
      .offset((safePage - 1) * limit);

    res.json({
      logs,
      total,
      page: safePage,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error('Error loading security audit logs:', error);
    res.status(500).json({ error: 'Failed to load security audit logs.' });
  }
});

// Admin Payments & Refund Triage
router.get('/payments', async (req: AuthRequest, res) => {
  try {
    const querySchema = z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    });
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid pagination parameters.' });
    }

    const { page, limit } = parsed.data;
    const [{ value: totalRaw }] = await db.select({ value: count() }).from(payments);
    const total = Number(totalRaw);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);

    const rows = await db
      .select({
        payment: payments,
        userDisplayName: users.displayName,
        userEmail: users.email,
      })
      .from(payments)
      .leftJoin(users, eq(payments.userId, users.id))
      .orderBy(desc(payments.createdAt), desc(payments.id))
      .limit(limit)
      .offset((safePage - 1) * limit);

    res.json({
      payments: rows.map((r) => ({
        ...r.payment,
        userDisplayName: r.userDisplayName || 'Deleted User',
        userEmail: r.userEmail || '',
      })),
      total,
      page: safePage,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error('Error loading admin payments:', error);
    res.status(500).json({ error: 'Failed to load payments.' });
  }
});

router.post('/payments/:id/refund', requireAdmin2faForSensitive('issue refunds'), async (req: AuthRequest, res) => {
  try {
    const paymentId = parsePositiveIntId(req.params.id);
    if (!paymentId) {
      return res.status(400).json({ error: 'Invalid payment ID.' });
    }

    const [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1);

    if (!payment) {
      return res.status(404).json({ error: 'Payment record not found.' });
    }
    if (payment.status === 'refunded') {
      return res.status(400).json({ error: 'This payment has already been refunded.' });
    }

    // This records the refund and removes Pro here. The money itself goes back from the payment
    // provider's dashboard: Paddle for current payments, Paymob for payments made before Paddle.
    // A refunded student must not be charged again: stop their auto-renewing Paddle plan now,
    // otherwise the next renewal would charge them and switch Pro back on.
    let renewalStopped = false;
    if (payment.userId !== null && isPaddlePayment(payment)) {
      renewalStopped = await cancelPaddleSubscriptionImmediately(payment.userId);
    }
    const providerNote = isPaddlePayment(payment)
      ? `Recorded here${renewalStopped ? ' and the auto-renewing plan was stopped in Paddle' : ''}. Send the money back from the Paddle dashboard (Transactions, Refund).`
      : 'Recorded here. This is an older Paymob payment: send the money back from the Paymob dashboard.';

    const now = new Date();
    const paymentUserId = payment.userId;
    const updatedPayment = await db.transaction(async (txDb) => {
      if (paymentUserId === null) {
        // Account was deleted: only the payment record remains to be marked refunded.
        const [refundedOnly] = await txDb
          .update(payments)
          .set({ status: 'refunded', updatedAt: now })
          .where(eq(payments.id, paymentId))
          .returning();
        return refundedOnly;
      }
      // A payment recorded for refund because its discount was invalid never activated Premium:
      // refunding it must not revoke Premium bought with the student's other payments (V-13).
      const neverActivated = await wasActivationRejected(txDb, payment);
      const [refundedRow] = await txDb
        .update(payments)
        .set({ status: 'refunded', updatedAt: now })
        .where(eq(payments.id, paymentId))
        .returning();
      if (!neverActivated) {
        const [updatedSub] = await txDb
          .update(subscriptions)
          .set({
            plan: 'free',
            status: 'refunded',
            autoRenew: false,
            cancelAtPeriodEnd: false,
            cancelledAt: now,
            currentPeriodEnd: now,
            gracePeriodEndsAt: null,
            updatedAt: now,
          })
          .where(eq(subscriptions.userId, paymentUserId))
          .returning();

        if (updatedSub) {
          await recordSubscriptionHistoryEntry(txDb, {
            userId: paymentUserId,
            subscriptionId: updatedSub.id,
            paymentId: payment.id,
            planId: updatedSub.planId || payment.planId || 'free',
            billingType: updatedSub.billingType === 'recurring' ? 'recurring' : 'one_time',
            status: 'refunded',
            eventType: 'refunded',
            startsAt: updatedSub.currentPeriodStart,
            expiresAt: now,
            details: { actorAdminId: req.dbUser?.id, adminRefund: true },
          });
        }
      }

      const orderLookup = payment.specialReference || payment.paymobTransactionId || payment.externalInvoiceId;
      if (orderLookup) {
        const [matchedOrder] = await txDb
          .select()
          .from(checkoutOrders)
          .where(
            or(
              eq(checkoutOrders.merchantOrderId, orderLookup),
              eq(checkoutOrders.paymobTransactionId, orderLookup)
            )
          )
          .limit(1);

        if (matchedOrder) {
          await txDb
            .update(checkoutOrders)
            .set({ status: 'refunded', updatedAt: now })
            .where(eq(checkoutOrders.id, matchedOrder.id));

          const [redeemedRow] = await txDb
            .select()
            .from(discountRedemptions)
            .where(
              and(
                eq(discountRedemptions.merchantOrderId, matchedOrder.merchantOrderId),
                eq(discountRedemptions.status, 'redeemed')
              )
            )
            .limit(1);

          if (redeemedRow) {
            await txDb
              .update(discountRedemptions)
              .set({ status: 'refunded' })
              .where(eq(discountRedemptions.id, redeemedRow.id));
            await txDb
              .update(discountCodes)
              .set({
                usedCount: sql`GREATEST(0, ${discountCodes.usedCount} - 1)`,
                updatedAt: now,
              })
              .where(eq(discountCodes.id, redeemedRow.discountCodeId));
          }
        }
      }

      return refundedRow;
    });

    void logSecurityEvent({
      eventType: 'ADMIN_PAYMENT_REFUNDED',
      severity: 'warning',
      req,
      userId: paymentUserId,
      endpoint: 'POST /api/admin/payments/:id/refund',
      details: {
        paymentId,
        amountCents: payment.amountCents,
        externalInvoiceId: payment.externalInvoiceId,
        actorAdminId: req.dbUser?.id,
        renewalStopped,
      },
    });

    res.json({ payment: updatedPayment, subscriptionRevoked: true, renewalStopped, providerNote });
  } catch (error) {
    console.error('Error refunding payment:', error);
    res.status(500).json({ error: 'Failed to refund payment.' });
  }
});

export default router;
