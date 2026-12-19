import React, { useCallback, useEffect, useRef, useState } from 'react';
import Papa from 'papaparse';
import { AdminSkillTagImport } from '../components/AdminSkillTagImport.tsx';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CreditCard,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gift,
  KeyRound,
  ListChecks,
  Lock,
  MessageSquare,
  Megaphone,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  AlertTriangle,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { MathText } from '../components/MathText.tsx';
import { getUsernameCooldownStatus } from '../lib/usernameValidation.ts';
import { AdminSurveysTab } from '../components/AdminSurveysTab.tsx';
import { AdminStudentGradesPanel } from '../components/AdminStudentGradesPanel.tsx';
import { AdminNewsTab } from '../components/AdminNewsTab.tsx';
import { AdminVocabBankTab } from '../components/AdminVocabBankTab.tsx';
import { AdminQuestionStatsPanel } from '../components/AdminQuestionStatsPanel.tsx';
import { questionReportReasonLabel } from '../lib/questionReports.ts';
import { QUESTION_STATS_FLAG_LABELS, type QuestionStatsFlag } from '../lib/questionStats.ts';
import {
  AdminQuestionEditModal,
  type CurriculumData,
  type EditableAdminQuestion,
} from '../components/AdminQuestionEditModal.tsx';
import { invalidateDesmosGuideCache } from '../components/DesmosGuideModal.tsx';
import {
  formatDiscountScopeLabel,
  formatDiscountSummary,
  normalizeDiscountCode,
  type DiscountScope,
  type DiscountType,
} from '../lib/discountCodes.ts';
import {
  DEFAULT_MONTHLY_PRICE_EGP,
  getApprovedExamDatePlans,
  getDurationPlans,
  getStartingPriceEgp,
  normalizeMonthlyPriceEgp,
} from '../lib/subscriptionPlans.ts';
import { HIDEABLE_TABS, type HideableTabId } from '../lib/uiSettings.ts';
import {
  DEFAULT_VOCAB_SRS_INTERVALS,
  formatSrsIntervalLabel,
  type VocabSrsIntervals,
} from '../lib/vocab.ts';
import {
  DEFAULT_EXAM_CATEGORIES,
  DEFAULT_EXAM_CATEGORY,
  MAX_EXAM_TAG_LENGTH,
  inferExamCategoryFromTitle,
  sanitizeExamTags,
  sortExamCategoriesDesc,
  sortExamsByYearDesc,
} from '../lib/examCategories.ts';
import {
  QUESTION_APPROVAL_APPROVED,
  QUESTION_APPROVAL_WAITING,
  normalizeApprovalStatus,
  type QuestionApprovalStatus,
} from '../lib/questionApproval.ts';

type AdminTab =
  | 'overview'
  | 'questions'
  | 'waiting-approval'
  | 'import'
  | 'curriculum'
  | 'exams'
  | 'vocab'
  | 'users'
  | 'pricing'
  | 'news'
  | 'surveys'
  | 'grades'
  | 'settings';

interface OverviewStats {
  totalUsers: number;
  premiumSubscribers: number;
  totalQuestions: number;
  approvedQuestions?: number;
  waitingApprovalQuestions?: number;
  publishedQuestions: number;
  openReports: number;
  examAttempts: number;
  rushSessions: number;
  totalRevenueCents: number;
  newUsers7d?: number;
  newUsers30d?: number;
  totalExams?: number;
  publishedExams?: number;
  vocabWords?: number;
  revenueLast30dCents?: number;
  /** Paddle (USD) revenue, kept apart from the EGP totals above. */
  totalRevenueUsdCents?: number;
  revenueLast30dUsdCents?: number;
  trialAbuse?: {
    windowDays: number;
    trialsStarted: number;
    householdLimitHits: number;
    householdLimitStudents: number;
    disposableEmailBlocked: number;
    turnstileFailures: number;
    turnstileEnabled: boolean;
    disposableDomainCount: number;
  } | null;
  recentSignups?: Array<{
    id: number;
    memberNumber: number | null;
    displayName: string;
    email: string;
    createdAt: string;
  }>;
}

interface AdminQuestion {
  id: number;
  code: string;
  subjectId: number;
  domainId: number;
  topicId: number;
  subjectName: string;
  domainName: string;
  topicName: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'boss';
  passageText: string | null;
  promptText: string;
  diagramUrl: string | null;
  correctChoice: string;
  questionType?: string;
  explanation: string;
  hint?: string | null;
  hasDesmosGuide?: boolean;
  desmosImageUrl?: string | null;
  desmosGuideText?: string | null;
  desmosGuideMediaUrl?: string | null;
  desmosGuideMediaType?: 'image' | 'video' | null;
  isPublished: boolean;
  approvalStatus?: QuestionApprovalStatus;
  isPremium: boolean;
  choices: Array<{ label: 'A' | 'B' | 'C' | 'D'; choiceText: string; wrongExplanation: string | null }>;
}

interface AdminExam {
  id: number;
  title: string;
  description: string;
  category?: string;
  tags?: string[];
  sortOrder?: number;
  estimatedDifficulty: string;
  isPublished: boolean;
  isPremium: boolean;
  modules: Array<{
    id: number;
    routingThresholdPct: number;
    title: string;
    questionCount: number;
    assignedQuestionCount?: number;
    requiredQuestionCount?: number;
  }>;
}

interface AdminExamModuleQuestions {
  id: number;
  section: string;
  moduleNumber: number;
  variant: string;
  title: string;
  questions: Array<{
    order: number;
    id: number;
    code: string;
    subjectName: string;
    domainName: string;
    topicName: string;
    difficulty: 'easy' | 'medium' | 'hard' | 'boss';
    promptText: string;
    isPublished: boolean;
    isPremium: boolean;
  }>;
}

interface AdminUser {
  id: number;
  memberNumber: number | null;
  email: string;
  displayName: string;
  usernameUpdatedAt?: string | null;
  role: 'student' | 'admin';
  trialUsed: boolean;
  targetScore?: number;
  previousScore?: number | null;
  gradeLevel?: string | null;
  focusSection?: string | null;
  weeklyStudyHours?: number | null;
  examDate?: string | null;
  onboardingCompleted?: boolean;
  isBanned: boolean;
  banReason: string | null;
  bannedAt: string | null;
  customDailyQuestionLimit: number | null;
  customDailyRushLimit: number | null;
  customBookmarkLimit: number | null;
  createdAt: string;
  subscription: {
    plan: 'free' | 'premium';
    status: string;
    provider: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
  };
}

interface BannedAccount {
  id: number;
  email: string;
  uid: string | null;
  reason: string | null;
  bannedByEmail: string | null;
  createdAt: string;
}

function formatAdminRemaining(endIso: string | null): string {
  if (!endIso) return 'Unlimited';
  const diffMs = new Date(endIso).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const totalHours = Math.ceil(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h left` : `${days}d left`;
  return `${totalHours}h left`;
}

interface AdminReport {
  report: { id: number; questionId: number; reason: string; details: string | null; status: 'open' | 'reviewed' | 'resolved'; createdAt: string };
  userEmail: string;
  questionCode: string;
  questionPrompt: string;
  stats: {
    attempts: number;
    accuracyPct: number;
    topWrongAnswer: string | null;
    topWrongAnswerPct: number | null;
    suggestedDifficulty: 'easy' | 'medium' | 'hard' | null;
    flags: QuestionStatsFlag[];
  } | null;
}

interface AdminDiscountCode {
  id: number;
  code: string;
  description: string;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountEgp: number | null;
  minOrderEgp: number | null;
  applicableScope: DiscountScope;
  applicablePlanKeysJson: string[];
  maxUses: number | null;
  usedCount: number;
  maxUsesPerUser: number | null;
  firstPurchaseOnly: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

function toDatetimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function getDiscountCodeStatusLabel(dc: AdminDiscountCode): {
  label: string;
  toneClass: string;
} {
  if (!dc.isActive) {
    return { label: 'Paused', toneClass: 'text-slate-500 dark:text-slate-400' };
  }
  const now = Date.now();
  if (dc.startsAt && new Date(dc.startsAt).getTime() > now) {
    return { label: 'Scheduled', toneClass: 'text-amber-600 dark:text-amber-400' };
  }
  if (dc.expiresAt && new Date(dc.expiresAt).getTime() < now) {
    return { label: 'Expired', toneClass: 'text-rose-600 dark:text-rose-400' };
  }
  if (dc.maxUses !== null && dc.maxUses !== undefined && dc.usedCount >= dc.maxUses) {
    return { label: 'Limit Reached', toneClass: 'text-rose-600 dark:text-rose-400' };
  }
  return { label: 'Active', toneClass: 'text-emerald-600 dark:text-emerald-400' };
}

export function AdminDashboardPage({
  onNavigate,
}: { onNavigate?: (route: NavRoute) => void } = {}) {
  const {
    profile,
    securityStatus,
    apiFetch,
    refreshAccount,
    refreshPricing,
    hiddenTabs,
    refreshUiSettings,
    lockAdminSession,
    openAuthModal,
  } = useAuth();
  const [adminHiddenTabs, setAdminHiddenTabs] = useState<HideableTabId[]>(() => hiddenTabs);
  const [peerComparisonEnabled, setPeerComparisonEnabled] = useState(false);
  const [savingHiddenTabs, setSavingHiddenTabs] = useState(false);
  const [vocabSrsIntervals, setVocabSrsIntervals] = useState<VocabSrsIntervals>(
    DEFAULT_VOCAB_SRS_INTERVALS
  );
  const [savingVocabSrs, setSavingVocabSrs] = useState(false);
  const [tab, setTab] = useState<AdminTab>('overview');
  const tabRef = useRef<AdminTab>(tab);
  tabRef.current = tab;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [curriculum, setCurriculum] = useState<CurriculumData | null>(null);
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [qPage, setQPage] = useState(1);
  const [qMeta, setQMeta] = useState<{ total: number; page: number; limit: number; totalPages: number }>({
    total: 0,
    page: 1,
    limit: 100,
    totalPages: 1,
  });
  const [qSearch, setQSearch] = useState('');
  const [qQuality, setQQuality] = useState<
    'all' | 'missing_diagram' | 'short_explanation' | 'grid_in' | 'multiple_choice'
  >('all');
  const qQualityRef = useRef(qQuality);
  qQualityRef.current = qQuality;
  const [templateGroupsOpen, setTemplateGroupsOpen] = useState(false);
  const [templateGroupsSubject, setTemplateGroupsSubject] = useState<'math' | 'reading-writing'>('math');
  const [templateGroups, setTemplateGroups] = useState<{
    groupCount: number;
    questionsInGroups: number;
    totalQuestions: number;
    groups: Array<{
      key: string;
      size: number;
      topicName: string;
      samplePrompt: string;
      questions: Array<{ id: number; code: string }>;
    }>;
  } | null>(null);
  const [templateGroupsLoading, setTemplateGroupsLoading] = useState(false);
  const [securityLogs, setSecurityLogs] = useState<
    Array<{
      id: number;
      eventType: string;
      severity: string;
      userEmail: string | null;
      ipAddress: string;
      endpoint: string;
      questionCount: number;
      createdAt: string;
    }>
  >([]);
  const [adminPayments, setAdminPayments] = useState<
    Array<{
      id: number;
      userId: number;
      userDisplayName: string;
      userEmail: string;
      amountCents: number;
      currency: string;
      status: string;
      description: string;
      externalInvoiceId: string | null;
      createdAt: string;
    }>
  >([]);
  const [refundingPaymentId, setRefundingPaymentId] = useState<number | null>(null);
  const [refundTargetPayment, setRefundTargetPayment] = useState<{
    id: number;
    email: string;
    userDisplayName: string;
    amountCents: number;
    currency: string;
    description: string;
  } | null>(null);
  const [selectedQIds, setSelectedQIds] = useState<number[]>([]);
  const [selectedAllMatching, setSelectedAllMatching] = useState(false);
  const [selectingAllMatching, setSelectingAllMatching] = useState(false);
  const [lastClickedQId, setLastClickedQId] = useState<number | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [importAsWaitingApproval, setImportAsWaitingApproval] = useState(false);
  const [exportingQuestionsCsv, setExportingQuestionsCsv] = useState(false);
  const selectAllQRef = useRef<HTMLInputElement | null>(null);

  // Admin session access code state
  const [gateStatus, setGateStatus] = useState<{
    updatedAt: string | null;
    updatedByEmail: string | null;
  } | null>(null);
  const [gateCurrentCode, setGateCurrentCode] = useState('');
  const [gateNewCode, setGateNewCode] = useState('');
  const [require2faSetting, setRequire2faSetting] = useState<boolean | null>(null);
  const [require2faSaving, setRequire2faSaving] = useState(false);
  useEffect(() => {
    let active = true;
    apiFetch<{ require2faForSensitiveActions: boolean }>('/api/admin/security-settings')
      .then((r) => {
        if (active) setRequire2faSetting(r.require2faForSensitiveActions);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiFetch]);
  const [gateStatusMsg, setGateStatusMsg] = useState<string | null>(null);
  const [gateChanging, setGateChanging] = useState(false);
  const [lockingSession, setLockingSession] = useState(false);
  const [exams, setExams] = useState<AdminExam[]>([]);
  const [rushCfg, setRushCfg] = useState<{
    enabled: boolean;
    allowedTimePresetsJson: number[];
    defaultQuestions: number;
    freeDailyLimit: number;
    freeDailyQuestionLimit: number;
    freeBookmarkLimit: number;
    monthlyPriceEgp?: number;
    studentIdleTimeoutMinutes?: number;
    adminIdleTimeoutMinutes?: number;
    idleWarningSeconds?: number;
    referralRewardDays?: number;
    referralRequiredQuestions?: number;
  } | null>(null);
  const [monthlyPriceInput, setMonthlyPriceInput] = useState<string>(
    String(DEFAULT_MONTHLY_PRICE_EGP)
  );
  const [pricingSaving, setPricingSaving] = useState(false);
  const [studentTimeoutInput, setStudentTimeoutInput] = useState<string>('30');
  const [adminTimeoutInput, setAdminTimeoutInput] = useState<string>('15');
  const [warningSecondsInput, setWarningSecondsInput] = useState<string>('60');
  const [timeoutSaving, setTimeoutSaving] = useState(false);
  const [referralDaysInput, setReferralDaysInput] = useState<string>('3');
  const [referralQuestionsInput, setReferralQuestionsInput] = useState<string>('25');
  const [referralSaving, setReferralSaving] = useState(false);

  // Discount Codes state
  const [discountCodesList, setDiscountCodesList] = useState<AdminDiscountCode[]>([]);
  const [editingDiscountId, setEditingDiscountId] = useState<number | null>(null);
  const [dcCode, setDcCode] = useState('');
  const [dcDescription, setDcDescription] = useState('');
  const [dcType, setDcType] = useState<DiscountType>('percent');
  const [dcValue, setDcValue] = useState('20');
  const [dcMaxDiscountEgp, setDcMaxDiscountEgp] = useState('');
  const [dcMinOrderEgp, setDcMinOrderEgp] = useState('');
  const [dcScope, setDcScope] = useState<DiscountScope>('all');
  const [dcPlanKeys, setDcPlanKeys] = useState<string[]>([]);
  const [dcMaxUses, setDcMaxUses] = useState('');
  const [dcMaxUsesPerUser, setDcMaxUsesPerUser] = useState('1');
  const [dcFirstPurchaseOnly, setDcFirstPurchaseOnly] = useState(false);
  const [dcStartsAt, setDcStartsAt] = useState('');
  const [dcExpiresAt, setDcExpiresAt] = useState('');
  const [dcIsActive, setDcIsActive] = useState(true);
  const [dcSaving, setDcSaving] = useState(false);
  const [confirmDeleteDiscountId, setConfirmDeleteDiscountId] = useState<number | null>(null);

  const [usersList, setUsersList] = useState<AdminUser[]>([]);
  const [bannedList, setBannedList] = useState<BannedAccount[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [reports, setReports] = useState<AdminReport[]>([]);

  // Question Create/Edit Modal & Exam Questions Browser state
  const [questionModalState, setQuestionModalState] = useState<{
    questionId?: number | null;
    initialQuestion?: Partial<EditableAdminQuestion> | null;
  } | null>(null);
  const [autoFillingExamId, setAutoFillingExamId] = useState<number | null>(null);
  const [deletingExamId, setDeletingExamId] = useState<number | null>(null);
  const [exportingExamId, setExportingExamId] = useState<number | null>(null);
  const [reorderingExams, setReorderingExams] = useState(false);
  const [examCategories, setExamCategories] = useState<string[]>([...DEFAULT_EXAM_CATEGORIES]);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [editingCategoryName, setEditingCategoryName] = useState<string | null>(null);
  const [editingCategoryValue, setEditingCategoryValue] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [examTags, setExamTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [editingTagName, setEditingTagName] = useState<string | null>(null);
  const [editingTagValue, setEditingTagValue] = useState('');
  const [tagBusy, setTagBusy] = useState(false);
  const [updatingExamTagsId, setUpdatingExamTagsId] = useState<number | null>(null);
  const [examImportRows, setExamImportRows] = useState<Array<Record<string, unknown>>>([]);
  const [examImportFileName, setExamImportFileName] = useState('');
  const [examImportTitle, setExamImportTitle] = useState('');
  const [examImportDesc, setExamImportDesc] = useState('');
  const [examImportCategory, setExamImportCategory] = useState(DEFAULT_EXAM_CATEGORY);
  const [examImportTags, setExamImportTags] = useState<string[]>([]);
  const [examImportPrefix, setExamImportPrefix] = useState('');
  const [examImportPremium, setExamImportPremium] = useState(false);
  const [examImportPublish, setExamImportPublish] = useState(false);
  const [examImportBusy, setExamImportBusy] = useState(false);
  const [examImportProgress, setExamImportProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [examImportReport, setExamImportReport] = useState<{
    codePrefix: string;
    totalRows: number;
    modules: Array<{ key: string; title: string; count: number; required: number; gridInCount: number; short: number }>;
    errors: Array<{ row: number; code?: string; message: string }>;
    errorCount: number;
    imported?: boolean;
    published?: boolean;
  } | null>(null);
  const [expandedExamIds, setExpandedExamIds] = useState<number[]>([]);
  const [examModulesById, setExamModulesById] = useState<
    Record<number, AdminExamModuleQuestions[]>
  >({});
  const [loadingExamIds, setLoadingExamIds] = useState<Record<number, boolean>>({});
  const [examQuestionsErrById, setExamQuestionsErrById] = useState<Record<number, string | null>>(
    {}
  );

  // Bulk Import state
  const [importRows, setImportRows] = useState<Record<string, unknown>[]>([]);
  const [importChecking, setImportChecking] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    phase: 'checking' | 'importing' | 'refreshing' | 'complete';
    percent: number;
    processed: number;
    total: number;
    batchIndex: number;
    totalBatches: number;
    imported: number;
    updated: number;
    skipped: number;
    label: string;
  } | null>(null);
  const [importConflictPreview, setImportConflictPreview] = useState<{
    totalRows: number;
    newCount: number;
    unchangedCount: number;
    unchangedRowNumbers: number[];
    duplicateCount: number;
    errorCount: number;
    duplicates: Array<{
      row: number;
      code: string;
      existingQuestionId: number;
      hasChanges: boolean;
      changedFields: Array<{
        field: string;
        label: string;
        before: string;
        after: string;
      }>;
    }>;
    errors: Array<{ row: number; code?: string; message: string }>;
  } | null>(null);
  const [conflictDecisions, setConflictDecisions] = useState<Record<string, 'edit' | 'skip'>>({});
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    updatedCount: number;
    skippedCount: number;
    unchangedCount?: number;
    updatedQuestions: Array<{
      row: number;
      code: string;
      editedFields: string[];
      changedFields: Array<{
        field: string;
        label: string;
        before: string;
        after: string;
      }>;
    }>;
    skippedQuestions: Array<{ row: number; code: string }>;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);

  // Add Topic state
  const [newTopicName, setNewTopicName] = useState('');
  const [newTopicDomainId, setNewTopicDomainId] = useState<number>(0);

  // New Exam state
  const [newExamTitle, setNewExamTitle] = useState('');
  const [newExamDesc, setNewExamDesc] = useState('');
  const [newExamCategory, setNewExamCategory] = useState(DEFAULT_EXAM_CATEGORY);
  const [newExamTags, setNewExamTags] = useState<string[]>([]);
  const [newExamPremium, setNewExamPremium] = useState(true);

  // Timed Premium Grant Modal state
  const [timedModalUser, setTimedModalUser] = useState<AdminUser | null>(null);
  const [timedDays, setTimedDays] = useState<number>(7);

  // User Commands Modal & Banned Emails state
  const [commandUser, setCommandUser] = useState<AdminUser | null>(null);
  const [cmdDisplayName, setCmdDisplayName] = useState('');
  const [cmdBanReason, setCmdBanReason] = useState('');
  const [cmdDeleteOnBan, setCmdDeleteOnBan] = useState(false);
  const [cmdDeleteConfirm, setCmdDeleteConfirm] = useState<'none' | 'delete' | 'delete_block'>('none');
  const [cmdBusy, setCmdBusy] = useState(false);
  const [cmdDailyQuestions, setCmdDailyQuestions] = useState<string>('');
  const [cmdDailyRush, setCmdDailyRush] = useState<string>('');
  const [cmdBookmarks, setCmdBookmarks] = useState<string>('');
  const [globalQuotaBusy, setGlobalQuotaBusy] = useState(false);
  const [blockEmailInput, setBlockEmailInput] = useState('');
  const [blockReasonInput, setBlockReasonInput] = useState('');

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2500);
  };

  useEffect(() => {
    setAdminHiddenTabs(hiddenTabs);
  }, [hiddenTabs]);

  const saveHiddenTabsSetting = async (nextTabs: HideableTabId[], noticeMsg: string) => {
    setSavingHiddenTabs(true);
    setError(null);
    try {
      const res = await apiFetch<{ hiddenTabs: HideableTabId[] }>('/api/admin/ui-settings', {
        method: 'PATCH',
        body: JSON.stringify({ hiddenTabs: nextTabs }),
      });
      setAdminHiddenTabs(res.hiddenTabs || []);
      await refreshUiSettings();
      window.dispatchEvent(new CustomEvent('satly:ui-settings-updated'));
      showNotice(noticeMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update navigation visibility.');
    } finally {
      setSavingHiddenTabs(false);
    }
  };

  const handleToggleHiddenTab = (tabId: HideableTabId, label: string) => {
    const currentlyHidden = adminHiddenTabs.includes(tabId);
    const nextTabs = currentlyHidden
      ? adminHiddenTabs.filter((id) => id !== tabId)
      : [...adminHiddenTabs, tabId];
    void saveHiddenTabsSetting(
      nextTabs,
      currentlyHidden
        ? `"${label}" is now visible to all users.`
        : `"${label}" is now hidden for all users.`
    );
  };

  const handleTogglePeerComparison = async () => {
    const nextValue = !peerComparisonEnabled;
    setSavingHiddenTabs(true);
    setError(null);
    try {
      const res = await apiFetch<{
        hiddenTabs: HideableTabId[];
        peerComparisonEnabled: boolean;
      }>('/api/admin/ui-settings', {
        method: 'PATCH',
        body: JSON.stringify({ peerComparisonEnabled: nextValue }),
      });
      setPeerComparisonEnabled(Boolean(res.peerComparisonEnabled));
      showNotice(
        res.peerComparisonEnabled
          ? 'Score Comparison bell curve is now active for students.'
          : 'Score Comparison bell curve is now hidden from students.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update score comparison setting.'
      );
    } finally {
      setSavingHiddenTabs(false);
    }
  };

  const loadQuestionsPage = useCallback(
    async (
      targetPage: number,
      searchText: string,
      approvalOverride?: QuestionApprovalStatus
    ) => {
      if (
        profile?.role !== 'admin' ||
        securityStatus.requiresTwoFactor ||
        securityStatus.requiresAdminGate
      ) {
        return;
      }
      try {
        const effectiveApproval: QuestionApprovalStatus =
          approvalOverride ??
          (tabRef.current === 'waiting-approval'
            ? QUESTION_APPROVAL_WAITING
            : QUESTION_APPROVAL_APPROVED);
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: '100',
          approvalStatus: effectiveApproval,
        });
        if (searchText.trim()) params.set('search', searchText.trim());
        if (qQualityRef.current !== 'all') params.set('quality', qQualityRef.current);
        const qs = await apiFetch<{
          questions: AdminQuestion[];
          total: number;
          page: number;
          limit: number;
          totalPages: number;
        }>(`/api/admin/questions?${params.toString()}`);
        setQuestions(qs.questions);
        setQMeta({
          total: qs.total,
          page: qs.page,
          limit: qs.limit,
          totalPages: qs.totalPages,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load questions.');
      }
    },
    [
      apiFetch,
      profile?.role,
      securityStatus.requiresAdminGate,
      securityStatus.requiresTwoFactor,
    ]
  );

  const qPageRef = useRef(qPage);
  const qSearchRef = useRef(qSearch);
  qPageRef.current = qPage;
  qSearchRef.current = qSearch;

  const loadAllAdmin = useCallback(async () => {
    if (
      profile?.role !== 'admin' ||
      securityStatus.requiresTwoFactor ||
      securityStatus.requiresAdminGate
    ) {
      return;
    }
    setError(null);
    try {
      const effectiveApproval: QuestionApprovalStatus =
        tabRef.current === 'waiting-approval'
          ? QUESTION_APPROVAL_WAITING
          : QUESTION_APPROVAL_APPROVED;
      const qParams = new URLSearchParams({
        page: String(qPageRef.current),
        limit: '100',
        approvalStatus: effectiveApproval,
      });
      if (qSearchRef.current.trim()) qParams.set('search', qSearchRef.current.trim());
      if (qQualityRef.current !== 'all') qParams.set('quality', qQualityRef.current);

      const [ov, cur, qs, ex, rs, us, rp, dc, sec, pay, ags, uiCfg, srsCfg] = await Promise.all([
        apiFetch<OverviewStats>('/api/admin/overview'),
        apiFetch<CurriculumData>('/api/admin/curriculum'),
        apiFetch<{
          questions: AdminQuestion[];
          total: number;
          page: number;
          limit: number;
          totalPages: number;
        }>(`/api/admin/questions?${qParams.toString()}`),
        apiFetch<{ exams: AdminExam[]; categories?: string[]; tags?: string[] }>('/api/admin/exams'),
        apiFetch<{ settings: typeof rushCfg }>('/api/admin/rush-settings'),
        apiFetch<{ users: AdminUser[]; bannedAccounts?: BannedAccount[] }>('/api/admin/users'),
        apiFetch<{ reports: AdminReport[] }>('/api/admin/reports'),
        apiFetch<{ discountCodes: AdminDiscountCode[] }>('/api/admin/discounts'),
        apiFetch<{
          logs: Array<{
            id: number;
            eventType: string;
            severity: string;
            userEmail: string | null;
            ipAddress: string;
            endpoint: string;
            questionCount: number;
            createdAt: string;
          }>;
        }>('/api/admin/security-logs?limit=25').catch(() => ({ logs: [] })),
        apiFetch<{
          payments: Array<{
            id: number;
            userId: number;
            userDisplayName: string;
            userEmail: string;
            amountCents: number;
            currency: string;
            status: string;
            description: string;
            externalInvoiceId: string | null;
            createdAt: string;
          }>;
        }>('/api/admin/payments?limit=25').catch(() => ({ payments: [] })),
        apiFetch<{
          updatedAt: string | null;
          updatedByEmail: string | null;
        }>('/api/auth/admin-gate/status').catch(() => null),
        apiFetch<{
          hiddenTabs: HideableTabId[];
          peerComparisonEnabled?: boolean;
        }>('/api/admin/ui-settings').catch(() => null),
        apiFetch<{ srsIntervals: VocabSrsIntervals }>('/api/vocab/admin/srs-settings').catch(
          () => null
        ),
      ]);
      if (uiCfg) {
        if (Array.isArray(uiCfg.hiddenTabs)) {
          setAdminHiddenTabs(uiCfg.hiddenTabs);
        }
        setPeerComparisonEnabled(Boolean(uiCfg.peerComparisonEnabled));
      }
      if (srsCfg?.srsIntervals) {
        setVocabSrsIntervals(srsCfg.srsIntervals);
      }
      setOverview(ov);
      setCurriculum(cur);
      setQuestions(qs.questions);
      setQMeta({
        total: qs.total,
        page: qs.page,
        limit: qs.limit,
        totalPages: qs.totalPages,
      });
      setExams(ex.exams);
      if (Array.isArray(ex.categories)) {
        setExamCategories(ex.categories);
      }
      if (Array.isArray(ex.tags)) {
        setExamTags(ex.tags);
      }
      setRushCfg(rs.settings);
      setMonthlyPriceInput(
        String(normalizeMonthlyPriceEgp(rs.settings?.monthlyPriceEgp))
      );
      setStudentTimeoutInput(String(rs.settings?.studentIdleTimeoutMinutes ?? 30));
      setAdminTimeoutInput(String(rs.settings?.adminIdleTimeoutMinutes ?? 15));
      setWarningSecondsInput(String(rs.settings?.idleWarningSeconds ?? 60));
      setReferralDaysInput(String(rs.settings?.referralRewardDays ?? 3));
      setReferralQuestionsInput(String(rs.settings?.referralRequiredQuestions ?? 25));
      setUsersList(us.users);
      setBannedList(us.bannedAccounts || []);
      setReports(rp.reports);
      setDiscountCodesList(dc.discountCodes || []);
      setSecurityLogs(sec.logs || []);
      setAdminPayments(pay.payments || []);
      if (ags) {
        setGateStatus(ags);
      }
      if (cur.domains.length > 0 && newTopicDomainId === 0) {
        setNewTopicDomainId(cur.domains[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console.');
    }
  }, [
    apiFetch,
    newTopicDomainId,
    profile?.role,
    securityStatus.requiresAdminGate,
    securityStatus.requiresTwoFactor,
  ]);

  useEffect(() => {
    loadAllAdmin();
  }, [loadAllAdmin]);

  const didMountSearchRef = useRef(false);
  useEffect(() => {
    if (!didMountSearchRef.current) {
      didMountSearchRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      loadQuestionsPage(1, qSearch);
    }, 250);
    return () => clearTimeout(timer);
  }, [loadQuestionsPage, qSearch, qQuality]);

  const filteredQuestions = questions;

  const selectedQSet = new Set(selectedQIds);
  const allFilteredSelected =
    filteredQuestions.length > 0 && filteredQuestions.every((q) => selectedQSet.has(q.id));
  const someFilteredSelected =
    filteredQuestions.some((q) => selectedQSet.has(q.id)) && !allFilteredSelected;

  useEffect(() => {
    if (selectAllQRef.current) {
      selectAllQRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  useEffect(() => {
    if (selectedAllMatching) return;
    const validIds = new Set(questions.map((q) => q.id));
    setSelectedQIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [questions, selectedAllMatching]);

  if (!profile || profile.role !== 'admin') {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-8">
        <ShieldCheck className="h-10 w-10 text-rose-500 mx-auto mb-3" />
        <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
          {profile
            ? 'Your account does not have admin privileges.'
            : 'Sign in with an administrator account to open this page.'}
        </p>
        {!profile && (
          <button
            type="button"
            onClick={() => openAuthModal('signin')}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Sign in
          </button>
        )}
      </div>
    );
  }

  if (securityStatus.requiresTwoFactor || securityStatus.requiresAdminGate) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-8">
        <Lock className="h-10 w-10 text-amber-500 mx-auto mb-3" />
        <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
          Administrator Session Locked
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
          Complete the administrator security verification prompt to begin your admin session.
        </p>
      </div>
    );
  }

  const openNewQuestion = () => {
    const firstSubj = curriculum?.subjects[0]?.id || 1;
    const firstDom = curriculum?.domains.find((d) => d.subjectId === firstSubj)?.id || 1;
    const firstTop = curriculum?.topics.find((t) => t.domainId === firstDom)?.id || 1;
    const inWaitingTab = tab === 'waiting-approval';
    setQuestionModalState({
      questionId: null,
      initialQuestion: {
        code: `SATLY-${Date.now().toString().slice(-5)}`,
        subjectId: firstSubj,
        domainId: firstDom,
        topicId: firstTop,
        difficulty: 'medium',
        passageText: '',
        promptText: '',
        diagramUrl: '',
        correctChoice: 'A',
        explanation: '',
        approvalStatus: inWaitingTab ? QUESTION_APPROVAL_WAITING : QUESTION_APPROVAL_APPROVED,
        isPublished: !inWaitingTab,
        isPremium: false,
      },
    });
  };

  const openEditQuestion = (qOrId: AdminQuestion | number) => {
    if (typeof qOrId === 'number') {
      setQuestionModalState({ questionId: qOrId, initialQuestion: null });
    } else {
      setQuestionModalState({ questionId: qOrId.id, initialQuestion: qOrId });
    }
  };

  const handleQuestionModalSaved = async (saved: EditableAdminQuestion) => {
    invalidateDesmosGuideCache(saved.id);
    const wasUpdate = Boolean(questionModalState?.questionId);
    const activeTabApproval: QuestionApprovalStatus =
      tab === 'waiting-approval' ? QUESTION_APPROVAL_WAITING : QUESTION_APPROVAL_APPROVED;
    const savedApproval: QuestionApprovalStatus =
      saved.approvalStatus === QUESTION_APPROVAL_WAITING
        ? QUESTION_APPROVAL_WAITING
        : QUESTION_APPROVAL_APPROVED;
    const belongsInActiveList =
      (tab !== 'questions' && tab !== 'waiting-approval') ||
      savedApproval === activeTabApproval;

    setQuestions((prev) => {
      if (!belongsInActiveList) {
        return prev.filter((item) => item.id !== saved.id);
      }
      const exists = prev.some((item) => item.id === saved.id);
      if (exists) {
        return prev.map((item) => (item.id === saved.id ? saved : item));
      }
      return [saved, ...prev];
    });
    setExamModulesById((prev) => {
      const next: Record<number, AdminExamModuleQuestions[]> = {};
      for (const [examIdKey, mods] of Object.entries(prev)) {
        next[Number(examIdKey)] = mods.map((m) => ({
          ...m,
          questions: m.questions.map((eq) =>
            eq.id === saved.id
              ? {
                  ...eq,
                  code: saved.code,
                  subjectName: saved.subjectName,
                  domainName: saved.domainName,
                  topicName: saved.topicName,
                  difficulty: saved.difficulty,
                  promptText: saved.promptText,
                  isPublished: saved.isPublished,
                  isPremium: saved.isPremium,
                }
              : eq
          ),
        }));
      }
      return next;
    });
    setQuestionModalState(null);
    showNotice(wasUpdate ? 'Question updated.' : 'Question created.');
    await loadAllAdmin();
  };

  const toggleExamQuestions = async (examId: number) => {
    const isExpanded = expandedExamIds.includes(examId);
    if (isExpanded) {
      setExpandedExamIds((prev) => prev.filter((id) => id !== examId));
      return;
    }
    setExpandedExamIds((prev) => [...prev, examId]);
    if (examModulesById[examId]) return;

    setLoadingExamIds((prev) => ({ ...prev, [examId]: true }));
    setExamQuestionsErrById((prev) => ({ ...prev, [examId]: null }));
    try {
      const res = await apiFetch<{ modules: AdminExamModuleQuestions[] }>(
        `/api/admin/exams/${examId}/questions`
      );
      setExamModulesById((prev) => ({ ...prev, [examId]: res.modules }));
    } catch (err) {
      setExamQuestionsErrById((prev) => ({
        ...prev,
        [examId]: err instanceof Error ? err.message : 'Failed to load quiz questions.',
      }));
    } finally {
      setLoadingExamIds((prev) => ({ ...prev, [examId]: false }));
    }
  };

  const EXAM_TEMPLATE_COLUMNS = [
    'index', 'code', 'module', 'subjectSlug', 'domainSlug', 'topicSlug', 'difficulty', 'questionType',
    'passageText', 'promptText', 'choiceA', 'choiceB', 'choiceC', 'choiceD', 'correctChoice',
    'acceptedAnswers', 'explanation', 'hint', 'hintA', 'hintB', 'hintC', 'hintD', 'isPublished', 'approvalStatus', 'isPremium',
    'subtopic', 'diagramUrl', 'desmosImageUrl', 'desmosGuideText', 'sourceInfo',
  ];
  const EXAM_TEMPLATE_SAMPLE_ROWS: Array<Record<string, unknown>> = [
    {
      index: 0, code: 'RW-M1-001', module: '1', subjectSlug: 'reading-writing', domainSlug: 'craft-and-structure',
      topicSlug: 'words-in-context', difficulty: 'easy', questionType: 'multiple-choice',
      passageText: 'Short passage text.', promptText: 'Which choice completes the text with the most logical and precise word or phrase?',
      choiceA: 'obstacle', choiceB: 'indicator', choiceC: 'imitation', choiceD: 'origin', correctChoice: 'B',
      acceptedAnswers: '', explanation: 'Why B is correct.', hint: '', hintA: 'Hint shown if A is picked.', hintB: '', hintC: '', hintD: '',
      isPublished: false, approvalStatus: 'approved', isPremium: false, subtopic: 'RW Module 1', diagramUrl: '', sourceInfo: 'SatlyPrep Original',
    },
    {
      index: 1, code: 'M-M2-002', module: '2-harder', subjectSlug: 'math', domainSlug: 'algebra',
      topicSlug: 'linear-functions', difficulty: 'hard', questionType: 'student-produced-response',
      passageText: '', promptText: 'If 2x = 1, what is the value of x?', choiceA: '', choiceB: '', choiceC: '', choiceD: '',
      correctChoice: '', acceptedAnswers: '1/2|0.5', explanation: 'Divide both sides by 2, so x = 1/2.',
      hint: 'Divide both sides of the equation by the coefficient of x.',
      hintA: '', hintB: '', hintC: '', hintD: '', isPublished: false, approvalStatus: 'approved', isPremium: false,
      subtopic: 'Math Module 2 (Harder)', diagramUrl: '', sourceInfo: 'SatlyPrep Original',
    },
  ];

  const downloadExamTemplate = (format: 'csv' | 'json') => {
    const body =
      format === 'csv'
        ? Papa.unparse({
            fields: EXAM_TEMPLATE_COLUMNS,
            data: EXAM_TEMPLATE_SAMPLE_ROWS.map((r) => EXAM_TEMPLATE_COLUMNS.map((c) => r[c] ?? '')),
          })
        : JSON.stringify(
            {
              exam: {
                title: 'SatlyPrep Practice Test 3',
                description: 'Full-length adaptive practice test.',
                isPremium: false,
              },
              questions: EXAM_TEMPLATE_SAMPLE_ROWS,
            },
            null,
            2
          );
    const blob = new Blob([body], {
      type: format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `satlyprep_full_test_template.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExamImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExamImportReport(null);
    setError(null);
    setExamImportFileName(file.name);
    const applyRows = (rows: Array<Record<string, unknown>>, meta?: Record<string, unknown>) => {
      setExamImportRows(rows);
      const metaTitle = typeof meta?.title === 'string' ? meta.title : '';
      const metaDesc = typeof meta?.description === 'string' ? meta.description : '';
      const fallbackTitle = file.name.replace(/\.(json|csv)$/i, '').replace(/[_-]+/g, ' ').trim();
      setExamImportTitle((prev) => prev || metaTitle || fallbackTitle);
      setExamImportDesc((prev) => prev || metaDesc || 'Full-length adaptive Digital SAT-format practice test.');
      if (typeof meta?.isPremium === 'boolean') setExamImportPremium(meta.isPremium);
    };
    if (/\.json$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (Array.isArray(parsed)) {
            applyRows(parsed);
          } else if (parsed && Array.isArray(parsed.questions)) {
            applyRows(parsed.questions, { ...(parsed.exam || {}), ...parsed });
          } else {
            setError('The JSON file must be a list of questions, or an object with a "questions" list.');
          }
        } catch {
          setError('That file is not valid JSON.');
        }
      };
      reader.readAsText(file);
    } else {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => applyRows(results.data as Array<Record<string, unknown>>),
        error: (err) => setError(err.message),
      });
    }
  };

  const submitExamImport = async (dryRun: boolean) => {
    if (examImportRows.length === 0) return;
    setExamImportBusy(true);
    setError(null);
    setExamImportProgress({
      percent: 12,
      label: dryRun
        ? `Checking ${examImportRows.length} test questions...`
        : `Importing ${examImportRows.length} test questions...`,
    });
    const timer = window.setInterval(() => {
      setExamImportProgress((prev) =>
        prev && prev.percent < 86
          ? { ...prev, percent: Math.min(86, prev.percent + (prev.percent < 55 ? 9 : 4)) }
          : prev
      );
    }, 220);
    try {
      const payload = {
        title: examImportTitle.trim(),
        description: examImportDesc.trim(),
        category: examImportCategory,
        tags: examImportTags,
        isPremium: examImportPremium,
        isPublished: examImportPublish,
        codePrefix: examImportPrefix.trim() || undefined,
        questions: examImportRows,
      };
      const url = dryRun ? '/api/admin/exams/import-preview' : '/api/admin/exams/import';
      const res = await apiFetch<NonNullable<typeof examImportReport>>(url, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      window.clearInterval(timer);
      setExamImportReport({ ...res, imported: !dryRun });
      if (!examImportPrefix.trim()) setExamImportPrefix(res.codePrefix);
      if (!dryRun) {
        setExamImportProgress({ percent: 94, label: 'Refreshing tests & question bank...' });
        showNotice(
          res.published
            ? `Imported "${payload.title}" and published it.`
            : `Imported "${payload.title}" (unpublished — review it, then click Publish).`
        );
        setExamImportRows([]);
        setExamImportFileName('');
        setExamImportTitle('');
        setExamImportDesc('');
        setExamImportTags([]);
        setExamImportPrefix('');
        await loadAllAdmin();
      }
      setExamImportProgress({ percent: 100, label: dryRun ? 'Check complete' : 'Import complete' });
    } catch (err) {
      window.clearInterval(timer);
      const e = err as Error & { status?: number };
      setError(e.message || 'Import failed.');
      // A rejected import returns 400 with the problem list; re-run the check to show it.
      if (!dryRun && e.status === 400) {
        try {
          const report = await apiFetch<NonNullable<typeof examImportReport>>(
            '/api/admin/exams/import-preview',
            {
              method: 'POST',
              body: JSON.stringify({
                title: examImportTitle.trim(),
                description: examImportDesc.trim(),
                codePrefix: examImportPrefix.trim() || undefined,
                questions: examImportRows,
              }),
            }
          );
          setExamImportReport(report);
        } catch {
          // the error message above is enough
        }
      }
    } finally {
      window.clearInterval(timer);
      setExamImportBusy(false);
      setExamImportProgress(null);
    }
  };

  const deleteExam = async (ex: AdminExam) => {
    if (!window.confirm(`Delete the full-length test "${ex.title}"? Its questions stay in the Question Bank.`)) {
      return;
    }
    setDeletingExamId(ex.id);
    setError(null);
    try {
      let res: { attemptsDeleted: number };
      try {
        res = await apiFetch(`/api/admin/exams/${ex.id}`, { method: 'DELETE', body: JSON.stringify({}) });
      } catch (err) {
        const e = err as Error & { code?: string };
        if (e.code !== 'EXAM_HAS_ATTEMPTS') throw err;
        const typed = window.prompt(
          `${e.message}\n\nThis permanently deletes those students' attempts and scores for this test. Type the exact test title to delete it:`
        );
        if (typed === null) return;
        res = await apiFetch(`/api/admin/exams/${ex.id}`, {
          method: 'DELETE',
          body: JSON.stringify({ confirmTitle: typed }),
        });
      }
      showNotice(
        `Deleted "${ex.title}"${res.attemptsDeleted ? ` and ${res.attemptsDeleted} attempt(s)` : ''}.`
      );
      setExpandedExamIds((prev) => prev.filter((id) => id !== ex.id));
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete the test.');
    } finally {
      setDeletingExamId(null);
    }
  };

  const handleAddExamCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    setCategoryBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ categories: string[] }>('/api/admin/exam-categories', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setExamCategories(res.categories);
      setNewCategoryInput('');
      showNotice(`Added test category "${trimmed}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add category.');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleSaveRenameCategory = async (oldName: string) => {
    const nextName = editingCategoryValue.trim();
    if (!nextName) return;
    if (nextName === oldName) {
      setEditingCategoryName(null);
      return;
    }
    setCategoryBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ categories: string[] }>('/api/admin/exam-categories', {
        method: 'PATCH',
        body: JSON.stringify({ oldName, newName: nextName }),
      });
      setExamCategories(res.categories);
      setEditingCategoryName(null);
      showNotice(`Renamed category "${oldName}" to "${nextName}".`);
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename category.');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleRemoveExamCategory = async (name: string) => {
    if (!window.confirm(`Remove category "${name}"? Any tests in it will be reassigned.`)) {
      return;
    }
    setCategoryBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ categories: string[]; fallbackCategory: string }>(
        '/api/admin/exam-categories',
        {
          method: 'DELETE',
          body: JSON.stringify({ name }),
        }
      );
      setExamCategories(res.categories);
      if (editingCategoryName === name) setEditingCategoryName(null);
      showNotice(`Removed category "${name}".`);
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove category.');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleSaveCategoryOrder = async (nextOrder: string[], noticeMsg: string) => {
    setCategoryBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ categories: string[] }>('/api/admin/exam-categories', {
        method: 'PATCH',
        body: JSON.stringify({ categories: nextOrder }),
      });
      setExamCategories(res.categories);
      showNotice(noticeMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update category order.');
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleMoveExamCategory = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (categoryBusy || target < 0 || target >= examCategories.length) return;
    const next = [...examCategories];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    void handleSaveCategoryOrder(next, `Moved category "${moved}" to position #${target + 1}.`);
  };

  const handleSortCategoriesByYearDesc = () => {
    if (categoryBusy) return;
    const next = sortExamCategoriesDesc(examCategories);
    void handleSaveCategoryOrder(next, 'Sorted categories by year (high to low).');
  };

  const handleAddExamTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTagInput.trim();
    if (!trimmed) return;
    setTagBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ tags: string[] }>('/api/admin/exam-tags', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setExamTags(res.tags);
      setNewTagInput('');
      showNotice(`Added test tag "${trimmed}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add tag.');
    } finally {
      setTagBusy(false);
    }
  };

  const handleSaveRenameTag = async (oldName: string) => {
    const nextName = editingTagValue.trim();
    if (!nextName) return;
    if (nextName === oldName) {
      setEditingTagName(null);
      return;
    }
    setTagBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ tags: string[] }>('/api/admin/exam-tags', {
        method: 'PATCH',
        body: JSON.stringify({ oldName, newName: nextName }),
      });
      setExamTags(res.tags);
      setEditingTagName(null);
      showNotice(`Renamed tag "${oldName}" to "${nextName}".`);
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename tag.');
    } finally {
      setTagBusy(false);
    }
  };

  const handleRemoveExamTag = async (name: string) => {
    if (!window.confirm(`Remove tag "${name}"? It will be unassigned from all quizzes.`)) {
      return;
    }
    setTagBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ tags: string[] }>('/api/admin/exam-tags', {
        method: 'DELETE',
        body: JSON.stringify({ name }),
      });
      setExamTags(res.tags);
      if (editingTagName === name) setEditingTagName(null);
      setNewExamTags((prev) => prev.filter((t) => t.toLowerCase() !== name.toLowerCase()));
      setExamImportTags((prev) => prev.filter((t) => t.toLowerCase() !== name.toLowerCase()));
      showNotice(`Removed tag "${name}".`);
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove tag.');
    } finally {
      setTagBusy(false);
    }
  };

  const toggleExamTagAssignment = async (ex: AdminExam, tag: string) => {
    const current = sanitizeExamTags(ex.tags, examTags);
    const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
    const nextTags = exists
      ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...current, tag];
    setUpdatingExamTagsId(ex.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/exams/${ex.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ tags: nextTags }),
      });
      setExams((prev) =>
        prev.map((item) => (item.id === ex.id ? { ...item, tags: nextTags } : item))
      );
      showNotice(
        exists ? `Removed tag "${tag}" from "${ex.title}".` : `Assigned tag "${tag}" to "${ex.title}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update quiz tags.');
    } finally {
      setUpdatingExamTagsId(null);
    }
  };

  const moveExamToIndex = async (fromIndex: number, toIndex: number) => {
    if (
      reorderingExams ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= exams.length ||
      toIndex >= exams.length
    ) {
      return;
    }
    const previous = exams;
    const next = [...exams];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setExams(next);
    setReorderingExams(true);
    setError(null);
    try {
      await apiFetch('/api/admin/exams/reorder', {
        method: 'PATCH',
        body: JSON.stringify({ examIds: next.map((item) => item.id) }),
      });
      showNotice(`Moved "${moved.title}" to position #${toIndex + 1}.`);
    } catch (err) {
      setExams(previous);
      setError(err instanceof Error ? err.message : 'Failed to update test order.');
    } finally {
      setReorderingExams(false);
    }
  };

  const handleSortExamsByYearDesc = async () => {
    if (reorderingExams || exams.length < 2) return;
    const previous = exams;
    const next = sortExamsByYearDesc(exams, examCategories);
    setExams(next);
    setReorderingExams(true);
    setError(null);
    try {
      await apiFetch('/api/admin/exams/reorder', {
        method: 'PATCH',
        body: JSON.stringify({ examIds: next.map((item) => item.id) }),
      });
      showNotice('Sorted tests by year (high to low).');
    } catch (err) {
      setExams(previous);
      setError(err instanceof Error ? err.message : 'Failed to sort tests by year.');
    } finally {
      setReorderingExams(false);
    }
  };

  const exportExamCsv = async (ex: AdminExam) => {
    setExportingExamId(ex.id);
    setError(null);
    try {
      const res = await apiFetch<{ csv: string; count: number; filename: string }>(
        `/api/admin/exams/${ex.id}/export`
      );
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `satlyprep_test_${ex.id}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showNotice(`Exported ${res.count} questions from "${ex.title}" to CSV.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export test CSV.');
    } finally {
      setExportingExamId(null);
    }
  };

  const deleteQuestion = async (id: number) => {
    try {
      await apiFetch(`/api/admin/questions/${id}`, { method: 'DELETE' });
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      setSelectedQIds((prev) => prev.filter((qId) => qId !== id));
      showNotice('Question deleted.');
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete question.');
    }
  };

  const approveQuestion = async (q: AdminQuestion, publish = true) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/questions/${q.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          approvalStatus: QUESTION_APPROVAL_APPROVED,
          isPublished: publish,
        }),
      });
      setQuestions((prev) => prev.filter((item) => item.id !== q.id));
      setSelectedQIds((prev) => prev.filter((qId) => qId !== q.id));
      showNotice(
        publish
          ? `${q.code} approved and published to Question Bank.`
          : `${q.code} approved as Draft.`
      );
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve question.');
    }
  };

  const bulkSetApprovalStatus = async (
    targetStatus: QuestionApprovalStatus,
    publish?: boolean
  ) => {
    if (selectedQIds.length === 0) return;
    setBulkApproving(true);
    setError(null);
    try {
      const res = await apiFetch<{ updatedCount: number; updatedIds: number[] }>(
        '/api/admin/questions/bulk-approval',
        {
          method: 'POST',
          body: JSON.stringify({
            ids: selectedQIds,
            approvalStatus: targetStatus,
            ...(publish !== undefined ? { publish } : {}),
          }),
        }
      );
      const movedSet = new Set(res.updatedIds || selectedQIds);
      setQuestions((prev) => prev.filter((q) => !movedSet.has(q.id)));
      setSelectedQIds([]);
      setSelectedAllMatching(false);
      setConfirmBulkDelete(false);
      setLastClickedQId(null);
      showNotice(
        targetStatus === QUESTION_APPROVAL_APPROVED
          ? `Approved ${res.updatedCount} question${res.updatedCount === 1 ? '' : 's'}${publish ? ' and published to Question Bank' : ' as Draft'}.`
          : `Moved ${res.updatedCount} question${res.updatedCount === 1 ? '' : 's'} to Waiting for Approval.`
      );
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update approval status.');
    } finally {
      setBulkApproving(false);
    }
  };

  const bulkDeleteSelectedQuestions = async () => {
    if (selectedQIds.length === 0) return;
    setBulkDeleting(true);
    setError(null);
    try {
      const res = await apiFetch<{ deletedCount: number; deletedIds: number[] }>(
        '/api/admin/questions/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedQIds }),
        }
      );
      const removedSet = new Set(res.deletedIds || selectedQIds);
      setQuestions((prev) => prev.filter((q) => !removedSet.has(q.id)));
      setSelectedQIds([]);
      setSelectedAllMatching(false);
      setConfirmBulkDelete(false);
      setLastClickedQId(null);
      showNotice(
        `Deleted ${res.deletedCount} question${res.deletedCount === 1 ? '' : 's'}.`
      );
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete selected questions.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleLockAdminSession = async () => {
    setLockingSession(true);
    setError(null);
    try {
      await lockAdminSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to lock admin session.');
    } finally {
      setLockingSession(false);
    }
  };

  const handleChangeAdminGateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateChanging(true);
    setGateStatusMsg(null);
    setError(null);
    try {
      await apiFetch<{
        changed: boolean;
        updatedAt: string;
      }>('/api/auth/admin-gate/change-code', {
        method: 'POST',
        body: JSON.stringify({
          currentCode: gateCurrentCode.trim(),
          newCode: gateNewCode.trim(),
        }),
      });
      setGateCurrentCode('');
      setGateNewCode('');
      setGateStatusMsg(
        'Access code updated. Other active administrator sessions now require re-verification.'
      );
      showNotice('Administrator access code updated.');
      await loadAllAdmin();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update administrator access code.'
      );
    } finally {
      setGateChanging(false);
    }
  };

  const handleSaveReferralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const days = Math.round(Number(referralDaysInput));
    const minQuestions = Math.round(Number(referralQuestionsInput));

    if (!Number.isFinite(days) || days < 1 || days > 90) {
      setError('Referral reward days must be between 1 and 90.');
      return;
    }
    if (!Number.isFinite(minQuestions) || minQuestions < 0 || minQuestions > 500) {
      setError('Minimum solved questions must be between 0 and 500.');
      return;
    }

    setReferralSaving(true);
    try {
      const res = await apiFetch<{ settings: typeof rushCfg }>('/api/admin/rush-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          referralRewardDays: days,
          referralRequiredQuestions: minQuestions,
        }),
      });
      if (res.settings) {
        setRushCfg(res.settings);
        setReferralDaysInput(String(res.settings.referralRewardDays ?? days));
        setReferralQuestionsInput(String(res.settings.referralRequiredQuestions ?? minQuestions));
      }
      showNotice('Referral reward settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save referral settings.');
    } finally {
      setReferralSaving(false);
    }
  };

  const handleSaveSessionTimeouts = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const studentMins = Math.round(Number(studentTimeoutInput));
    const adminMins = Math.round(Number(adminTimeoutInput));
    const warnSecs = Math.round(Number(warningSecondsInput));

    if (!Number.isFinite(studentMins) || studentMins < 2 || studentMins > 240) {
      setError('Student inactivity timeout must be between 2 and 240 minutes.');
      return;
    }
    if (!Number.isFinite(adminMins) || adminMins < 2 || adminMins > 240) {
      setError('Administrator inactivity timeout must be between 2 and 240 minutes.');
      return;
    }
    if (!Number.isFinite(warnSecs) || warnSecs < 15 || warnSecs > 180) {
      setError('Warning countdown must be between 15 and 180 seconds.');
      return;
    }

    setTimeoutSaving(true);
    try {
      const res = await apiFetch<{ settings: typeof rushCfg }>('/api/admin/rush-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          studentIdleTimeoutMinutes: studentMins,
          adminIdleTimeoutMinutes: adminMins,
          idleWarningSeconds: warnSecs,
        }),
      });
      if (res.settings) {
        setRushCfg(res.settings);
        setStudentTimeoutInput(String(res.settings.studentIdleTimeoutMinutes ?? studentMins));
        setAdminTimeoutInput(String(res.settings.adminIdleTimeoutMinutes ?? adminMins));
        setWarningSecondsInput(String(res.settings.idleWarningSeconds ?? warnSecs));
      }
      await refreshAccount();
      showNotice('Session timeout settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save session timeout settings.');
    } finally {
      setTimeoutSaving(false);
    }
  };

  const normalizeImportRow = (rawRow: Record<string, unknown>): Record<string, unknown> => {
    const row = { ...rawRow };
    const pubRaw = String(row.isPublished ?? '').trim().toLowerCase();
    const waitBoolRaw = String(row.waitingForApproval ?? '').trim().toLowerCase();
    const waitFlag =
      row.waitingForApproval === true ||
      ['true', '1', 'yes', 'waiting', 'pending'].includes(waitBoolRaw);
    const rawApproval = row.approvalStatus;
    const approvalStatus: QuestionApprovalStatus = waitFlag
      ? QUESTION_APPROVAL_WAITING
      : normalizeApprovalStatus(rawApproval, QUESTION_APPROVAL_APPROVED);

    const parsedPublished =
      pubRaw === ''
        ? row.isPublished === undefined
          ? true
          : Boolean(row.isPublished)
        : pubRaw !== 'false' && pubRaw !== '0';

    const out: Record<string, unknown> = {
      ...row,
      approvalStatus,
      isPublished: approvalStatus === QUESTION_APPROVAL_WAITING ? false : parsedPublished,
    };
    delete out.waitingForApproval;

    if (typeof row.isPremium === 'string' && row.isPremium.trim() !== '') {
      out.isPremium = row.isPremium.trim().toLowerCase() === 'true';
    } else if (typeof row.isPremium === 'boolean') {
      out.isPremium = row.isPremium;
    } else {
      delete out.isPremium;
    }
    const typeRaw = String(row.questionType ?? '').trim().toLowerCase();
    if (!typeRaw) {
      delete out.questionType;
    } else if (
      ['spr', 'grid-in', 'grid_in', 'student-produced-response', 'student_produced_response'].includes(typeRaw)
    ) {
      out.questionType = 'student_produced_response';
    } else if (['multiple_choice', 'multiple-choice', 'mcq'].includes(typeRaw)) {
      out.questionType = 'multiple_choice';
    } else {
      out.questionType = typeRaw;
    }
    if (!String(row.acceptedAnswers ?? '').trim()) {
      delete out.acceptedAnswers;
    }
    const sprHintRaw = row.hint ?? row.sprHint ?? row.spr_hint;
    if (sprHintRaw !== undefined) {
      out.hint = String(sprHintRaw).trim();
    }
    delete out.sprHint;
    delete out.spr_hint;
    if (row.desmos_image_url !== undefined && row.desmosImageUrl === undefined) {
      out.desmosImageUrl = String(row.desmos_image_url ?? '').trim();
    }
    delete out.desmos_image_url;
    if (row.skill_tag !== undefined && row.skillTag === undefined) out.skillTag = row.skill_tag;
    if (row.expected_time_sec !== undefined && row.expectedTimeSec === undefined) {
      out.expectedTimeSec = row.expected_time_sec;
    }
    delete out.skill_tag;
    delete out.expected_time_sec;
    const guideTypeRaw = String(row.desmosGuideMediaType ?? '').trim().toLowerCase();
    if (!guideTypeRaw) {
      delete out.desmosGuideMediaType;
    } else if (guideTypeRaw === 'photo' || guideTypeRaw === 'image') {
      out.desmosGuideMediaType = 'image';
    } else if (guideTypeRaw === 'video') {
      out.desmosGuideMediaType = 'video';
    }
    return out;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);
    setImportConflictPreview(null);
    setConflictDecisions({});
    setImportProgress(null);
    setImportAsWaitingApproval(false);
    setError(null);
    if (file.name.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const rawList: Record<string, unknown>[] = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.questions)
            ? parsed.questions
            : Array.isArray(parsed?.data)
            ? parsed.data
            : [];
          if (rawList.length === 0) {
            setError('JSON file contains no valid question array (expected an array or { questions: [...] }).');
            setImportRows([]);
            return;
          }
          setImportRows(rawList.map((item) => normalizeImportRow(item)));
        } catch {
          setError('Invalid JSON file format.');
        }
      };
      reader.readAsText(file);
    } else {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const normalized = (results.data as Array<Record<string, unknown>>).map((row) =>
            normalizeImportRow(row)
          );
          setImportRows(normalized);
        },
        error: (err) => setError(err.message),
      });
    }
  };

  const downloadCsvTemplate = () => {
    const sampleSlug = curriculum?.topics[0]?.slug || 'words-in-context';
    const sampleDom = curriculum?.domains[0]?.slug || 'craft-and-structure';
    const csv = [
      'code,subjectSlug,domainSlug,topicSlug,difficulty,passageText,promptText,choiceA,choiceB,choiceC,choiceD,correctChoice,explanation,hintA,hintB,hintC,hintD,isPublished,approvalStatus,questionType,acceptedAnswers,hint,diagramUrl,desmosImageUrl,desmosGuideText',
      `RW-SAMPLE-01,reading-writing,${sampleDom},${sampleSlug},medium,"Short reading passage text.","Which choice completes the text?","option A","option B","option C","option D",A,"Explanation for why A is correct.",,"Hint if student selects B","Hint if student selects C","Hint if student selects D",true,approved,multiple_choice,,,,,`,
      `RW-WAIT-SAMPLE-01,reading-writing,${sampleDom},${sampleSlug},medium,"Draft reading passage text.","Which choice best fits the draft question?","option A","option B","option C","option D",B,"Explanation for why B is correct.","Hint if student selects A",,"Hint if student selects C","Hint if student selects D",false,waiting_for_approval,multiple_choice,,,,,`,
      `M-SPR-SAMPLE-01,math,<math-domain-slug>,<math-topic-slug>,medium,,"If 2x = 1, what is the value of x?",,,,,,"Divide both sides of 2x = 1 by 2 to get x = 1/2.",,,,,true,approved,student_produced_response,"1/2|0.5","Divide both sides by the coefficient of x.",,,`,
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'satlyprep_question_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportAllQuestionsCsv = async (approvalScope: 'all' | QuestionApprovalStatus = 'all') => {
    setExportingQuestionsCsv(true);
    setError(null);
    try {
      const qsParam = approvalScope !== 'all' ? `?approvalStatus=${approvalScope}` : '';
      const res = await apiFetch<{ csv: string; count: number; filename: string }>(
        `/api/admin/questions/export${qsParam}`
      );
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'satlyprep_all_questions.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showNotice(
        `Exported ${res.count} question${res.count === 1 ? '' : 's'} to CSV.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export questions CSV.');
    } finally {
      setExportingQuestionsCsv(false);
    }
  };

  /** Bulk export of the currently selected questions (ids sent in the body, not the URL). */
  const exportSelectedQuestionsCsv = async (approvalScope: QuestionApprovalStatus) => {
    if (selectedQIds.length === 0) return;
    setExportingQuestionsCsv(true);
    setError(null);
    try {
      const res = await apiFetch<{ csv: string; count: number; filename: string }>(
        '/api/admin/questions/export',
        {
          method: 'POST',
          body: JSON.stringify({ approvalStatus: approvalScope, ids: selectedQIds }),
        }
      );
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'satlyprep_selected_questions.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showNotice(`Exported ${res.count} selected question${res.count === 1 ? '' : 's'} to CSV.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export selected questions.');
    } finally {
      setExportingQuestionsCsv(false);
    }
  };

  const getEffectiveImportRows = (limit?: number): Array<Record<string, unknown>> => {
    const slice = typeof limit === 'number' ? importRows.slice(0, limit) : importRows;
    return importAsWaitingApproval
      ? slice.map((row) => ({
          ...row,
          approvalStatus: QUESTION_APPROVAL_WAITING,
          isPublished: false,
        }))
      : slice;
  };

  type ImportPreviewPayload = NonNullable<typeof importConflictPreview>;

  const submitBulkImport = async (
    decisions: Record<string, 'edit' | 'skip'>,
    previewOverride?: ImportPreviewPayload | null,
    effectiveRowsOverride?: Array<Record<string, unknown>>
  ) => {
    const effectiveRows = effectiveRowsOverride ?? getEffectiveImportRows();
    if (effectiveRows.length === 0) return;

    const preview = previewOverride ?? importConflictPreview;
    const unchangedCount = preview?.unchangedCount ?? 0;
    const unchangedSet = new Set(preview?.unchangedRowNumbers ?? []);
    const userSkippedDups = (preview?.duplicates ?? []).filter(
      (d) => decisions[d.code] !== 'edit'
    );
    const userSkipSet = new Set(userSkippedDups.map((d) => d.row));
    const errorSet = new Set((preview?.errors ?? []).map((e) => e.row));

    const rowsToSendWithOrigin = preview
      ? effectiveRows
          .map((row, idx) => ({ row, originalRow: idx + 1 }))
          .filter(
            ({ originalRow }) =>
              !unchangedSet.has(originalRow) &&
              !userSkipSet.has(originalRow) &&
              !errorSet.has(originalRow)
          )
      : effectiveRows.map((row, idx) => ({ row, originalRow: idx + 1 }));

    const preSkippedCount = unchangedCount + userSkippedDups.length;
    const preSkippedList = userSkippedDups.map((d) => ({ row: d.row, code: d.code }));

    setImportSubmitting(true);
    setError(null);
    let totalImported = 0;
    let totalUpdated = 0;
    let totalBatchSkipped = 0;
    const mergedUpdated: NonNullable<typeof importResult>['updatedQuestions'] = [];
    const mergedSkipped: NonNullable<typeof importResult>['skippedQuestions'] = [...preSkippedList];
    const mergedErrors: NonNullable<typeof importResult>['errors'] = [...(preview?.errors ?? [])];

    try {
      if (rowsToSendWithOrigin.length === 0) {
        setImportProgress({
          phase: 'complete',
          percent: 100,
          processed: 0,
          total: 0,
          batchIndex: 0,
          totalBatches: 0,
          imported: 0,
          updated: 0,
          skipped: preSkippedCount,
          label: 'All matching questions auto-skipped',
        });
        setImportResult({
          importedCount: 0,
          updatedCount: 0,
          skippedCount: preSkippedCount,
          unchangedCount,
          updatedQuestions: [],
          skippedQuestions: preSkippedList,
          errors: preview?.errors ?? [],
        });
        setImportConflictPreview(null);
        setConflictDecisions({});
        showNotice(
          preSkippedCount > 0
            ? `Bulk import complete: skipped ${preSkippedCount} unchanged/existing question${preSkippedCount === 1 ? '' : 's'}.`
            : 'Bulk import finished with 0 changes.'
        );
        return;
      }

      const IMPORT_CHUNK_SIZE = 200;
      const chunks: Array<typeof rowsToSendWithOrigin> = [];
      for (let i = 0; i < rowsToSendWithOrigin.length; i += IMPORT_CHUNK_SIZE) {
        chunks.push(rowsToSendWithOrigin.slice(i, i + IMPORT_CHUNK_SIZE));
      }

      const totalActionable = rowsToSendWithOrigin.length;
      let processedCount = 0;

      setImportProgress({
        phase: 'importing',
        percent: 20,
        processed: 0,
        total: totalActionable,
        batchIndex: 1,
        totalBatches: chunks.length,
        imported: 0,
        updated: 0,
        skipped: preSkippedCount,
        label:
          chunks.length > 1
            ? `Importing batch 1 of ${chunks.length} (0 / ${totalActionable.toLocaleString()} questions)...`
            : `Importing ${totalActionable.toLocaleString()} question${totalActionable === 1 ? '' : 's'}...`,
      });

      for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
        const chunk = chunks[chunkIdx];
        const chunkDecisions: Record<string, 'edit' | 'skip'> = {};
        for (const entry of chunk) {
          const code = typeof entry.row.code === 'string' ? entry.row.code.trim() : '';
          if (code && decisions[code]) {
            chunkDecisions[code] = decisions[code];
          }
        }

        const res = await apiFetch<{
          importedCount: number;
          updatedCount: number;
          skippedCount: number;
          updatedQuestions: Array<{
            row: number;
            code: string;
            editedFields: string[];
            changedFields: Array<{
              field: string;
              label: string;
              before: string;
              after: string;
            }>;
          }>;
          skippedQuestions: Array<{ row: number; code: string }>;
          errors: Array<{ row: number; message: string }>;
        }>('/api/admin/questions/import', {
          method: 'POST',
          body: JSON.stringify({
            rows: chunk.map((entry) => entry.row),
            conflictDecisions: chunkDecisions,
          }),
        });

        totalImported += res.importedCount;
        totalUpdated += res.updatedCount;
        totalBatchSkipped += res.skippedCount;

        for (const uq of res.updatedQuestions) {
          mergedUpdated.push({
            ...uq,
            row: chunk[uq.row - 1]?.originalRow ?? uq.row,
          });
        }
        for (const sq of res.skippedQuestions) {
          mergedSkipped.push({
            ...sq,
            row: chunk[sq.row - 1]?.originalRow ?? sq.row,
          });
        }
        for (const er of res.errors) {
          mergedErrors.push({
            ...er,
            row: chunk[er.row - 1]?.originalRow ?? er.row,
          });
        }

        processedCount += chunk.length;
        const pct = Math.min(95, Math.round(20 + (processedCount / totalActionable) * 75));
        const nextBatch = Math.min(chunks.length, chunkIdx + 2);
        setImportProgress({
          phase: 'importing',
          percent: pct,
          processed: processedCount,
          total: totalActionable,
          batchIndex: chunkIdx + 1,
          totalBatches: chunks.length,
          imported: totalImported,
          updated: totalUpdated,
          skipped: preSkippedCount + totalBatchSkipped,
          label:
            processedCount < totalActionable
              ? `Importing batch ${nextBatch} of ${chunks.length} (${processedCount.toLocaleString()} / ${totalActionable.toLocaleString()} questions)...`
              : `Saved ${totalActionable.toLocaleString()} actionable rows...`,
        });
      }

      const totalSkippedCount = totalBatchSkipped + preSkippedCount;

      if (totalImported > 0 || totalUpdated > 0) {
        setImportProgress({
          phase: 'refreshing',
          percent: 97,
          processed: totalActionable,
          total: totalActionable,
          batchIndex: chunks.length,
          totalBatches: chunks.length,
          imported: totalImported,
          updated: totalUpdated,
          skipped: totalSkippedCount,
          label: 'Refreshing question bank...',
        });
        await loadAllAdmin();
      }

      setImportResult({
        importedCount: totalImported,
        updatedCount: totalUpdated,
        skippedCount: totalSkippedCount,
        unchangedCount,
        updatedQuestions: mergedUpdated,
        skippedQuestions: mergedSkipped,
        errors: mergedErrors,
      });
      setImportConflictPreview(null);
      setConflictDecisions({});

      const summaryParts: string[] = [];
      if (totalImported > 0) summaryParts.push(`imported ${totalImported} new`);
      if (totalUpdated > 0) summaryParts.push(`edited ${totalUpdated} existing`);
      if (totalSkippedCount > 0) summaryParts.push(`skipped ${totalSkippedCount}`);
      showNotice(
        summaryParts.length > 0
          ? `Bulk import complete: ${summaryParts.join(', ')}.`
          : 'Bulk import finished with 0 changes.'
      );
    } catch (err) {
      if (totalImported > 0 || totalUpdated > 0) {
        setImportResult({
          importedCount: totalImported,
          updatedCount: totalUpdated,
          skippedCount: totalBatchSkipped + preSkippedCount,
          unchangedCount,
          updatedQuestions: mergedUpdated,
          skippedQuestions: mergedSkipped,
          errors: mergedErrors,
        });
        await loadAllAdmin().catch(() => {});
      }
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImportSubmitting(false);
      setImportProgress(null);
    }
  };

  const runBulkImport = async () => {
    const effectiveRows = getEffectiveImportRows();
    if (effectiveRows.length === 0) return;
    setImportChecking(true);
    setError(null);
    setImportResult(null);
    setImportProgress({
      phase: 'checking',
      percent: 6,
      processed: 0,
      total: effectiveRows.length,
      batchIndex: 0,
      totalBatches: 1,
      imported: 0,
      updated: 0,
      skipped: 0,
      label: `Checking ${effectiveRows.length.toLocaleString()} rows against question bank...`,
    });
    const checkTimer = window.setInterval(() => {
      setImportProgress((prev) =>
        prev && prev.phase === 'checking' && prev.percent < 18
          ? { ...prev, percent: Math.min(18, prev.percent + 2) }
          : prev
      );
    }, 180);

    try {
      const preview = await apiFetch<ImportPreviewPayload>(
        '/api/admin/questions/import-preview',
        {
          method: 'POST',
          body: JSON.stringify({ rows: effectiveRows }),
        }
      );
      window.clearInterval(checkTimer);

      if (preview.duplicateCount > 0) {
        setImportProgress(null);
        setImportConflictPreview(preview);
        setConflictDecisions({});
        return;
      }

      await submitBulkImport({}, preview, effectiveRows);
    } catch (err) {
      window.clearInterval(checkTimer);
      setImportProgress(null);
      setError(err instanceof Error ? err.message : 'Failed to inspect import rows.');
    } finally {
      window.clearInterval(checkTimer);
      setImportChecking(false);
    }
  };

  const addTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicName.trim() || !curriculum) return;
    const dom = curriculum.domains.find((d) => d.id === Number(newTopicDomainId));
    if (!dom) return;
    try {
      await apiFetch('/api/admin/curriculum/topics', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: dom.subjectId,
          domainId: dom.id,
          name: newTopicName.trim(),
          description: '',
          sortOrder: curriculum.topics.length + 1,
        }),
      });
      setNewTopicName('');
      showNotice('Topic added to curriculum.');
      await loadAllAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create topic.');
    }
  };

  const toggleUserRole = async (u: AdminUser) => {
    const nextRole = u.role === 'admin' ? 'student' : 'admin';
    try {
      await apiFetch(`/api/admin/users/${u.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      await loadAllAdmin();
      await refreshAccount();
      showNotice(`Updated ${u.email} to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const updateUserSubscription = async (
    u: AdminUser,
    payload: {
      mode:
        | 'free'
        | 'canceled'
        | 'refunded'
        | 'expired'
        | 'premium_lifetime'
        | 'premium_timed'
        | 'trial_3d';
      durationDays?: number;
    },
    label: string
  ) => {
    try {
      await apiFetch(`/api/admin/users/${u.id}/subscription`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await loadAllAdmin();
      await refreshAccount();
      showNotice(`Updated #${u.memberNumber ?? u.id} (${u.email}) → ${label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subscription.');
    }
  };

  const refundAdminPayment = async (paymentId: number, email: string) => {
    setRefundingPaymentId(paymentId);
    setError(null);
    try {
      const res = await apiFetch<{
        payment: unknown;
        subscriptionRevoked: boolean;
        providerNote?: string | null;
      }>(`/api/admin/payments/${paymentId}/refund`, {
        method: 'POST',
      });
      await loadAllAdmin();
      await refreshAccount();
      const warningText = res?.providerNote ? `. ${res.providerNote}` : '';
      showNotice(`Payment #${paymentId} (${email || 'student'}) marked refunded & Pro revoked${warningText}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refund payment.');
    } finally {
      setRefundingPaymentId(null);
    }
  };

  const openUserCommands = (u: AdminUser) => {
    setCommandUser(u);
    setCmdDisplayName(u.displayName);
    setCmdBanReason(u.banReason ?? '');
    setCmdDeleteOnBan(false);
    setCmdDeleteConfirm('none');
    setCmdDailyQuestions(
      u.customDailyQuestionLimit !== null && u.customDailyQuestionLimit !== undefined
        ? String(u.customDailyQuestionLimit)
        : ''
    );
    setCmdDailyRush(
      u.customDailyRushLimit !== null && u.customDailyRushLimit !== undefined
        ? String(u.customDailyRushLimit)
        : ''
    );
    setCmdBookmarks(
      u.customBookmarkLimit !== null && u.customBookmarkLimit !== undefined
        ? String(u.customBookmarkLimit)
        : ''
    );
  };

  const saveGlobalQuotas = async (clearUserOverrides = false) => {
    if (!rushCfg) return;
    setGlobalQuotaBusy(true);
    setError(null);
    try {
      await apiFetch('/api/admin/rush-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          freeDailyQuestionLimit: Math.max(0, Number(rushCfg.freeDailyQuestionLimit) || 0),
          freeDailyLimit: Math.max(0, Number(rushCfg.freeDailyLimit) || 0),
          freeBookmarkLimit: Math.max(0, Number(rushCfg.freeBookmarkLimit) || 0),
          clearUserOverrides,
        }),
      });
      await loadAllAdmin();
      await refreshAccount();
      showNotice(
        clearUserOverrides
          ? 'Global free quotas saved and applied to all users (custom overrides cleared).'
          : 'Global free plan quotas updated.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update global quotas.');
    } finally {
      setGlobalQuotaBusy(false);
    }
  };

  const saveMonthlyPrice = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsedPrice = Number(monthlyPriceInput);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 100000) {
      setError('Monthly base price must be between 1 and 100,000 EGP.');
      return;
    }
    const cleanPrice = Math.round(parsedPrice);
    setPricingSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ settings: typeof rushCfg }>('/api/admin/rush-settings', {
        method: 'PATCH',
        body: JSON.stringify({ monthlyPriceEgp: cleanPrice }),
      });
      setRushCfg(res.settings);
      setMonthlyPriceInput(String(normalizeMonthlyPriceEgp(res.settings?.monthlyPriceEgp ?? cleanPrice)));
      await Promise.all([refreshAccount(), refreshPricing()]);
      showNotice(`Monthly base price updated to ${cleanPrice} EGP — all packs updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update monthly price.');
    } finally {
      setPricingSaving(false);
    }
  };

  const resetDiscountForm = () => {
    setEditingDiscountId(null);
    setDcCode('');
    setDcDescription('');
    setDcType('percent');
    setDcValue('20');
    setDcMaxDiscountEgp('');
    setDcMinOrderEgp('');
    setDcScope('all');
    setDcPlanKeys([]);
    setDcMaxUses('');
    setDcMaxUsesPerUser('1');
    setDcFirstPurchaseOnly(false);
    setDcStartsAt('');
    setDcExpiresAt('');
    setDcIsActive(true);
  };

  const generateRandomDiscountCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    setDcCode(`SATLY-${suffix}`);
  };

  const startEditDiscount = (dc: AdminDiscountCode) => {
    setEditingDiscountId(dc.id);
    setDcCode(dc.code);
    setDcDescription(dc.description || '');
    setDcType(dc.discountType === 'fixed' ? 'fixed' : 'percent');
    setDcValue(String(dc.discountValue));
    setDcMaxDiscountEgp(
      dc.maxDiscountEgp !== null && dc.maxDiscountEgp !== undefined
        ? String(dc.maxDiscountEgp)
        : ''
    );
    setDcMinOrderEgp(
      dc.minOrderEgp !== null && dc.minOrderEgp !== undefined ? String(dc.minOrderEgp) : ''
    );
    setDcScope(dc.applicableScope || 'all');
    setDcPlanKeys(Array.isArray(dc.applicablePlanKeysJson) ? dc.applicablePlanKeysJson : []);
    setDcMaxUses(dc.maxUses !== null && dc.maxUses !== undefined ? String(dc.maxUses) : '');
    setDcMaxUsesPerUser(
      dc.maxUsesPerUser !== null && dc.maxUsesPerUser !== undefined
        ? String(dc.maxUsesPerUser)
        : '0'
    );
    setDcFirstPurchaseOnly(Boolean(dc.firstPurchaseOnly));
    setDcStartsAt(toDatetimeLocalInput(dc.startsAt));
    setDcExpiresAt(toDatetimeLocalInput(dc.expiresAt));
    setDcIsActive(Boolean(dc.isActive));
  };

  const toggleDiscountPlanKey = (key: string) => {
    setDcPlanKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const saveDiscountCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeDiscountCode(dcCode);
    if (cleanCode.length < 2) {
      setError('Discount code must be at least 2 alphanumeric characters.');
      return;
    }
    const numValue = Math.round(Number(dcValue));
    if (!Number.isFinite(numValue) || numValue < 1) {
      setError('Discount value must be at least 1.');
      return;
    }
    if (dcType === 'percent' && numValue > 100) {
      setError('Percentage discount cannot exceed 100%.');
      return;
    }
    if (dcScope === 'specific' && dcPlanKeys.length === 0) {
      setError('Select at least one eligible pack or SAT exam pass for specific-plan codes.');
      return;
    }

    const maxDiscount =
      dcType === 'percent' && dcMaxDiscountEgp.trim()
        ? Math.round(Number(dcMaxDiscountEgp))
        : null;
    const minOrder = dcMinOrderEgp.trim() ? Math.round(Number(dcMinOrderEgp)) : null;
    const maxUses = dcMaxUses.trim() ? Math.round(Number(dcMaxUses)) : null;
    const maxUsesPerUser = dcMaxUsesPerUser.trim()
      ? Math.max(0, Math.round(Number(dcMaxUsesPerUser)))
      : 0;

    setDcSaving(true);
    setError(null);
    try {
      const payload = {
        code: cleanCode,
        description: dcDescription.trim(),
        discountType: dcType,
        discountValue: numValue,
        maxDiscountEgp: maxDiscount,
        minOrderEgp: minOrder,
        applicableScope: dcScope,
        applicablePlanKeysJson: dcScope === 'specific' ? dcPlanKeys : [],
        maxUses,
        maxUsesPerUser,
        firstPurchaseOnly: dcFirstPurchaseOnly,
        startsAt: dcStartsAt.trim() ? new Date(dcStartsAt).toISOString() : null,
        expiresAt: dcExpiresAt.trim() ? new Date(dcExpiresAt).toISOString() : null,
        isActive: dcIsActive,
      };

      if (editingDiscountId) {
        const res = await apiFetch<{ discountCode: AdminDiscountCode }>(
          `/api/admin/discounts/${editingDiscountId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }
        );
        setDiscountCodesList((prev) =>
          prev.map((item) => (item.id === editingDiscountId ? res.discountCode : item))
        );
        showNotice(`Updated discount code ${res.discountCode.code}.`);
      } else {
        const res = await apiFetch<{ discountCode: AdminDiscountCode }>('/api/admin/discounts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setDiscountCodesList((prev) => [res.discountCode, ...prev]);
        showNotice(`Created discount code ${res.discountCode.code}.`);
      }
      resetDiscountForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save discount code.');
    } finally {
      setDcSaving(false);
    }
  };

  const toggleDiscountActive = async (dc: AdminDiscountCode) => {
    setError(null);
    try {
      const res = await apiFetch<{ discountCode: AdminDiscountCode }>(
        `/api/admin/discounts/${dc.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isActive: !dc.isActive }),
        }
      );
      setDiscountCodesList((prev) =>
        prev.map((item) => (item.id === dc.id ? res.discountCode : item))
      );
      showNotice(
        res.discountCode.isActive
          ? `Activated ${res.discountCode.code}.`
          : `Paused ${res.discountCode.code}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update discount status.');
    }
  };

  const deleteDiscountCode = async (dc: AdminDiscountCode) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/discounts/${dc.id}`, { method: 'DELETE' });
      setDiscountCodesList((prev) => prev.filter((item) => item.id !== dc.id));
      if (editingDiscountId === dc.id) {
        resetDiscountForm();
      }
      setConfirmDeleteDiscountId(null);
      showNotice(`Deleted discount code ${dc.code}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete discount code.');
    }
  };

  const saveUserQuota = async (resetToGlobal = false) => {
    if (!commandUser) return;
    setCmdBusy(true);
    setError(null);
    try {
      const payload = resetToGlobal
        ? {
            customDailyQuestionLimit: null,
            customDailyRushLimit: null,
            customBookmarkLimit: null,
          }
        : {
            customDailyQuestionLimit:
              cmdDailyQuestions.trim() === ''
                ? null
                : Math.max(0, Math.floor(Number(cmdDailyQuestions))),
            customDailyRushLimit:
              cmdDailyRush.trim() === '' ? null : Math.max(0, Math.floor(Number(cmdDailyRush))),
            customBookmarkLimit:
              cmdBookmarks.trim() === '' ? null : Math.max(0, Math.floor(Number(cmdBookmarks))),
          };
      const res = await apiFetch<{ user: AdminUser }>(`/api/admin/users/${commandUser.id}/quota`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await loadAllAdmin();
      await refreshAccount();
      if (res.user) {
        setCommandUser((prev) => (prev ? { ...prev, ...res.user } : null));
        setCmdDailyQuestions(
          res.user.customDailyQuestionLimit !== null ? String(res.user.customDailyQuestionLimit) : ''
        );
        setCmdDailyRush(
          res.user.customDailyRushLimit !== null ? String(res.user.customDailyRushLimit) : ''
        );
        setCmdBookmarks(
          res.user.customBookmarkLimit !== null ? String(res.user.customBookmarkLimit) : ''
        );
      }
      showNotice(
        resetToGlobal
          ? `Reset #${commandUser.memberNumber ?? commandUser.id} to global free quotas.`
          : `Saved custom free quota for #${commandUser.memberNumber ?? commandUser.id}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user quota.');
    } finally {
      setCmdBusy(false);
    }
  };

  const saveUserDisplayName = async () => {
    if (!commandUser || !cmdDisplayName.trim()) return;
    setCmdBusy(true);
    setError(null);
    try {
      const nextName = cmdDisplayName.trim();
      await apiFetch(`/api/admin/users/${commandUser.id}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({ displayName: nextName }),
      });
      setCommandUser((prev) => (prev ? { ...prev, displayName: nextName } : null));
      await loadAllAdmin();
      showNotice(`Renamed user to "${nextName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename user.');
    } finally {
      setCmdBusy(false);
    }
  };

  const resetUserTrial = async () => {
    if (!commandUser) return;
    setCmdBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${commandUser.id}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({ resetTrial: true }),
      });
      setCommandUser((prev) => (prev ? { ...prev, trialUsed: false } : null));
      await loadAllAdmin();
      showNotice(`Reset 3-day trial eligibility for ${commandUser.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset trial.');
    } finally {
      setCmdBusy(false);
    }
  };

  const unlockUserUsernameCooldown = async () => {
    if (!commandUser) return;
    setCmdBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${commandUser.id}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({ resetUsernameCooldown: true }),
      });
      setCommandUser((prev) => (prev ? { ...prev, usernameUpdatedAt: null } : null));
      await loadAllAdmin();
      showNotice(`Unlocked 14-day username cooldown for ${commandUser.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlock username cooldown.');
    } finally {
      setCmdBusy(false);
    }
  };

  const resetUserOnboarding = async () => {
    if (!commandUser) return;
    setCmdBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${commandUser.id}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({ resetOnboarding: true }),
      });
      setCommandUser((prev) => (prev ? { ...prev, onboardingCompleted: false } : null));
      await loadAllAdmin();
      await refreshAccount();
      showNotice(`Survey queued for ${commandUser.email} on their next visit.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset onboarding survey.');
    } finally {
      setCmdBusy(false);
    }
  };

  const promptAllAppliedStudents = async () => {
    setGlobalQuotaBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ updatedCount: number }>(
        '/api/admin/users/require-onboarding',
        {
          method: 'POST',
          body: JSON.stringify({ includeAdmins: false }),
        }
      );
      await loadAllAdmin();
      showNotice(
        `Queued pop-out survey for ${res.updatedCount} student${res.updatedCount === 1 ? '' : 's'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to queue student survey.');
    } finally {
      setGlobalQuotaBusy(false);
    }
  };

  const toggleUserBan = async (
    u: AdminUser,
    banned: boolean,
    reason?: string,
    deleteUserData?: boolean
  ) => {
    setCmdBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${u.id}/ban`, {
        method: 'PATCH',
        body: JSON.stringify({
          banned,
          reason: reason?.trim() || undefined,
          deleteUserData: Boolean(deleteUserData),
        }),
      });
      await loadAllAdmin();
      if (banned && deleteUserData) {
        setCommandUser(null);
        showNotice(`Banned & wiped ${u.email} (blocked from re-signing up).`);
      } else {
        setCommandUser((prev) =>
          prev && prev.id === u.id
            ? {
                ...prev,
                isBanned: banned,
                banReason: banned ? reason?.trim() || 'Banned by administrator' : null,
              }
            : prev
        );
        showNotice(
          banned
            ? `Banned ${u.email} and blocked re-sign-up.`
            : `Unbanned ${u.email}.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ban status.');
    } finally {
      setCmdBusy(false);
    }
  };

  const deleteUserAccount = async (u: AdminUser, blockResignup: boolean) => {
    setCmdBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          blockResignup,
          reason: blockResignup
            ? cmdBanReason.trim() || 'Account deleted and blocked by administrator'
            : undefined,
        }),
      });
      setCommandUser(null);
      await loadAllAdmin();
      showNotice(
        blockResignup
          ? `Deleted ${u.email} and blocked re-sign-up.`
          : `Deleted ${u.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setCmdBusy(false);
    }
  };

  const blockEmailDirectly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockEmailInput.trim()) return;
    setCmdBusy(true);
    setError(null);
    try {
      const targetEmail = blockEmailInput.trim().toLowerCase();
      await apiFetch('/api/admin/banned-emails', {
        method: 'POST',
        body: JSON.stringify({
          email: targetEmail,
          reason: blockReasonInput.trim() || undefined,
        }),
      });
      setBlockEmailInput('');
      setBlockReasonInput('');
      await loadAllAdmin();
      showNotice(`Blocked ${targetEmail} from signing in or re-signing up.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to block email.');
    } finally {
      setCmdBusy(false);
    }
  };

  const unblockEmailRecord = async (entry: BannedAccount) => {
    setCmdBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/banned-emails/${entry.id}`, {
        method: 'DELETE',
      });
      await loadAllAdmin();
      showNotice(`Unblocked ${entry.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unblock email.');
    } finally {
      setCmdBusy(false);
    }
  };

  const toggleQuestionSelection = (id: number, shiftKey = false) => {
    setConfirmBulkDelete(false);
    setSelectedAllMatching(false);
    if (shiftKey && lastClickedQId !== null) {
      const startIdx = filteredQuestions.findIndex((q) => q.id === lastClickedQId);
      const endIdx = filteredQuestions.findIndex((q) => q.id === id);
      if (startIdx !== -1 && endIdx !== -1) {
        const [from, to] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        const rangeIds = filteredQuestions.slice(from, to + 1).map((q) => q.id);
        setSelectedQIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
        setLastClickedQId(id);
        return;
      }
    }
    setSelectedQIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setLastClickedQId(id);
  };

  const toggleSelectAllFiltered = () => {
    setConfirmBulkDelete(false);
    setSelectedAllMatching(false);
    const filteredIds = filteredQuestions.map((q) => q.id);
    if (filteredIds.length === 0) return;
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedQIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedQIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const selectAllMatchingQuestions = async () => {
    setSelectingAllMatching(true);
    setConfirmBulkDelete(false);
    setError(null);
    try {
      const effectiveApproval: QuestionApprovalStatus =
        tab === 'waiting-approval' ? QUESTION_APPROVAL_WAITING : QUESTION_APPROVAL_APPROVED;
      const params = new URLSearchParams({
        approvalStatus: effectiveApproval,
      });
      if (qSearch.trim()) params.set('search', qSearch.trim());
      if (qQuality !== 'all') params.set('quality', qQuality);
      const query = params.toString();
      const res = await apiFetch<{ ids: number[]; total: number }>(
        `/api/admin/questions/ids${query ? `?${query}` : ''}`
      );
      setSelectedQIds(res.ids);
      setSelectedAllMatching(true);
      showNotice(`Selected all ${res.ids.length} matching questions.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to select all matching questions.');
    } finally {
      setSelectingAllMatching(false);
    }
  };

  const switchTab = (nextTab: AdminTab) => {
    if (nextTab === tab) return;
    setTab(nextTab);
    tabRef.current = nextTab;
    setSelectedQIds([]);
    setSelectedAllMatching(false);
    setConfirmBulkDelete(false);
    setLastClickedQId(null);
    if (nextTab === 'questions' || nextTab === 'waiting-approval') {
      setQPage(1);
      setTemplateGroupsOpen(false);
      setTemplateGroups(null);
      void loadQuestionsPage(
        1,
        qSearch,
        nextTab === 'waiting-approval'
          ? QUESTION_APPROVAL_WAITING
          : QUESTION_APPROVAL_APPROVED
      );
    }
  };

  const filteredUsers = usersList.filter((u) => {
    const s = userSearch.trim().toLowerCase();
    if (!s) return true;
    const memberTag = `#${u.memberNumber ?? u.id}`;
    return (
      u.email.toLowerCase().includes(s) ||
      u.displayName.toLowerCase().includes(s) ||
      memberTag.includes(s)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Platform Management Console
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white mt-1">
            Admin Dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {notice && (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>{notice}</span>
            </div>
          )}
          <button
            type="button"
            disabled={lockingSession}
            onClick={handleLockAdminSession}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>{lockingSession ? 'Locking...' : 'Lock Admin Session'}</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation, grouped by area */}
      <nav
        aria-label="Admin sections"
        className="flex flex-wrap gap-x-6 gap-y-3 border-b border-slate-200 dark:border-slate-800 pb-3"
      >
        {(
          [
            { label: 'Dashboard', items: [{ id: 'overview', label: 'Overview' }] },
            {
              label: 'Content',
              items: [
                {
                  id: 'questions',
                  label: `Questions (${overview?.approvedQuestions ?? (tab === 'questions' ? qMeta.total : overview?.totalQuestions ?? 0)})`,
                },
                {
                  id: 'waiting-approval',
                  label: 'Waiting for Approval',
                  badge: overview?.waitingApprovalQuestions ?? (tab === 'waiting-approval' ? qMeta.total : 0),
                },
                { id: 'import', label: 'Bulk Import' },
                { id: 'curriculum', label: 'Curriculum' },
                { id: 'exams', label: 'Exams & FLASH' },
                { id: 'vocab', label: 'Vocab Bank' },
              ],
            },
            {
              label: 'Students',
              items: [
                {
                  id: 'users',
                  label: 'Users & Reports',
                  badge: reports.filter((r) => r.report.status === 'open').length,
                },
                { id: 'grades', label: 'Student Grades' },
                { id: 'surveys', label: 'Surveys & PDF Briefs' },
              ],
            },
            {
              label: 'Business',
              items: [
                { id: 'pricing', label: `Pricing & Codes (${discountCodesList.length})` },
                { id: 'news', label: 'News & Promos' },
              ],
            },
            { label: 'System', items: [{ id: 'settings', label: 'Security & Settings' }] },
          ] as Array<{ label: string; items: Array<{ id: AdminTab; label: string; badge?: number }> }>
        ).map((group) => (
          <div key={group.label} className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5 px-1">
              {group.label}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {group.items.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id)}
                  aria-current={tab === t.id ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    tab === t.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.badge !== undefined && (
                    <span
                      className={`min-w-[1.25rem] px-1.5 rounded-full text-[10px] font-bold tabular-nums text-center ${
                        t.badge > 0
                          ? 'bg-amber-500 text-white'
                          : tab === t.id
                            ? 'bg-white/20 dark:bg-slate-900/20'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {!securityStatus.twoFactorEnabled && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-rose-900 dark:text-rose-100">
                Two-factor authentication is OFF for your admin account
              </p>
              <p className="text-xs text-rose-800 dark:text-rose-200 mt-0.5">
                {require2faSetting !== false
                  ? 'Role changes, bulk delete, export, refunds and access-code changes are blocked until you enable 2FA.'
                  : 'Anyone with your Google password could act as an administrator. Enable an authenticator app now.'}
              </p>
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
            >
              Enable 2FA now
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && overview && (() => {
        const formatEgp = (cents: number) =>
          `EGP ${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
        const formatUsdCents = (cents: number) =>
          `US$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
        const proSharePct =
          overview.totalUsers > 0
            ? Math.round((overview.premiumSubscribers / overview.totalUsers) * 100)
            : 0;
        const waitingCount = overview.waitingApprovalQuestions ?? 0;
        const approvedTotal = overview.approvedQuestions ?? overview.totalQuestions;
        const totalExamCount = overview.totalExams ?? exams.length;
        const publishedExamCount =
          overview.publishedExams ?? exams.filter((e) => e.isPublished).length;
        const recentSignups = overview.recentSignups ?? [];

        const headlineStats: Array<{
          label: string;
          value: string | number;
          sub: string | null;
          icon: React.ComponentType<{ className?: string }>;
          iconClass: string;
        }> = [
          {
            label: 'Total users',
            value: overview.totalUsers.toLocaleString('en-US'),
            sub:
              overview.newUsers7d !== undefined
                ? `+${overview.newUsers7d} this week · +${overview.newUsers30d ?? 0} in 30 days`
                : null,
            icon: Users,
            iconClass: 'text-blue-600 dark:text-blue-400',
          },
          {
            label: 'Active Pro subscribers',
            value: overview.premiumSubscribers.toLocaleString('en-US'),
            sub: `${proSharePct}% of all users`,
            icon: Crown,
            iconClass: 'text-amber-600 dark:text-amber-400',
          },
          {
            label: 'Revenue (all time)',
            value: formatEgp(overview.totalRevenueCents),
            sub:
              [
                overview.revenueLast30dCents !== undefined
                  ? `${formatEgp(overview.revenueLast30dCents)} in the last 30 days`
                  : null,
                overview.totalRevenueUsdCents
                  ? `plus ${formatUsdCents(overview.totalRevenueUsdCents)} from Paddle` +
                    (overview.revenueLast30dUsdCents
                      ? ` (${formatUsdCents(overview.revenueLast30dUsdCents)} in 30 days)`
                      : '')
                  : null,
              ]
                .filter(Boolean)
                .join(' · ') || null,
            icon: TrendingUp,
            iconClass: 'text-emerald-600 dark:text-emerald-400',
          },
        ];

        const contentStats: Array<{
          label: string;
          value: string | number;
          target?: AdminTab;
          highlight?: boolean;
        }> = [
          { label: 'Exams published', value: `${publishedExamCount}/${totalExamCount}`, target: 'exams' },
          { label: 'Questions published', value: `${overview.publishedQuestions}/${approvedTotal}`, target: 'questions' },
          { label: 'Waiting for approval', value: waitingCount, target: 'waiting-approval', highlight: waitingCount > 0 },
          { label: 'Vocab words', value: overview.vocabWords ?? '—', target: 'vocab' },
          { label: 'Open reports', value: overview.openReports, target: 'users', highlight: overview.openReports > 0 },
          { label: 'Exam attempts', value: overview.examAttempts.toLocaleString('en-US') },
          { label: 'FLASH sessions', value: overview.rushSessions.toLocaleString('en-US') },
        ];

        const quickLinks: Array<{
          id: AdminTab;
          label: string;
          hint: string;
          icon: React.ComponentType<{ className?: string }>;
        }> = [
          { id: 'import', label: 'Bulk Import', hint: 'Upload exam and question CSVs', icon: Upload },
          { id: 'exams', label: 'Exams & FLASH', hint: 'Edit, publish and order exams', icon: ClipboardCheck },
          { id: 'questions', label: 'Questions', hint: 'Search and edit the bank', icon: ListChecks },
          { id: 'vocab', label: 'Vocab Bank', hint: 'Words, questions and review timing', icon: BookOpen },
          { id: 'users', label: 'Users & Reports', hint: 'Accounts, plans and reports', icon: Users },
          { id: 'pricing', label: 'Pricing & Codes', hint: 'Plans and discount codes', icon: CreditCard },
          { id: 'news', label: 'News & Promos', hint: 'Announcements and banners', icon: Megaphone },
          { id: 'settings', label: 'Security & Settings', hint: 'Access code, tabs, timeouts', icon: Settings },
        ];

        const formatJoined = (iso: string) => {
          const joined = new Date(iso);
          if (Number.isNaN(joined.getTime())) return '';
          const startOfToday = new Date();
          startOfToday.setHours(0, 0, 0, 0);
          const dayMs = 24 * 60 * 60 * 1000;
          const daysAgo = Math.floor((startOfToday.getTime() - joined.getTime()) / dayMs) + 1;
          if (joined.getTime() >= startOfToday.getTime()) return 'Today';
          if (daysAgo <= 1) return 'Yesterday';
          if (daysAgo < 7) return `${daysAgo} days ago`;
          return joined.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        };

        return (
          <div className="space-y-5">
            {/* Needs attention */}
            {waitingCount > 0 || overview.openReports > 0 ? (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Needs your attention</span>
                </div>
                {waitingCount > 0 && (
                  <button
                    type="button"
                    onClick={() => switchTab('waiting-approval')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100 hover:underline"
                  >
                    <span>
                      {waitingCount} question{waitingCount === 1 ? '' : 's'} waiting for approval
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {overview.openReports > 0 && (
                  <button
                    type="button"
                    onClick={() => switchTab('users')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100 hover:underline"
                  >
                    <span>
                      {overview.openReports} open question report{overview.openReports === 1 ? '' : 's'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 px-4 py-3 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>No questions waiting for approval and no open reports.</span>
              </div>
            )}

            {/* Headline numbers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {headlineStats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{stat.label}</span>
                      <Icon className={`h-4 w-4 ${stat.iconClass}`} />
                    </div>
                    <div className="text-2xl font-display font-bold tabular-nums mt-1.5 text-slate-900 dark:text-white">
                      {stat.value}
                    </div>
                    {stat.sub && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        {stat.sub}
                      </div>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => switchTab('pricing')}
                className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Monthly base price</span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400">Edit</span>
                </div>
                <div className="text-2xl font-display font-bold tabular-nums mt-1.5 text-slate-900 dark:text-white">
                  {normalizeMonthlyPriceEgp(rushCfg?.monthlyPriceEgp)} EGP
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {discountCodesList.length} discount code{discountCodesList.length === 1 ? '' : 's'}
                </div>
              </button>
            </div>

            {/* Content and activity */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Content &amp; activity
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3 mt-3">
                {contentStats.map((stat) => {
                  const body = (
                    <>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</div>
                      <div
                        className={`text-xl xl:text-lg 2xl:text-xl font-display font-bold tabular-nums whitespace-nowrap mt-1 ${
                          stat.highlight
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {stat.value}
                      </div>
                    </>
                  );
                  const target = stat.target;
                  return target ? (
                    <button
                      key={stat.label}
                      type="button"
                      onClick={() => switchTab(target)}
                      className="flex flex-col justify-between min-w-0 text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 px-3.5 py-3 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
                    >
                      {body}
                    </button>
                  ) : (
                    <div
                      key={stat.label}
                      className="flex flex-col justify-between min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 px-3.5 py-3"
                    >
                      {body}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sign-up and trial abuse (docs/security/TRIAL_ABUSE.md) */}
            {overview.trialAbuse && (() => {
              const abuse = overview.trialAbuse;
              const abuseStats: Array<{ label: string; value: string; hint: string; highlight?: boolean }> = [
                {
                  label: 'Trials started',
                  value: abuse.trialsStarted.toLocaleString('en-US'),
                  hint: 'Free trials that went through',
                },
                {
                  label: 'Household limit hits',
                  value: abuse.householdLimitHits.toLocaleString('en-US'),
                  hint: `${abuse.householdLimitStudents} student${abuse.householdLimitStudents === 1 ? '' : 's'} refused a trial on a shared device and network`,
                  highlight: abuse.householdLimitHits > 0,
                },
                {
                  label: 'Throwaway emails blocked',
                  value: abuse.disposableEmailBlocked.toLocaleString('en-US'),
                  hint: `Sign-ups refused (${abuse.disposableDomainCount.toLocaleString('en-US')} domains on the list)`,
                },
                {
                  label: 'Bot checks failed',
                  value: abuse.turnstileEnabled ? abuse.turnstileFailures.toLocaleString('en-US') : 'Off',
                  hint: abuse.turnstileEnabled
                    ? 'Turnstile checks refused at sign-in, sign-up and trial start'
                    : 'Turnstile keys are not set, so no bot check runs',
                  highlight: !abuse.turnstileEnabled,
                },
              ];
              return (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <span>Sign-up and trial abuse (last {abuse.windowDays} days)</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => switchTab('settings')}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Security logs
                    </button>
                  </div>
                  <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-3">
                    {abuseStats.map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 px-3.5 py-3"
                      >
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</div>
                        <div
                          className={`text-xl font-display font-bold tabular-nums mt-1 ${
                            stat.highlight
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {stat.value}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{stat.hint}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Quick links */}
              <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  Quick links
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  {quickLinks.map((link) => {
                    const Icon = link.icon;
                    return (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => switchTab(link.id)}
                        className="group flex items-center gap-3 text-left rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-3 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:border-blue-600 dark:hover:bg-blue-950/20 transition-colors"
                      >
                        <span className="h-8 w-8 shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                          <Icon className="h-4 w-4 text-slate-700 dark:text-slate-200" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">
                            {link.label}
                          </span>
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {link.hint}
                          </span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recent sign-ups */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Recent sign-ups</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => switchTab('users')}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    All users
                  </button>
                </div>
                {recentSignups.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">No sign-ups yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {recentSignups.map((u) => (
                      <li key={u.id} className="py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {u.displayName}{' '}
                            <span className="font-mono font-normal text-slate-400">
                              #{u.memberNumber ?? u.id}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {u.email}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                          {formatJoined(u.createdAt)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB: SECURITY & SETTINGS (moved out of Overview to keep it focused on numbers) */}
      {tab === 'settings' && (
        <div className="space-y-4">

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>Admin Session Access Code</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Every administrator session requires this access code before unlocking admin tools. Updating the code locks all other active administrator sessions so they must re-enter the new code.
              </p>
            </div>

            {gateStatus?.updatedAt && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Last code update: {new Date(gateStatus.updatedAt).toLocaleString()}
                {gateStatus.updatedByEmail ? ` by ${gateStatus.updatedByEmail}` : ''}
              </p>
            )}

            {gateStatusMsg && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{gateStatusMsg}</span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Require 2FA for sensitive admin actions
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Role changes, bulk delete, export, refunds and access-code changes need an admin with 2FA verified on this session.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={require2faSetting !== false}
                  disabled={require2faSetting === null || require2faSaving}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setRequire2faSaving(true);
                    setError(null);
                    try {
                      const r = await apiFetch<{ require2faForSensitiveActions: boolean }>(
                        '/api/admin/security-settings',
                        {
                          method: 'PATCH',
                          body: JSON.stringify({ require2faForSensitiveActions: next }),
                        }
                      );
                      setRequire2faSetting(r.require2faForSensitiveActions);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to update setting.');
                    } finally {
                      setRequire2faSaving(false);
                    }
                  }}
                />
                <span>{require2faSetting !== false ? 'On' : 'Off'}</span>
              </label>
            </div>

            <form
              onSubmit={handleChangeAdminGateCode}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1"
            >
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Current Access Code
                </label>
                <input
                  type="password"
                  autoComplete="off"
                  required
                  value={gateCurrentCode}
                  onChange={(e) => setGateCurrentCode(e.target.value)}
                  placeholder="Current code"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  New Code (8–12 characters)
                </label>
                <input
                  type="password"
                  minLength={8}
                  maxLength={12}
                  autoComplete="new-password"
                  required
                  value={gateNewCode}
                  onChange={(e) => setGateNewCode(e.target.value.replace(/\s/g, '').slice(0, 12))}
                  placeholder="8–12 letters, numbers or symbols"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={
                    gateChanging ||
                    !gateCurrentCode.trim() ||
                    gateNewCode.length < 8 ||
                    gateNewCode.length > 12
                  }
                  className="w-full py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  {gateChanging ? 'Updating...' : 'Update Access Code'}
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <EyeOff className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Navigation &amp; Tab Visibility (All Users)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Hide or show entire navigation tabs platform-wide for all users (guests, students, and sidebar navigation). You can still manage Student Results from the Admin Dashboard.
                </p>
              </div>
              {adminHiddenTabs.length > 0 && (
                <button
                  type="button"
                  disabled={savingHiddenTabs}
                  onClick={() => void saveHiddenTabsSetting([], 'All navigation tabs are now visible.')}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Show All Tabs
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {HIDEABLE_TABS.map((item) => {
                const isHidden = adminHiddenTabs.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                      isHidden
                        ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {item.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            isHidden
                              ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {isHidden ? 'Hidden' : 'Visible'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {item.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={savingHiddenTabs}
                      aria-pressed={isHidden}
                      onClick={() => handleToggleHiddenTab(item.id, item.label)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                        isHidden
                          ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isHidden ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Unhide Tab</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hide for All Users</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}

              <div
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                  !peerComparisonEnabled
                    ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Score Comparison Curve
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        !peerComparisonEnabled
                          ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {peerComparisonEnabled ? 'Active' : 'Hidden'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Activate the bell-curve percentile comparison on Full-Length Test score reports once enough students have completed tests.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingHiddenTabs}
                  aria-pressed={peerComparisonEnabled}
                  onClick={() => void handleTogglePeerComparison()}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50 ${
                    !peerComparisonEnabled
                      ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {peerComparisonEnabled ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Hide from Students</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>Activate for Students</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Session Inactivity Timeout Settings</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Configure how long inactive accounts wait before showing the countdown popout: students automatically refresh the page, while administrators are signed out.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Strict (15m / 10m)', student: '15', admin: '10', warn: '60' },
                  { label: 'Standard (30m / 15m)', student: '30', admin: '15', warn: '60' },
                  { label: 'Extended (60m / 30m)', student: '60', admin: '30', warn: '60' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setStudentTimeoutInput(preset.student);
                      setAdminTimeoutInput(preset.admin);
                      setWarningSecondsInput(preset.warn);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleSaveSessionTimeouts}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1"
            >
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Student Timeout (Minutes)
                </label>
                <input
                  type="number"
                  min={2}
                  max={240}
                  required
                  value={studentTimeoutInput}
                  onChange={(e) => setStudentTimeoutInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Admin Timeout (Minutes)
                </label>
                <input
                  type="number"
                  min={2}
                  max={240}
                  required
                  value={adminTimeoutInput}
                  onChange={(e) => setAdminTimeoutInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Warning Popout (Seconds)
                </label>
                <input
                  type="number"
                  min={15}
                  max={180}
                  required
                  value={warningSecondsInput}
                  onChange={(e) => setWarningSecondsInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={timeoutSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{timeoutSaving ? 'Saving...' : 'Save Timeouts'}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Gift className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Referral Program Rules</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Set how many SatlyPrep Pro days a referrer earns and how many unique questions the invited student must solve before the reward unlocks (0 = credit immediately on signup).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Default (3d / 25 Qs)', days: '3', qs: '25' },
                  { label: 'Quick (3d / 10 Qs)', days: '3', qs: '10' },
                  { label: 'Generous (7d / 25 Qs)', days: '7', qs: '25' },
                  { label: 'Instant (3d / 0 Qs)', days: '3', qs: '0' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setReferralDaysInput(preset.days);
                      setReferralQuestionsInput(preset.qs);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleSaveReferralSettings}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1"
            >
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Pro Reward Days (1–90)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  required
                  value={referralDaysInput}
                  onChange={(e) => setReferralDaysInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Min Solved Questions Required (0–500)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  required
                  value={referralQuestionsInput}
                  onChange={(e) => setReferralQuestionsInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={referralSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{referralSaving ? 'Saving...' : 'Save Referral Rules'}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  Recent Question Bank Security &amp; Bulk Activity Logs
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Monitors unusual question-extraction spikes, rate-limit triggers, and admin bulk exports/imports.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {securityLogs.length} recent
              </span>
            </div>
            {securityLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No unusual bulk-download or rate-limit events logged yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Event</th>
                      <th className="py-2 pr-3 font-medium">Severity</th>
                      <th className="py-2 pr-3 font-medium">Account / IP</th>
                      <th className="py-2 pr-3 font-medium">Endpoint</th>
                      <th className="py-2 pr-3 text-right font-medium">Questions</th>
                      <th className="py-2 text-right font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {securityLogs.slice(0, 12).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {log.eventType}
                        </td>
                        <td
                          className={`py-2 pr-3 capitalize font-semibold ${
                            log.severity === 'alert'
                              ? 'text-rose-600 dark:text-rose-400'
                              : log.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {log.severity}
                        </td>
                        <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                          {log.userEmail || 'Anonymous'}{' '}
                          <span className="font-mono text-[11px] text-slate-400">({log.ipAddress})</span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {log.endpoint}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{log.questionCount}</td>
                        <td className="py-2 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PRICING */}
      {tab === 'pricing' && (() => {
        const previewMonthlyPrice = normalizeMonthlyPriceEgp(monthlyPriceInput);
        const savedMonthlyPrice = normalizeMonthlyPriceEgp(rushCfg?.monthlyPriceEgp);
        const previewDurationPlans = getDurationPlans(previewMonthlyPrice);
        const previewExamPlans = getApprovedExamDatePlans(new Date(), previewMonthlyPrice);
        const previewStartingPrice = getStartingPriceEgp(new Date(), previewMonthlyPrice);
        const hasUnsavedChange = previewMonthlyPrice !== savedMonthlyPrice;

        return (
          <div className="space-y-6">
            <form
              onSubmit={saveMonthlyPrice}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Monthly Subscription Base Price</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Old EGP price, kept for records only. Students now pay through Paddle, so plan prices are set on the Paddle prices (PADDLE_PRICE_ID_*), not here.
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Live Starting Price</div>
                  <div className="text-lg font-display font-bold text-blue-600 dark:text-blue-400">
                    Starting at {previewStartingPrice.toLocaleString()} EGP
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    1-Month Base Price (EGP)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      step={1}
                      value={monthlyPriceInput}
                      onChange={(e) => setMonthlyPriceInput(e.target.value)}
                      className="w-full pl-3.5 pr-14 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-400">
                      EGP
                    </span>
                  </div>
                </div>

                <div className="md:col-span-7 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Presets:</span>
                    {[150, 200, 250, 300, 400, 500].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMonthlyPriceInput(String(preset))}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors ${
                          previewMonthlyPrice === preset
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={pricingSaving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {pricingSaving
                        ? 'Saving...'
                        : hasUnsavedChange
                        ? `Save ${previewMonthlyPrice} EGP Across All Packs`
                        : 'Save Monthly Price'}
                    </span>
                  </button>
                </div>
              </div>

              {hasUnsavedChange && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Previewing {previewMonthlyPrice.toLocaleString()} EGP/month (currently live:{' '}
                  {savedMonthlyPrice.toLocaleString()} EGP/month). Click Save to publish these pack prices to students.
                </p>
              )}
            </form>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Duration Packs Preview */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Duration Packs Preview</span>
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Scales with monthly price
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 text-left font-medium">Pack</th>
                        <th className="py-2 text-right font-medium">Days</th>
                        <th className="py-2 text-right font-medium">Monthly Rate</th>
                        <th className="py-2 text-right font-medium">Discount</th>
                        <th className="py-2 text-right font-medium">Total Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {previewDurationPlans.map((pack) => (
                        <tr key={pack.key}>
                          <td className="py-3 font-semibold text-slate-900 dark:text-white">
                            {pack.title}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {pack.durationDays}d
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {pack.monthlyEquivalentEgp.toLocaleString()} EGP/mo
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {pack.savingsPct > 0 ? `-${pack.savingsPct}%` : 'Standard'}
                          </td>
                          <td className="py-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {pack.priceEgp.toLocaleString()} EGP
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Approved SAT Exam-Date Passes Preview */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Approved SAT Exam-Date Passes</span>
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Pro-rated from {previewMonthlyPrice} EGP/mo
                  </span>
                </div>

                {previewExamPlans.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    No upcoming approved SAT exam dates available.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 text-left font-medium">Approved Exam Date</th>
                          <th className="py-2 text-right font-medium">Time Left</th>
                          <th className="py-2 text-right font-medium">Pass Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {previewExamPlans.map((exam) => (
                          <tr key={exam.key}>
                            <td className="py-3 font-semibold text-slate-900 dark:text-white">
                              {exam.label}
                            </td>
                            <td className="py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {exam.daysUntil} {exam.daysUntil === 1 ? 'day' : 'days'}
                            </td>
                            <td className="py-3 text-right font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                              {exam.priceEgp.toLocaleString()} EGP
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Discount Codes Creator / Editor */}
            <form
              onSubmit={saveDiscountCode}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Tag className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>
                      {editingDiscountId ? 'Edit Discount Code' : 'Create Discount Code'}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    EGP codes from the old checkout. Paddle checkout doesn’t take these codes; make discounts in Paddle instead.
                  </p>
                </div>
                {editingDiscountId && (
                  <button
                    type="button"
                    onClick={resetDiscountForm}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Promo Code
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      maxLength={32}
                      value={dcCode}
                      onChange={(e) => setDcCode(e.target.value.toUpperCase())}
                      placeholder="e.g. SAT25"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm font-bold uppercase text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={generateRandomDiscountCode}
                      title="Generate random code"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      <span>Random</span>
                    </button>
                  </div>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Discount Type &amp; Value
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={dcType}
                      onChange={(e) => setDcType(e.target.value as DiscountType)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="fixed">Fixed (EGP)</option>
                    </select>
                    <input
                      type="number"
                      required
                      min={1}
                      max={dcType === 'percent' ? 100 : 100000}
                      value={dcValue}
                      onChange={(e) => setDcValue(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Internal Note / Label (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={250}
                    value={dcDescription}
                    onChange={(e) => setDcDescription(e.target.value)}
                    placeholder="e.g. Early bird December campaign"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Max Discount Cap (EGP)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    disabled={dcType !== 'percent'}
                    value={dcType === 'percent' ? dcMaxDiscountEgp : ''}
                    onChange={(e) => setDcMaxDiscountEgp(e.target.value)}
                    placeholder={dcType === 'percent' ? 'No cap' : 'N/A for fixed'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50 font-mono text-xs tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Min Plan Price (EGP)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={dcMinOrderEgp}
                    onChange={(e) => setDcMinOrderEgp(e.target.value)}
                    placeholder="No minimum"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Max Total Redemptions
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={dcMaxUses}
                    onChange={(e) => setDcMaxUses(e.target.value)}
                    placeholder="Unlimited"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Max Uses Per User (0 = unlimited)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={dcMaxUsesPerUser}
                    onChange={(e) => setDcMaxUsesPerUser(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Eligible Plans Scope
                  </label>
                  <select
                    value={dcScope}
                    onChange={(e) => setDcScope(e.target.value as DiscountScope)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
                  >
                    <option value="all">All packs &amp; exam passes</option>
                    <option value="duration_only">Duration packs only (1m, 3m, 6m, 12m)</option>
                    <option value="exam_only">Approved SAT exam passes only</option>
                    <option value="specific">Specific packs / exam dates</option>
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Starts At (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={dcStartsAt}
                    onChange={(e) => setDcStartsAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Expires At (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={dcExpiresAt}
                    onChange={(e) => setDcExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {dcScope === 'specific' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Select Eligible Packs &amp; Exam Passes ({dcPlanKeys.length} selected)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {[
                      ...previewDurationPlans.map((p) => ({
                        key: p.key,
                        label: `${p.title} (${p.priceEgp} EGP)`,
                      })),
                      ...previewExamPlans.map((ex) => ({
                        key: ex.key,
                        label: `${ex.label} (${ex.priceEgp} EGP)`,
                      })),
                    ].map((opt) => (
                      <label
                        key={opt.key}
                        className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                      >
                        <input
                          type="checkbox"
                          checked={dcPlanKeys.includes(opt.key)}
                          onChange={() => toggleDiscountPlanKey(opt.key)}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dcFirstPurchaseOnly}
                      onChange={(e) => setDcFirstPurchaseOnly(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>First-time subscribers only</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dcIsActive}
                      onChange={(e) => setDcIsActive(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Active</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={dcSaving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>
                    {dcSaving
                      ? 'Saving Code...'
                      : editingDiscountId
                      ? 'Save Discount Changes'
                      : 'Create Discount Code'}
                  </span>
                </button>
              </div>
            </form>

            {/* Discount Codes List */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  Configured Discount Codes ({discountCodesList.length})
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Not used by Paddle checkout
                </span>
              </div>

              {discountCodesList.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  No discount codes created yet. Use the form above to add your first promo code.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 text-left font-medium">Code</th>
                        <th className="py-2.5 text-left font-medium">Offer</th>
                        <th className="py-2.5 text-left font-medium">Eligibility &amp; Rules</th>
                        <th className="py-2.5 text-right font-medium">Uses</th>
                        <th className="py-2.5 text-left font-medium pl-4">Status &amp; Window</th>
                        <th className="py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {discountCodesList.map((dc) => {
                        const statusInfo = getDiscountCodeStatusLabel(dc);
                        const rules: string[] = [
                          formatDiscountScopeLabel(dc.applicableScope, dc.applicablePlanKeysJson),
                        ];
                        if (dc.minOrderEgp) {
                          rules.push(`Min ${dc.minOrderEgp.toLocaleString()} EGP`);
                        }
                        if (dc.maxUsesPerUser && dc.maxUsesPerUser > 0) {
                          rules.push(`${dc.maxUsesPerUser}/user`);
                        }
                        if (dc.firstPurchaseOnly) {
                          rules.push('New subscribers');
                        }

                        return (
                          <tr key={dc.id}>
                            <td className="py-3 pr-3 align-top">
                              <div className="font-mono font-bold text-slate-900 dark:text-white">
                                {dc.code}
                              </div>
                              {dc.description && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-[180px]">
                                  {dc.description}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-3 align-top font-medium tabular-nums text-blue-600 dark:text-blue-400">
                              {formatDiscountSummary({
                                discountType: dc.discountType,
                                discountValue: dc.discountValue,
                                maxDiscountEgp: dc.maxDiscountEgp,
                              })}
                            </td>
                            <td className="py-3 pr-3 align-top text-slate-600 dark:text-slate-300">
                              {rules.join(' · ')}
                            </td>
                            <td className="py-3 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {dc.usedCount}
                              {dc.maxUses ? ` / ${dc.maxUses}` : ' / ∞'}
                            </td>
                            <td className="py-3 pl-4 pr-3 align-top">
                              <div className={`font-semibold ${statusInfo.toneClass}`}>
                                {statusInfo.label}
                              </div>
                              {(dc.startsAt || dc.expiresAt) && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                  {dc.startsAt
                                    ? `From ${new Date(dc.startsAt).toLocaleDateString()}`
                                    : 'Immediate'}
                                  {' → '}
                                  {dc.expiresAt
                                    ? new Date(dc.expiresAt).toLocaleDateString()
                                    : 'No expiry'}
                                </div>
                              )}
                            </td>
                            <td className="py-3 align-top text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleDiscountActive(dc)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  {dc.isActive ? 'Pause' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditDiscount(dc)}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                                  title="Edit discount code"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {confirmDeleteDiscountId === dc.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => deleteDiscountCode(dc)}
                                      className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteDiscountId(null)}
                                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDiscountId(dc.id)}
                                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                    title="Delete discount code"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB: NEWS & PROMOS */}
      {tab === 'news' && (
        <AdminNewsTab
          apiFetch={apiFetch}
          discountCodes={discountCodesList}
          onNotice={showNotice}
          onError={setError}
        />
      )}

      {/* TAB: SURVEYS & PDF BRIEFS */}
      {tab === 'surveys' && (
        <AdminSurveysTab onNotice={showNotice} onError={setError} />
      )}

      {/* TAB: VOCAB BANK */}
      {tab === 'vocab' && (
        <AdminVocabBankTab onNotice={showNotice} onError={setError} />
      )}

      {/* TAB: STUDENT GRADES */}
      {tab === 'grades' && (
        <div className="space-y-4">
          <div
            className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
              adminHiddenTabs.includes('student-grades')
                ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {adminHiddenTabs.includes('student-grades') ? (
                  <EyeOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Eye className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>
                  Student Results Tab is currently{' '}
                  {adminHiddenTabs.includes('student-grades')
                    ? 'Hidden for All Users'
                    : 'Visible to All Users'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                {adminHiddenTabs.includes('student-grades')
                  ? 'Students and guests cannot see Student Results in the sidebar or access its public gallery.'
                  : 'All visitors and students can view published Student Results in the main navigation.'}
              </p>
            </div>
            <button
              type="button"
              disabled={savingHiddenTabs}
              onClick={() => handleToggleHiddenTab('student-grades', 'Student Results')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
                adminHiddenTabs.includes('student-grades')
                  ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {adminHiddenTabs.includes('student-grades') ? (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Show Student Results Tab</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Hide Student Results Tab</span>
                </>
              )}
            </button>
          </div>

          <AdminStudentGradesPanel onNotice={showNotice} onError={setError} />
        </div>
      )}

      {/* TAB: QUESTIONS CRUD & WAITING FOR APPROVAL */}
      {(tab === 'questions' || tab === 'waiting-approval') && (() => {
        const isWaitingTab = tab === 'waiting-approval';
        const tabApprovalStatus: QuestionApprovalStatus = isWaitingTab
          ? QUESTION_APPROVAL_WAITING
          : QUESTION_APPROVAL_APPROVED;
        return (
        <div className="space-y-4">
          {templateGroupsOpen && (
            <section
              aria-label="Near-duplicate question groups"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-display font-bold">Near-duplicate (templated) questions</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Questions whose prompts are identical once numbers are ignored. Practice sessions,
                    daily picks and auto-built tests serve at most one question per group.
                  </p>
                </div>
                <select
                  aria-label="Subject for near-duplicate grouping"
                  value={templateGroupsSubject}
                  onChange={async (e) => {
                    const subj = e.target.value as 'math' | 'reading-writing';
                    setTemplateGroupsSubject(subj);
                    setTemplateGroupsLoading(true);
                    try {
                      setTemplateGroups(
                        await apiFetch(
                          `/api/admin/questions/template-groups?subject=${subj}&approvalStatus=${tabApprovalStatus}`
                        )
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to group questions.');
                    } finally {
                      setTemplateGroupsLoading(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="math">Math</option>
                  <option value="reading-writing">Reading &amp; Writing</option>
                </select>
              </div>
              {templateGroupsLoading && <p className="text-xs text-slate-500 dark:text-slate-400">Grouping questions…</p>}
              {templateGroups && !templateGroupsLoading && (
                <>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {templateGroups.questionsInGroups} of {templateGroups.totalQuestions} questions fall into{' '}
                    {templateGroups.groupCount} template groups.
                  </p>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
                    {templateGroups.groups.map((g) => (
                      <li key={g.key} className="py-2.5 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-bold tabular-nums">
                            ×{g.size}
                          </span>
                          <span className="font-semibold">{g.topicName}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{g.samplePrompt}</p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
                          {g.questions.map((q) => q.code).join(', ')}
                          {g.size > g.questions.length ? ` … +${g.size - g.questions.length} more` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-80">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter by code, topic, or prompt..."
                  value={qSearch}
                  onChange={(e) => {
                    setQSearch(e.target.value);
                    setQPage(1);
                    setSelectedAllMatching(false);
                    setSelectedQIds([]);
                    setConfirmBulkDelete(false);
                  }}
                  className="pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm w-full"
                />
              </div>
              <select
                aria-label="Question quality filter"
                value={qQuality}
                onChange={(e) => {
                  setQQuality(e.target.value as typeof qQuality);
                  setQPage(1);
                  setSelectedAllMatching(false);
                  setSelectedQIds([]);
                  setConfirmBulkDelete(false);
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
              >
                <option value="all">All questions</option>
                <option value="missing_diagram">Mentions a figure/graph but has no diagram</option>
                <option value="short_explanation">Short or filler explanations</option>
                <option value="grid_in">Student-produced response (grid-in)</option>
                <option value="multiple_choice">Multiple choice</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  const next = !templateGroupsOpen;
                  setTemplateGroupsOpen(next);
                  if (next && !templateGroups) {
                    setTemplateGroupsLoading(true);
                    try {
                      setTemplateGroups(
                        await apiFetch(
                          `/api/admin/questions/template-groups?subject=${templateGroupsSubject}&approvalStatus=${tabApprovalStatus}`
                        )
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to group questions.');
                    } finally {
                      setTemplateGroupsLoading(false);
                    }
                  }
                }}
                aria-expanded={templateGroupsOpen}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
              >
                {templateGroupsOpen ? 'Hide near-duplicates' : 'Find near-duplicates'}
              </button>
              {filteredQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={toggleSelectAllFiltered}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  {allFilteredSelected
                    ? `Deselect Page (${filteredQuestions.length})`
                    : `Select Page (${filteredQuestions.length})`}
                </button>
              )}
              {qMeta.total > filteredQuestions.length && !selectedAllMatching && (
                <button
                  type="button"
                  disabled={selectingAllMatching}
                  onClick={selectAllMatchingQuestions}
                  className="px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/50 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors disabled:opacity-50"
                >
                  {selectingAllMatching
                    ? 'Selecting...'
                    : `Select All Matching (${qMeta.total})`}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportAllQuestionsCsv(
                    isWaitingTab ? QUESTION_APPROVAL_WAITING : 'all'
                  )
                }
                disabled={
                  exportingQuestionsCsv ||
                  (isWaitingTab
                    ? (overview?.waitingApprovalQuestions ?? qMeta.total) === 0
                    : (overview?.totalQuestions ?? qMeta.total) === 0)
                }
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {exportingQuestionsCsv
                    ? 'Exporting CSV...'
                    : isWaitingTab
                    ? `Export Waiting CSV (${overview?.waitingApprovalQuestions ?? qMeta.total})`
                    : `Export All CSV (${overview?.totalQuestions ?? qMeta.total})`}
                </span>
              </button>
              <button
                onClick={openNewQuestion}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>{isWaitingTab ? 'Add Pending Question' : 'Add Question'}</span>
              </button>
            </div>
          </div>

          {selectedQIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {selectedQIds.length} question{selectedQIds.length === 1 ? '' : 's'} selected
                </span>
                {qMeta.total > selectedQIds.length && !selectedAllMatching && (
                  <button
                    type="button"
                    disabled={selectingAllMatching}
                    onClick={selectAllMatchingQuestions}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold disabled:opacity-50"
                  >
                    {selectingAllMatching
                      ? 'Selecting...'
                      : `Select all ${qMeta.total} matching across all pages`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedQIds([]);
                    setSelectedAllMatching(false);
                    setConfirmBulkDelete(false);
                  }}
                  className="text-slate-600 dark:text-slate-300 hover:underline font-medium"
                >
                  Clear selection
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingQuestionsCsv || bulkApproving || bulkDeleting}
                  onClick={() => exportSelectedQuestionsCsv(tabApprovalStatus)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {exportingQuestionsCsv
                      ? 'Exporting...'
                      : `Export Selected CSV (${selectedQIds.length})`}
                  </span>
                </button>
                {isWaitingTab ? (
                  <>
                    <button
                      type="button"
                      disabled={bulkApproving || bulkDeleting}
                      onClick={() => bulkSetApprovalStatus(QUESTION_APPROVAL_APPROVED, true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {bulkApproving
                          ? 'Approving...'
                          : `Approve & Publish (${selectedQIds.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={bulkApproving || bulkDeleting}
                      onClick={() => bulkSetApprovalStatus(QUESTION_APPROVAL_APPROVED, false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold disabled:opacity-50"
                    >
                      <span>Approve as Draft</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={bulkApproving || bulkDeleting}
                    onClick={() => bulkSetApprovalStatus(QUESTION_APPROVAL_WAITING)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold disabled:opacity-50"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {bulkApproving
                        ? 'Moving...'
                        : `Move to Waiting (${selectedQIds.length})`}
                    </span>
                  </button>
                )}

                {!confirmBulkDelete ? (
                  <button
                    type="button"
                    disabled={bulkDeleting || bulkApproving}
                    onClick={() => setConfirmBulkDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Selected ({selectedQIds.length})</span>
                  </button>
                ) : (
                  <>
                    <span className="font-semibold text-rose-700 dark:text-rose-300">
                      Permanently delete {selectedQIds.length} question
                      {selectedQIds.length === 1 ? '' : 's'}?
                    </span>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={bulkDeleteSelectedQuestions}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{bulkDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() => setConfirmBulkDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      ref={selectAllQRef}
                      type="checkbox"
                      checked={allFilteredSelected}
                      disabled={filteredQuestions.length === 0}
                      onChange={toggleSelectAllFiltered}
                      aria-label="Select all filtered questions"
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    />
                  </th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subject / Topic</th>
                  <th className="py-3 px-4">Difficulty</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQuestions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-4 text-center text-slate-500 dark:text-slate-400"
                    >
                      {questions.length === 0
                        ? isWaitingTab
                          ? 'No questions waiting for approval.'
                          : 'No questions in the bank yet.'
                        : 'No questions match your filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredQuestions.map((q) => {
                    const isSelected = selectedQSet.has(q.id);
                    return (
                      <tr
                        key={q.id}
                        className={
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="py-3 pl-4 pr-2 w-10">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              const nativeEvent = e.nativeEvent as MouseEvent;
                              toggleQuestionSelection(q.id, Boolean(nativeEvent.shiftKey));
                            }}
                            aria-label={`Select question ${q.code}`}
                            className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold">{q.code}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {q.topicName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{q.subjectName}</div>
                        </td>
                        <td
                          className={`py-3 px-4 capitalize font-semibold ${
                            q.difficulty === 'boss'
                              ? 'text-blue-600 dark:text-blue-400'
                              : q.difficulty === 'hard'
                                ? 'text-rose-600 dark:text-rose-400'
                                : q.difficulty === 'medium'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {q.difficulty}
                        </td>
                        <td className="py-3 px-4">
                          {q.approvalStatus === QUESTION_APPROVAL_WAITING ? (
                            <span className="font-semibold text-amber-700 dark:text-amber-300">
                              Waiting for Approval
                            </span>
                          ) : q.isPublished ? (
                            'Published'
                          ) : (
                            'Draft'
                          )}
                          {q.isPremium ? ' · Premium' : ''}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {isWaitingTab && (
                            <button
                              onClick={() => approveQuestion(q, true)}
                              className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            onClick={() => openEditQuestion(q)}
                            className="text-blue-600 hover:underline font-semibold"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => deleteQuestion(q.id)}
                            className="text-rose-600 hover:underline font-semibold"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {qMeta.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Page {qMeta.page} of {qMeta.totalPages} · {qMeta.total} matching questions
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={qMeta.page <= 1}
                  onClick={() => {
                    const prevPage = Math.max(1, qMeta.page - 1);
                    setQPage(prevPage);
                    loadQuestionsPage(prevPage, qSearch, tabApprovalStatus);
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={qMeta.page >= qMeta.totalPages}
                  onClick={() => {
                    const nextPage = Math.min(qMeta.totalPages, qMeta.page + 1);
                    setQPage(nextPage);
                    loadQuestionsPage(nextPage, qSearch, tabApprovalStatus);
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* TAB: BULK IMPORT */}
      {tab === 'import' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-blue-600" />
                <span>Bulk CSV / JSON Question Import</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Validates curriculum slugs and detects matching question codes so you can inspect differences and choose Edit or Skip.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportAllQuestionsCsv('all')}
                disabled={exportingQuestionsCsv || (overview?.totalQuestions ?? qMeta.total) === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {exportingQuestionsCsv
                    ? 'Exporting...'
                    : `Export All Questions CSV (${overview?.totalQuestions ?? qMeta.total})`}
                </span>
              </button>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download CSV Template</span>
              </button>
            </div>
          </div>

          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-8 cursor-pointer hover:border-blue-500 transition-colors">
            <Upload className="h-7 w-7 text-slate-400 mb-2" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Choose a .csv or .json file to preview
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Set <span className="font-mono">approvalStatus=waiting_for_approval</span> in your CSV to route rows to the Waiting for Approval tab.
            </span>
            <input type="file" accept=".csv,.json" onChange={handleFileUpload} className="hidden" />
          </label>

          <AdminSkillTagImport />

          {importRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Previewing {importRows.length} rows
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importAsWaitingApproval}
                      onChange={(e) => setImportAsWaitingApproval(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 accent-amber-600"
                    />
                    <span>Send all uploaded rows to Waiting for Approval</span>
                  </label>
                </div>
                <button
                  type="button"
                  disabled={importChecking || importSubmitting}
                  onClick={runBulkImport}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {importChecking
                    ? 'Checking Codes...'
                    : importSubmitting
                    ? 'Importing...'
                    : `Import ${importRows.length} Questions`}
                </button>
              </div>
              <div className="max-h-72 overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs space-y-2">
                {getEffectiveImportRows(8).map((r, i) => (
                  <div key={i} className="py-2 border-b border-slate-100 dark:border-slate-800/70 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        #{i + 1}: {String(r.code || '')} · {String(r.subjectSlug || '')} · {String(r.topicSlug || '')}
                      </span>
                      {r.approvalStatus === QUESTION_APPROVAL_WAITING && (
                        <span className="font-sans font-semibold text-amber-700 dark:text-amber-300">
                          Waiting for Approval
                        </span>
                      )}
                    </div>
                    <div className="text-slate-800 dark:text-slate-200">
                      <MathText text={String(r.promptText || '')} />
                    </div>
                    {Boolean(r.explanation) && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">Explanation: </span>
                        <MathText text={String(r.explanation || '')} />
                      </div>
                    )}
                    {(Boolean(r.hint) ||
                      (['A', 'B', 'C', 'D'] as const).some((lbl) =>
                        Boolean(r[`hint${lbl}`] || r[`wrongExplanation${lbl}`])
                      )) && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 rounded-lg px-2.5 py-1.5 space-y-0.5">
                        {Boolean(r.hint) && (
                          <div>
                            <span className="font-semibold">Hint: </span>
                            <MathText text={String(r.hint || '')} />
                          </div>
                        )}
                        {(['A', 'B', 'C', 'D'] as const).map((lbl) => {
                          const h = String(r[`hint${lbl}`] || r[`wrongExplanation${lbl}`] || '').trim();
                          if (!h) return null;
                          return (
                            <div key={lbl}>
                              <span className="font-semibold">Hint ({lbl}): </span>
                              <MathText text={h} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {importProgress && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {importProgress.label}
                </span>
                <span className="font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums shrink-0">
                  {importProgress.percent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Bulk question import progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={importProgress.percent}
                className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
              >
                <div
                  className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300 ease-out"
                  style={{ width: `${importProgress.percent}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                <span>
                  {importProgress.phase === 'checking'
                    ? `Inspecting ${importProgress.total.toLocaleString()} uploaded rows`
                    : `${importProgress.processed.toLocaleString()} / ${importProgress.total.toLocaleString()} actionable rows`}
                </span>
                {importProgress.phase !== 'checking' && (
                  <span>
                    {importProgress.imported.toLocaleString()} added ·{' '}
                    {importProgress.updated.toLocaleString()} edited ·{' '}
                    {importProgress.skipped.toLocaleString()} skipped
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Duplicate Question Code Confirmation Modal */}
          {importConflictPreview && (
            <div
              className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={() => !importSubmitting && setImportConflictPreview(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="bulk-conflict-title"
                onClick={(e) => e.stopPropagation()}
                className="modal-panel w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col"
              >
                <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3
                      id="bulk-conflict-title"
                      className="text-base font-display font-bold text-slate-900 dark:text-white"
                    >
                      Duplicate Question Codes With Changes ({importConflictPreview.duplicateCount})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {importConflictPreview.newCount} new · {importConflictPreview.duplicateCount} with changes
                      {importConflictPreview.unchangedCount > 0
                        ? ` · ${importConflictPreview.unchangedCount} identical (auto-skipped)`
                        : ''}{' '}
                      · {importConflictPreview.errorCount} validation errors. Choose Edit or Skip for each differing code.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={importSubmitting}
                    onClick={() => setImportConflictPreview(null)}
                    aria-label="Close duplicate resolution dialog"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    Selected:{' '}
                    {
                      importConflictPreview.duplicates.filter(
                        (d) => conflictDecisions[d.code] === 'edit'
                      ).length
                    }{' '}
                    Edit ·{' '}
                    {
                      importConflictPreview.duplicates.filter(
                        (d) => conflictDecisions[d.code] === 'skip'
                      ).length
                    }{' '}
                    Skip ·{' '}
                    {
                      importConflictPreview.duplicates.filter(
                        (d) => !conflictDecisions[d.code]
                      ).length
                    }{' '}
                    Unresolved
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={importSubmitting}
                      onClick={() => {
                        const next: Record<string, 'edit' | 'skip'> = {};
                        for (const d of importConflictPreview.duplicates) {
                          next[d.code] = 'edit';
                        }
                        setConflictDecisions(next);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap"
                    >
                      Edit All Duplicates
                    </button>
                    <button
                      type="button"
                      disabled={importSubmitting}
                      onClick={() => {
                        const next: Record<string, 'edit' | 'skip'> = {};
                        for (const d of importConflictPreview.duplicates) {
                          next[d.code] = 'skip';
                        }
                        setConflictDecisions(next);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Skip All Duplicates
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {importConflictPreview.duplicates.map((dup) => {
                    const decision = conflictDecisions[dup.code];
                    return (
                      <div
                        key={dup.code}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                                {dup.code}
                              </span>
                              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                Row {dup.row}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              {dup.hasChanges
                                ? `Edited fields: ${dup.changedFields.map((c) => c.label).join(', ')}`
                                : 'No field differences detected (matches existing question).'}
                            </p>
                          </div>

                          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 shrink-0 self-start">
                            <button
                              type="button"
                              onClick={() =>
                                setConflictDecisions((prev) => ({ ...prev, [dup.code]: 'edit' }))
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                                decision === 'edit'
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              Edit Existing
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConflictDecisions((prev) => ({ ...prev, [dup.code]: 'skip' }))
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                                decision === 'skip'
                                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              Skip
                            </button>
                          </div>
                        </div>

                        {dup.changedFields.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                            {dup.changedFields.map((diff) => (
                              <div
                                key={diff.field}
                                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-xs space-y-1.5"
                              >
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {diff.label}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="rounded-md bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/60 dark:border-rose-900/50 px-2.5 py-1.5">
                                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300 mb-0.5">
                                      Current in Bank
                                    </span>
                                    <span className="text-slate-700 dark:text-slate-300 break-words">
                                      {diff.before || '(empty)'}
                                    </span>
                                  </div>
                                  <div className="rounded-md bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/60 dark:border-emerald-900/50 px-2.5 py-1.5">
                                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 mb-0.5">
                                      New from Upload
                                    </span>
                                    <span className="text-slate-700 dark:text-slate-300 break-words">
                                      {diff.after || '(empty)'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {importSubmitting && importProgress && (
                  <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-950/25 space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {importProgress.label}
                      </span>
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums shrink-0">
                        {importProgress.percent}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Applying bulk import progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={importProgress.percent}
                      className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                    >
                      <div
                        className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300 ease-out"
                        style={{ width: `${importProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {importConflictPreview.duplicates.some((d) => !conflictDecisions[d.code])
                      ? 'Choose Edit Existing or Skip for every duplicate code to continue.'
                      : 'All duplicate codes resolved and ready to apply.'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={importSubmitting}
                      onClick={() => setImportConflictPreview(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        importSubmitting ||
                        importConflictPreview.duplicates.some((d) => !conflictDecisions[d.code])
                      }
                      onClick={() => submitBulkImport(conflictDecisions)}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      {importSubmitting ? 'Applying Import...' : 'Confirm & Apply Import'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {importResult && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-3">
              <div className="flex flex-wrap items-center gap-3 font-semibold tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400">
                  Added {importResult.importedCount} new questions
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-blue-600 dark:text-blue-400">
                  Edited {importResult.updatedCount} existing
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-slate-600 dark:text-slate-300">
                  Skipped {importResult.skippedCount}
                  {importResult.unchangedCount && importResult.unchangedCount > 0
                    ? ` (${importResult.unchangedCount} unchanged auto-skipped)`
                    : ''}
                </span>
              </div>

              {importResult.updatedQuestions.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Edited Questions Summary:
                  </p>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {importResult.updatedQuestions.map((uq) => (
                      <div
                        key={uq.code}
                        className="rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/60 px-3 py-2 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {uq.code} (Row {uq.row})
                          </span>
                          <span className="text-blue-700 dark:text-blue-300 font-medium">
                            {uq.editedFields.length > 0
                              ? `Edited: ${uq.editedFields.join(', ')}`
                              : 'Re-saved with identical values'}
                          </span>
                        </div>
                        {uq.changedFields.length > 0 && (
                          <div className="space-y-1 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {uq.changedFields.map((diff) => (
                              <div key={diff.field} className="truncate">
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  {diff.label}:
                                </span>{' '}
                                <span className="line-through text-rose-600 dark:text-rose-400">
                                  {diff.before || '(empty)'}
                                </span>{' '}
                                →{' '}
                                <span className="text-emerald-700 dark:text-emerald-300">
                                  {diff.after || '(empty)'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {importResult.skippedQuestions.length > 0 && (
                <div className="text-slate-600 dark:text-slate-400 pt-1">
                  Skipped codes:{' '}
                  {importResult.skippedQuestions
                    .slice(0, 30)
                    .map((s) => s.code)
                    .join(', ')}
                  {importResult.skippedQuestions.length > 30
                    ? ` … and ${importResult.skippedQuestions.length - 30} more`
                    : ''}
                </div>
              )}

              {importResult.errors.length > 0 && (
                <div className="text-rose-600 dark:text-rose-400 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {importResult.errors.map((e, i) => (
                    <div key={i}>
                      Row {e.row}: {e.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB: CURRICULUM */}
      {tab === 'curriculum' && curriculum && (
        <div className="space-y-6">
          <form
            onSubmit={addTopic}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-end gap-3"
          >
            <div className="w-full sm:w-auto min-w-0">
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Domain</label>
              <select
                value={newTopicDomainId}
                onChange={(e) => setNewTopicDomainId(Number(e.target.value))}
                className="w-full sm:w-auto max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {curriculum.domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {curriculum.subjects.find((s) => s.id === d.subjectId)?.name} — {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">New Topic / Skill Name</label>
              <input
                type="text"
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="e.g., Exponential Modeling"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              Add Topic
            </button>
          </form>

          <div className="grid md:grid-cols-2 gap-6">
            {curriculum.subjects.map((subj) => (
              <div
                key={subj.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  {subj.name}
                </h2>
                {curriculum.domains
                  .filter((d) => d.subjectId === subj.id)
                  .map((dom) => (
                    <div key={dom.id} className="space-y-1.5">
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {dom.name} ({dom.slug})
                      </h3>
                      <ul className="space-y-1">
                        {curriculum.topics
                          .filter((t) => t.domainId === dom.id)
                          .map((t) => (
                            <li
                              key={t.id}
                              className="text-xs text-slate-800 dark:text-slate-200 flex items-center justify-between py-1 px-2.5 rounded-md bg-slate-50 dark:bg-slate-950/60"
                            >
                              <span>{t.name}</span>
                              <span className="font-mono text-[11px] text-slate-400">{t.slug}</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: EXAMS & RUSH */}
      {tab === 'exams' && (
        <div className="space-y-6">
          {/* Manage Test Categories */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold flex items-center gap-2">
                  <Tag className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Test Categories</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tests appear grouped in this order on the Tests page (default: highest year to lowest). Add, rename, reorder, or remove categories here.
                </p>
              </div>
              {examCategories.length > 1 && (
                <button
                  type="button"
                  disabled={categoryBusy}
                  onClick={handleSortCategoriesByYearDesc}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <ArrowDown className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Sort Years (High → Low)</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {examCategories.length === 0 ? (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  No categories configured yet. Add one below.
                </span>
              ) : (
                examCategories.map((cat, catIdx) => {
                  const isEditing = editingCategoryName === cat;
                  if (isEditing) {
                    return (
                      <div
                        key={cat}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700"
                      >
                        <input
                          type="text"
                          value={editingCategoryValue}
                          maxLength={40}
                          onChange={(e) => setEditingCategoryValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRenameCategory(cat);
                            } else if (e.key === 'Escape') {
                              setEditingCategoryName(null);
                            }
                          }}
                          className="w-32 px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                        />
                        <button
                          type="button"
                          disabled={categoryBusy || !editingCategoryValue.trim()}
                          onClick={() => handleSaveRenameCategory(cat)}
                          className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCategoryName(null)}
                          aria-label="Cancel rename"
                          className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={cat}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <span>{cat}</span>
                      <button
                        type="button"
                        disabled={categoryBusy || catIdx === 0}
                        onClick={() => handleMoveExamCategory(catIdx, -1)}
                        title={`Move "${cat}" earlier`}
                        aria-label={`Move category "${cat}" left`}
                        className="p-0.5 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3 -rotate-90" />
                      </button>
                      <button
                        type="button"
                        disabled={categoryBusy || catIdx === examCategories.length - 1}
                        onClick={() => handleMoveExamCategory(catIdx, 1)}
                        title={`Move "${cat}" later`}
                        aria-label={`Move category "${cat}" right`}
                        className="p-0.5 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3 -rotate-90" />
                      </button>
                      <button
                        type="button"
                        disabled={categoryBusy}
                        onClick={() => {
                          setEditingCategoryName(cat);
                          setEditingCategoryValue(cat);
                        }}
                        title={`Edit "${cat}"`}
                        className="p-0.5 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={categoryBusy}
                        onClick={() => handleRemoveExamCategory(cat)}
                        title={`Remove "${cat}"`}
                        className="p-0.5 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleAddExamCategory} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                maxLength={40}
                placeholder="New category name (e.g., 2027, Official Mock)"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                className="flex-1 min-w-[220px] max-w-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button
                type="submit"
                disabled={categoryBusy || !newCategoryInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Category</span>
              </button>
            </form>
          </section>

          {/* Manage Test Tags */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold flex items-center gap-2">
                  <Tag className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Test Tags</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Create custom tags and assign them to any quiz below. Assigned tags appear on test cards and can be used to filter tests.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {examTags.length === 0 ? (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  No tags created yet. Add your first tag below.
                </span>
              ) : (
                examTags.map((tag) => {
                  const isEditing = editingTagName === tag;
                  if (isEditing) {
                    return (
                      <div
                        key={tag}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700"
                      >
                        <input
                          type="text"
                          value={editingTagValue}
                          maxLength={MAX_EXAM_TAG_LENGTH}
                          onChange={(e) => setEditingTagValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRenameTag(tag);
                            } else if (e.key === 'Escape') {
                              setEditingTagName(null);
                            }
                          }}
                          className="w-32 px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                        />
                        <button
                          type="button"
                          disabled={tagBusy || !editingTagValue.trim()}
                          onClick={() => handleSaveRenameTag(tag)}
                          className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTagName(null)}
                          aria-label="Cancel tag rename"
                          className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        disabled={tagBusy}
                        onClick={() => {
                          setEditingTagName(tag);
                          setEditingTagValue(tag);
                        }}
                        title={`Edit "${tag}"`}
                        className="p-0.5 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={tagBusy}
                        onClick={() => handleRemoveExamTag(tag)}
                        title={`Remove "${tag}"`}
                        className="p-0.5 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleAddExamTag} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                maxLength={MAX_EXAM_TAG_LENGTH}
                placeholder="New tag name (e.g., Official, Hard, Bluebook)"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                className="flex-1 min-w-[220px] max-w-sm px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button
                type="submit"
                disabled={tagBusy || !newTagInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Tag</span>
              </button>
            </form>
          </section>

          {/* Create Adaptive Exam */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newExamTitle.trim() || !newExamDesc.trim()) return;
              try {
                const created = await apiFetch<{
                  shortModules?: Array<{ title: string; after: number; required: number }>;
                }>('/api/admin/exams', {
                  method: 'POST',
                  body: JSON.stringify({
                    title: newExamTitle.trim(),
                    description: newExamDesc.trim(),
                    category: newExamCategory,
                    tags: newExamTags,
                    isPremium: newExamPremium,
                    isPublished: true,
                  }),
                });
                setNewExamTitle('');
                setNewExamDesc('');
                setNewExamTags([]);
                if (created.shortModules && created.shortModules.length > 0) {
                  setError(
                    `Test created but left unpublished — not enough questions in the bank: ${created.shortModules
                      .map((m) => `${m.title} (${m.after}/${m.required})`)
                      .join('; ')}`
                  );
                } else {
                  showNotice('Adaptive Full-Length Test created and filled with 98 questions.');
                }
                await loadAllAdmin();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to create exam.');
              }
            }}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <h2 className="text-base font-display font-bold">Create Adaptive Full-Length Test</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Test Title (e.g., SatlyPrep Practice Test 3)"
                value={newExamTitle}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setNewExamTitle(nextTitle);
                  const inferred = inferExamCategoryFromTitle(nextTitle, examCategories);
                  if (inferred) setNewExamCategory(inferred);
                }}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="text"
                placeholder="Description"
                value={newExamDesc}
                onChange={(e) => setNewExamDesc(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <select
                value={newExamCategory}
                onChange={(e) => setNewExamCategory(e.target.value)}
                aria-label="Test category"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {examCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            {examTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300 mr-1">
                  Assign tags:
                </span>
                {examTags.map((tag) => {
                  const selected = newExamTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        setNewExamTags((prev) =>
                          selected
                            ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                            : [...prev, tag]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                        selected
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={newExamPremium}
                  onChange={(e) => setNewExamPremium(e.target.checked)}
                />
                <span>Premium Only</span>
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Auto-Build 98-Q Adaptive Test
              </button>
            </div>
          </form>

          {/* Import Full Test (JSON / CSV) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold">Import Full Test (JSON or CSV)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
                  One row per question, same columns as the Question Bank import. Each row is placed in a
                  module by its <code>module</code> column (1, 2-easier, 2-harder), its subtopic
                  (“RW Module 2 (Harder)”) or its code (RW-M1-…, M-M2E-…). Grid-in questions use
                  <code> questionType = student-produced-response</code> and <code>acceptedAnswers</code>.
                  Imported questions stay out of the Question Bank unless <code>isPublished</code> is true.
                </p>
              </div>
              <div className="flex gap-2 text-xs">
                <button type="button" onClick={() => downloadExamTemplate('csv')} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold">
                  CSV template
                </button>
                <button type="button" onClick={() => downloadExamTemplate('json')} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold">
                  JSON template
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>{examImportFileName ? `${examImportFileName} · ${examImportRows.length} questions` : 'Choose .json or .csv file'}</span>
              <input type="file" accept=".json,.csv,application/json,text/csv" className="sr-only" onChange={handleExamImportFile} />
            </label>

            {examImportRows.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Test title</span>
                  <input value={examImportTitle} onChange={(e) => setExamImportTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Question code prefix</span>
                  <input
                    value={examImportPrefix}
                    onChange={(e) => setExamImportPrefix(e.target.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24))}
                    placeholder="auto from title, e.g. MSAMV3-"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                  />
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">Added in front of every code so tests don’t clash (RW-M1-001 → MSAMV3-RW-M1-001).</span>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Category</span>
                  <select
                    value={examImportCategory}
                    onChange={(e) => setExamImportCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {examCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Description</span>
                  <input value={examImportDesc} onChange={(e) => setExamImportDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                {examTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-300 mr-1">
                      Assign tags:
                    </span>
                    {examTags.map((tag) => {
                      const selected = examImportTags.some(
                        (t) => t.toLowerCase() === tag.toLowerCase()
                      );
                      return (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            setExamImportTags((prev) =>
                              selected
                                ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                                : [...prev, tag]
                            )
                          }
                          className={`px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                            selected
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
                  <label className="inline-flex items-center gap-2"><input type="checkbox" checked={examImportPremium} onChange={(e) => setExamImportPremium(e.target.checked)} /> Premium only</label>
                  <label className="inline-flex items-center gap-2"><input type="checkbox" checked={examImportPublish} onChange={(e) => setExamImportPublish(e.target.checked)} /> Publish right away (only if all modules are full)</label>
                  <div className="ml-auto flex gap-2">
                    <button type="button" disabled={examImportBusy} onClick={() => submitExamImport(true)} className="px-3 py-2 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 font-semibold disabled:opacity-50">
                      Check file
                    </button>
                    <button type="button" disabled={examImportBusy || examImportTitle.trim().length < 3 || examImportDesc.trim().length < 5} onClick={() => submitExamImport(false)} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50">
                      {examImportBusy ? 'Working…' : 'Import test'}
                    </button>
                  </div>
                </div>

                {examImportProgress && (
                  <div className="sm:col-span-2 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {examImportProgress.label}
                      </span>
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-300 tabular-nums shrink-0">
                        {examImportProgress.percent}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Full-length test import progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={examImportProgress.percent}
                      className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                    >
                      <div
                        className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-300 ease-out"
                        style={{ width: `${examImportProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {examImportReport && (
              <div className="space-y-2 text-xs">
                <ul className="flex flex-wrap gap-1.5">
                  {examImportReport.modules.map((m) => (
                    <li
                      key={m.key}
                      className={`px-2 py-0.5 rounded-md border tabular-nums ${
                        m.short > 0
                          ? 'border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300'
                          : 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                      }`}
                    >
                      {m.title.replace('Reading & Writing', 'R&W')}: {m.count}/{m.required}
                      {m.gridInCount > 0 ? ` · ${m.gridInCount} grid-in` : ''}
                    </li>
                  ))}
                </ul>
                {examImportReport.errorCount > 0 ? (
                  <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3 space-y-1 max-h-60 overflow-y-auto">
                    <p className="font-semibold text-rose-800 dark:text-rose-200">
                      {examImportReport.errorCount} problem(s) — nothing will be imported until they’re fixed:
                    </p>
                    {examImportReport.errors.map((er, i) => (
                      <p key={i} className="text-rose-700 dark:text-rose-300">
                        {er.row > 0 ? `Row ${er.row}` : 'File'}
                        {er.code ? ` (${er.code})` : ''}: {er.message}
                      </p>
                    ))}
                  </div>
                ) : (
                  !examImportReport.imported && (
                    <p className="text-emerald-700 dark:text-emerald-300 font-semibold">
                      File looks good: {examImportReport.totalRows} questions ready to import.
                    </p>
                  )
                )}
              </div>
            )}
          </section>

          {/* Existing Exams */}
          <div className="space-y-3">
            {exams.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                    Tests Order &amp; Configuration ({exams.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Use the position selector, arrows, or Category dropdown to customize the layout shown on the Tests page.
                  </p>
                </div>
                {exams.length > 1 && (
                  <button
                    type="button"
                    disabled={reorderingExams}
                    onClick={handleSortExamsByYearDesc}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <ArrowDown className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Sort Tests by Year (High → Low)</span>
                  </button>
                )}
              </div>
            )}
            {exams.map((ex, idx) => {
              const isExpanded = expandedExamIds.includes(ex.id);
              const examMods = examModulesById[ex.id];
              const isLoadingMods = Boolean(loadingExamIds[ex.id]);
              const examLoadErr = examQuestionsErrById[ex.id];

              return (
                <div
                  key={ex.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
                          <select
                            value={idx}
                            disabled={reorderingExams}
                            aria-label={`Display position for ${ex.title}`}
                            onChange={(e) => moveExamToIndex(idx, Number(e.target.value))}
                            className="bg-transparent px-1.5 py-0.5 font-bold tabular-nums text-slate-700 dark:text-slate-200 disabled:opacity-50 focus:outline-none"
                          >
                            {exams.map((_, posIdx) => (
                              <option key={posIdx} value={posIdx}>
                                #{posIdx + 1}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={reorderingExams || idx === 0}
                            onClick={() => moveExamToIndex(idx, idx - 1)}
                            title="Move up"
                            aria-label={`Move "${ex.title}" up`}
                            className="p-1 rounded text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={reorderingExams || idx === exams.length - 1}
                            onClick={() => moveExamToIndex(idx, idx + 1)}
                            title="Move down"
                            aria-label={`Move "${ex.title}" down`}
                            className="p-1 rounded text-slate-500 dark:text-slate-400 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {ex.title}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {ex.modules.length} modules · Routing threshold:{' '}
                        {ex.modules[0]?.routingThresholdPct ?? 65}%
                      </p>
                      <ul className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                        {ex.modules.map((m) => {
                          const have = m.assignedQuestionCount ?? 0;
                          const need = m.requiredQuestionCount ?? m.questionCount;
                          const short = have < need;
                          return (
                            <li
                              key={m.id}
                              className={`px-2 py-0.5 rounded-md border tabular-nums ${
                                short
                                  ? 'border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300'
                                  : 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                              }`}
                              title={short ? `${m.title}: ${need - have} questions short` : m.title}
                            >
                              {m.title.replace('Reading & Writing', 'R&W')}: {have}/{need}
                            </li>
                          );
                        })}
                      </ul>
                      {examTags.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">
                            Tags:
                          </span>
                          {examTags.map((tag) => {
                            const assigned = sanitizeExamTags(ex.tags, examTags).some(
                              (t) => t.toLowerCase() === tag.toLowerCase()
                            );
                            return (
                              <button
                                key={tag}
                                type="button"
                                disabled={updatingExamTagsId === ex.id}
                                aria-pressed={assigned}
                                onClick={() => toggleExamTagAssignment(ex, tag)}
                                className={`px-2.5 py-0.5 rounded-full border font-semibold transition-colors disabled:opacity-50 ${
                                  assigned
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={ex.category || DEFAULT_EXAM_CATEGORY}
                        aria-label={`Category for ${ex.title}`}
                        onChange={async (e) => {
                          const nextCategory = e.target.value;
                          setError(null);
                          try {
                            await apiFetch(`/api/admin/exams/${ex.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ category: nextCategory }),
                            });
                            showNotice(`Updated "${ex.title}" category to "${nextCategory}".`);
                            await loadAllAdmin();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to update category.');
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {examCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={exportingExamId === ex.id}
                        onClick={() => exportExamCsv(ex)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{exportingExamId === ex.id ? 'Exporting…' : 'Export CSV'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleExamQuestions(ex.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          isExpanded
                            ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30'
                        }`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{isExpanded ? 'Hide Questions' : 'Edit Questions'}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={autoFillingExamId === ex.id}
                        onClick={async () => {
                          setAutoFillingExamId(ex.id);
                          setError(null);
                          try {
                            const r = await apiFetch<{
                              fillReport: Array<{ added: number }>;
                              shortModules: Array<{ title: string; after: number; required: number }>;
                            }>(`/api/admin/exams/${ex.id}/auto-build`, { method: 'POST' });
                            const added = r.fillReport.reduce((sum, m) => sum + m.added, 0);
                            if (r.shortModules.length > 0) {
                              setError(
                                `Added ${added} questions, but some modules are still short: ${r.shortModules
                                  .map((m) => `${m.title} (${m.after}/${m.required})`)
                                  .join('; ')}`
                              );
                            } else {
                              showNotice(`Added ${added} questions. Every module is full.`);
                            }
                            setExamModulesById((prev) => {
                              const next = { ...prev };
                              delete next[ex.id];
                              return next;
                            });
                            setExpandedExamIds((prev) => prev.filter((id) => id !== ex.id));
                            await loadAllAdmin();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Auto-fill failed.');
                          } finally {
                            setAutoFillingExamId(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 font-semibold disabled:opacity-50"
                      >
                        {autoFillingExamId === ex.id ? 'Filling…' : 'Auto-Fill Questions'}
                      </button>
                      <button
                        onClick={async () => {
                          setError(null);
                          try {
                            await apiFetch(`/api/admin/exams/${ex.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isPublished: !ex.isPublished }),
                            });
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to update exam.');
                          }
                          await loadAllAdmin();
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-semibold ${
                          ex.isPublished
                            ? 'border-emerald-300 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 text-slate-500'
                        }`}
                      >
                        {ex.isPublished ? 'Published' : 'Unpublished'}
                      </button>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/exams/${ex.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isPremium: !ex.isPremium }),
                          });
                          await loadAllAdmin();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                      >
                        {ex.isPremium ? 'Premium' : 'Free Access'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingExamId === ex.id}
                        onClick={() => deleteExam(ex)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{deletingExamId === ex.id ? 'Deleting…' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                      {isLoadingMods && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                          Loading exam modules and questions...
                        </div>
                      )}
                      {examLoadErr && (
                        <div className="text-xs text-rose-600 dark:text-rose-400">
                          {examLoadErr}
                        </div>
                      )}
                      {examMods &&
                        examMods.map((mod) => (
                          <div
                            key={mod.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 overflow-hidden"
                          >
                            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {mod.title}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                {mod.questions.length}{' '}
                                {mod.questions.length === 1 ? 'question' : 'questions'}
                              </span>
                            </div>
                            {mod.questions.length === 0 ? (
                              <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                                No questions assigned to this module yet.
                              </div>
                            ) : (
                              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 max-h-80 overflow-y-auto">
                                {mod.questions.map((eq) => (
                                  <div
                                    key={`${mod.id}-${eq.id}-${eq.order}`}
                                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-white dark:hover:bg-slate-900/80 transition-colors"
                                  >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                        <span className="font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                                          Q{eq.order}
                                        </span>
                                        <span className="font-mono">{eq.code}</span>
                                        <span>·</span>
                                        <span>{eq.topicName}</span>
                                        <span>·</span>
                                        <span
                                          className={`capitalize font-semibold ${
                                            eq.difficulty === 'boss'
                                              ? 'text-blue-600 dark:text-blue-400'
                                              : eq.difficulty === 'hard'
                                                ? 'text-rose-600 dark:text-rose-400'
                                                : eq.difficulty === 'medium'
                                                  ? 'text-amber-600 dark:text-amber-400'
                                                  : 'text-emerald-600 dark:text-emerald-400'
                                          }`}
                                        >
                                          {eq.difficulty}
                                        </span>
                                        {!eq.isPublished && (
                                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                                            · Draft
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs text-slate-800 dark:text-slate-200 line-clamp-1">
                                        <MathText text={eq.promptText} />
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => openEditQuestion(eq.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 font-semibold whitespace-nowrap shrink-0 transition-colors"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>Edit</span>
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* FLASH & Free Quota Settings */}
          {rushCfg && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <h2 className="text-base font-display font-bold">FLASH &amp; Global Free Quotas</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={rushCfg.enabled}
                    onChange={(e) => setRushCfg({ ...rushCfg, enabled: e.target.checked })}
                  />
                  <span>FLASH Enabled</span>
                </label>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Default Questions</label>
                  <input
                    type="number"
                    min={5}
                    max={30}
                    value={rushCfg.defaultQuestions}
                    onChange={(e) =>
                      setRushCfg({ ...rushCfg, defaultQuestions: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Daily QB Quota</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={rushCfg.freeDailyQuestionLimit ?? 25}
                    onChange={(e) =>
                      setRushCfg({
                        ...rushCfg,
                        freeDailyQuestionLimit: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Daily FLASH Quota</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={rushCfg.freeDailyLimit}
                    onChange={(e) =>
                      setRushCfg({ ...rushCfg, freeDailyLimit: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Saved Questions Quota</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={rushCfg.freeBookmarkLimit ?? 15}
                    onChange={(e) =>
                      setRushCfg({ ...rushCfg, freeBookmarkLimit: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <button
                onClick={async () => {
                  await apiFetch('/api/admin/rush-settings', {
                    method: 'PATCH',
                    body: JSON.stringify(rushCfg),
                  });
                  await refreshAccount();
                  showNotice('FLASH & global quota settings updated.');
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors text-xs font-semibold"
              >
                Save FLASH &amp; Quota Settings
              </button>
            </div>
          )}

          {/* Vocabulary Flashcard SRS Intervals */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-display font-bold">
                  Vocabulary Flashcard SRS Intervals
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure initial spaced-repetition intervals in minutes for each flashcard rating button.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVocabSrsIntervals(DEFAULT_VOCAB_SRS_INTERVALS)}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Reset to Defaults
              </button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Again (min) · {formatSrsIntervalLabel(vocabSrsIntervals.againMinutes)}
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={vocabSrsIntervals.againMinutes}
                  onChange={(e) =>
                    setVocabSrsIntervals({
                      ...vocabSrsIntervals,
                      againMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Hard (min) · {formatSrsIntervalLabel(vocabSrsIntervals.hardMinutes)}
                </label>
                <input
                  type="number"
                  min={60}
                  max={43200}
                  value={vocabSrsIntervals.hardMinutes}
                  onChange={(e) =>
                    setVocabSrsIntervals({
                      ...vocabSrsIntervals,
                      hardMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Good (min) · {formatSrsIntervalLabel(vocabSrsIntervals.goodMinutes)}
                </label>
                <input
                  type="number"
                  min={120}
                  max={129600}
                  value={vocabSrsIntervals.goodMinutes}
                  onChange={(e) =>
                    setVocabSrsIntervals({
                      ...vocabSrsIntervals,
                      goodMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Easy (min) · {formatSrsIntervalLabel(vocabSrsIntervals.easyMinutes)}
                </label>
                <input
                  type="number"
                  min={240}
                  max={259200}
                  value={vocabSrsIntervals.easyMinutes}
                  onChange={(e) =>
                    setVocabSrsIntervals({
                      ...vocabSrsIntervals,
                      easyMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={savingVocabSrs}
              onClick={async () => {
                setSavingVocabSrs(true);
                try {
                  const res = await apiFetch<{ srsIntervals: VocabSrsIntervals }>(
                    '/api/vocab/admin/srs-settings',
                    {
                      method: 'PATCH',
                      body: JSON.stringify(vocabSrsIntervals),
                    }
                  );
                  setVocabSrsIntervals(res.srsIntervals);
                  showNotice('Vocabulary SRS intervals updated.');
                } finally {
                  setSavingVocabSrs(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors text-xs font-semibold disabled:opacity-50"
            >
              {savingVocabSrs ? 'Saving…' : 'Save Vocabulary SRS Intervals'}
            </button>
          </div>
        </div>
      )}

      {/* TAB: USERS & REPORTS */}
      {tab === 'users' && (
        <div className="space-y-6">
          {/* GLOBAL FREE QUOTAS FOR ALL USERS */}
          {rushCfg && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-blue-600" />
                    <span>Free Plan Quotas (All Free Users)</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Set the default free quotas applied to all free accounts, or override individual users via Commands.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Daily Question Bank Limit
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={rushCfg.freeDailyQuestionLimit ?? 25}
                    onChange={(e) =>
                      setRushCfg({
                        ...rushCfg,
                        freeDailyQuestionLimit: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Daily FLASH Drills Limit
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={rushCfg.freeDailyLimit}
                    onChange={(e) =>
                      setRushCfg({
                        ...rushCfg,
                        freeDailyLimit: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Saved Questions Limit
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={rushCfg.freeBookmarkLimit ?? 15}
                    onChange={(e) =>
                      setRushCfg({
                        ...rushCfg,
                        freeBookmarkLimit: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={globalQuotaBusy}
                  onClick={() => saveGlobalQuotas(false)}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  {globalQuotaBusy ? 'Saving...' : 'Save Global Quotas'}
                </button>
                <button
                  type="button"
                  disabled={globalQuotaBusy}
                  onClick={() => saveGlobalQuotas(true)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                >
                  Apply to All &amp; Clear Custom Overrides
                </button>
              </div>
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display font-bold text-sm text-slate-900 dark:text-white">
                  Registered Users ({filteredUsers.length}
                  {userSearch.trim() ? ` of ${usersList.length}` : ''})
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Numbered sequentially from #1 by join order · Manage users, bans &amp; passes
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={globalQuotaBusy}
                  onClick={promptAllAppliedStudents}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 disabled:opacity-50 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Prompt Applied Students Survey</span>
                </button>
                <div className="relative w-full sm:w-64">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search #, name, or email..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 w-16">#</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Plan &amp; Expiry</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u, idx) => {
                  const joinNumber = u.memberNumber ?? idx + 1;
                  const sub = u.subscription;
                  const isActivePremium =
                    sub.plan === 'premium' &&
                    (sub.status === 'active' || sub.status === 'trialing') &&
                    (!sub.currentPeriodEnd || new Date(sub.currentPeriodEnd).getTime() > Date.now());
                  const isTrial = isActivePremium && sub.status === 'trialing';
                  const isTimed = isActivePremium && !isTrial && Boolean(sub.currentPeriodEnd);

                  return (
                    <tr
                      key={u.id}
                      className={
                        u.isBanned
                          ? 'bg-rose-50/50 dark:bg-rose-950/20'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                        #{joinNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {u.displayName}
                          </span>
                          {u.isBanned && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                              <Ban className="h-2.5 w-2.5" />
                              Banned
                            </span>
                          )}
                          {(u.customDailyQuestionLimit !== null ||
                            u.customDailyRushLimit !== null ||
                            u.customBookmarkLimit !== null) && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-[10px] font-mono font-semibold">
                              Quota: {u.customDailyQuestionLimit ?? rushCfg?.freeDailyQuestionLimit ?? 25}Q ·{' '}
                              {u.customDailyRushLimit ?? rushCfg?.freeDailyLimit ?? 3}F ·{' '}
                              {u.customBookmarkLimit ?? rushCfg?.freeBookmarkLimit ?? 15}S
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {u.email} · Joined {new Date(u.createdAt).toLocaleDateString()}
                        </div>
                        {u.isBanned && u.banReason && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5">
                            Ban reason: {u.banReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 capitalize font-medium">{u.role}</td>
                      <td className="py-3 px-4">
                        {isTrial ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold">
                              <Sparkles className="h-3 w-3" />
                              3-Day Trial · {formatAdminRemaining(sub.currentPeriodEnd)}
                            </span>
                            {sub.currentPeriodEnd && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                Ends {new Date(sub.currentPeriodEnd).toLocaleString()}
                              </div>
                            )}
                          </div>
                        ) : isTimed ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold">
                              <Clock className="h-3 w-3" />
                              Timed Premium · {formatAdminRemaining(sub.currentPeriodEnd)}
                            </span>
                            {sub.currentPeriodEnd && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                Ends {new Date(sub.currentPeriodEnd).toLocaleString()}
                              </div>
                            )}
                          </div>
                        ) : isActivePremium ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold">
                            Unlimited Premium
                          </span>
                        ) : (
                          <div>
                            <span className="font-medium text-slate-600 dark:text-slate-400">
                              Free
                            </span>
                            {sub.status === 'refunded' && (
                              <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                                Payment refunded
                              </div>
                            )}
                            {sub.status === 'canceled' && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                Subscription canceled
                              </div>
                            )}
                            {sub.status === 'expired' && (
                              <div className="text-[11px] text-slate-400">Previous pass expired</div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            onClick={() => toggleUserRole(u)}
                            className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
                          >
                            Make {u.role === 'admin' ? 'Student' : 'Admin'}
                          </button>
                          <button
                            onClick={() =>
                              updateUserSubscription(u, { mode: 'trial_3d' }, '3-Day Free Trial')
                            }
                            className="px-2.5 py-1 rounded border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-semibold"
                          >
                            3d Trial
                          </button>
                          <button
                            onClick={() => {
                              setTimedModalUser(u);
                              setTimedDays(7);
                            }}
                            className="px-2.5 py-1 rounded border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-semibold"
                          >
                            Timed...
                          </button>
                          {!(isActivePremium && !isTrial && !isTimed) && (
                            <button
                              onClick={() =>
                                updateUserSubscription(
                                  u,
                                  { mode: 'premium_lifetime' },
                                  'Unlimited Premium'
                                )
                              }
                              className="px-2.5 py-1 rounded border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold"
                            >
                              Unlimited
                            </button>
                          )}
                          {isActivePremium && (
                            <button
                              onClick={() =>
                                updateUserSubscription(u, { mode: 'free' }, 'Free')
                              }
                              className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-semibold"
                            >
                              Set Free
                            </button>
                          )}
                          {u.isBanned && (
                            <button
                              disabled={cmdBusy}
                              onClick={() => toggleUserBan(u, false)}
                              className="px-2.5 py-1 rounded border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold"
                            >
                              Unban
                            </button>
                          )}
                          <button
                            onClick={() => openUserCommands(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold hover:opacity-90"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span>Commands</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No users match &ldquo;{userSearch}&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* RECENT PAYMENTS & REFUND TRIAGE */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Crown className="h-4 w-4 text-blue-600" />
                  <span>Recent Payments &amp; Refunds ({adminPayments.length})</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Payments ledger. Refunding here revokes Pro access and excludes the payment from revenue; send the money back from the payment provider’s dashboard.
                </p>
              </div>
            </div>

            {adminPayments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No payment records recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Student</th>
                      <th className="py-2 px-3">Plan / Description</th>
                      <th className="py-2 px-3">Amount</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {adminPayments.map((p) => {
                      const curr = (p.currency || 'EGP').toUpperCase();
                      return (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {p.userDisplayName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{p.userEmail}</div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                            <div>{p.description}</div>
                            {p.externalInvoiceId && (
                              <div className="text-[11px] font-mono text-slate-400">
                                Ref: {p.externalInvoiceId}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold tabular-nums">
                            {curr === 'USD'
                              ? `$${(p.amountCents / 100).toFixed(2)}`
                              : `${(p.amountCents / 100).toFixed(2)} ${curr}`}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded font-semibold ${
                                p.status === 'succeeded'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                  : p.status === 'refunded'
                                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {new Date(p.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {p.status === 'succeeded' ? (
                              <button
                                type="button"
                                disabled={refundingPaymentId === p.id}
                                onClick={() =>
                                  setRefundTargetPayment({
                                    id: p.id,
                                    email: p.userEmail,
                                    userDisplayName: p.userDisplayName,
                                    amountCents: p.amountCents,
                                    currency: p.currency,
                                    description: p.description,
                                  })
                                }
                                className="px-2.5 py-1 rounded border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-semibold disabled:opacity-50"
                              >
                                {refundingPaymentId === p.id ? 'Saving...' : 'Mark Refunded'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* BANNED ACCOUNTS & RE-SIGN-UP BLOCKLIST */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Ban className="h-4 w-4 text-rose-600" />
                  <span>Banned Accounts &amp; Blocked Emails ({bannedList.length})</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Blocked emails cannot sign in or re-register a new account even if their old profile was deleted.
                </p>
              </div>
            </div>

            <form onSubmit={blockEmailDirectly} className="flex flex-wrap items-end gap-2.5 text-xs">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Email to Ban / Block
                </label>
                <input
                  type="email"
                  required
                  value={blockEmailInput}
                  onChange={(e) => setBlockEmailInput(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex-1 min-w-[220px]">
                <label className="block text-slate-500 dark:text-slate-400 mb-1">
                  Reason (Optional)
                </label>
                <input
                  type="text"
                  value={blockReasonInput}
                  onChange={(e) => setBlockReasonInput(e.target.value)}
                  placeholder="Terms violation, spam, chargeback..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={cmdBusy}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
              >
                Ban &amp; Block Email
              </button>
            </form>

            {bannedList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No banned accounts or blocked emails.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {bannedList.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{entry.email}</span>
                        {entry.uid && (
                          <span className="font-mono text-[10px] text-slate-400">
                            UID: {entry.uid.slice(0, 10)}…
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {entry.reason || 'Banned by administrator'} · Blocked{' '}
                        {new Date(entry.createdAt).toLocaleDateString()}
                        {entry.bannedByEmail ? ` by ${entry.bannedByEmail}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={cmdBusy}
                      onClick={() => unblockEmailRecord(entry)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Unblock Email</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-display font-bold">
              Reported Questions ({reports.length})
            </h2>
            {reports.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No question reports submitted yet.</p>
            ) : (
              <div className="space-y-2.5">
                {reports.map((r) => (
                  <div
                    key={r.report.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {r.questionCode} · {questionReportReasonLabel(r.report.reason)}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        By {r.userEmail} {r.report.details ? `— "${r.report.details}"` : ''}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {r.stats && r.stats.attempts > 0
                          ? `${r.stats.accuracyPct}% of ${r.stats.attempts} students correct${
                              r.stats.topWrongAnswer
                                ? ` · most common wrong answer ${r.stats.topWrongAnswer} (${r.stats.topWrongAnswerPct}%)`
                                : ''
                            }`
                          : 'No student answers yet'}
                        {r.stats?.flags.includes('possible_wrong_key') && (
                          <span className="ml-2 rounded-full px-2 py-0.5 font-semibold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                            {QUESTION_STATS_FLAG_LABELS.possible_wrong_key}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditQuestion(r.report.questionId)}
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit question
                    </button>
                    <select
                      value={r.report.status}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/reports/${r.report.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        await loadAllAdmin();
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="open">Open</option>
                      <option value="reviewed">Reviewed</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          <AdminQuestionStatsPanel onEditQuestion={(id) => openEditQuestion(id)} />
        </div>
      )}

      {/* QUESTION CREATE/EDIT MODAL */}
      {questionModalState && curriculum && (
        <AdminQuestionEditModal
          questionId={questionModalState.questionId}
          initialQuestion={questionModalState.initialQuestion}
          curriculum={curriculum}
          onClose={() => setQuestionModalState(null)}
          onSaved={handleQuestionModalSaved}
        />
      )}

      {/* TIMED PREMIUM GRANT MODAL */}
      {timedModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!timedDays || timedDays <= 0) return;
              const target = timedModalUser;
              setTimedModalUser(null);
              await updateUserSubscription(
                target,
                { mode: 'premium_timed', durationDays: timedDays },
                `${timedDays}-Day Timed Premium`
              );
            }}
            className="modal-panel w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-blue-600" />
                <span>Grant Timed Premium</span>
              </h2>
              <button
                type="button"
                onClick={() => setTimedModalUser(null)}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300">
              Member{' '}
              <span className="font-mono font-bold">
                #{timedModalUser.memberNumber ?? timedModalUser.id}
              </span>{' '}
              — <span className="font-semibold">{timedModalUser.displayName}</span> ({timedModalUser.email})
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Select Duration Preset
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { days: 3, label: '3 Days' },
                  { days: 7, label: '7 Days' },
                  { days: 14, label: '14 Days' },
                  { days: 30, label: '30 Days' },
                  { days: 90, label: '90 Days' },
                  { days: 365, label: '1 Year' },
                ].map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    onClick={() => setTimedDays(preset.days)}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      timedDays === preset.days
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Custom Duration (Days)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                required
                value={timedDays}
                onChange={(e) => setTimedDays(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                Expires:{' '}
                {new Date(Date.now() + (timedDays || 1) * 24 * 60 * 60 * 1000).toLocaleString()}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTimedModalUser(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Grant {timedDays}-Day Premium
              </button>
            </div>
          </form>
        </div>
      )}

      {/* USER MODERATION & COMMANDS MODAL */}
      {commandUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-panel w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-blue-600" />
                  <span>Admin Commands · #{commandUser.memberNumber ?? commandUser.id}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {commandUser.displayName} ({commandUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCommandUser(null)}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            {/* Profile & Trial Utilities */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Profile &amp; Trial Utilities
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {commandUser.onboardingCompleted ? 'Survey completed' : 'Survey pending'}
                  {commandUser.targetScore ? ` · Goal: ${commandUser.targetScore}` : ''}
                  {commandUser.previousScore ? ` · Last: ${commandUser.previousScore}` : ''}
                  {commandUser.examDate ? ` · Exam: ${commandUser.examDate}` : ''}
                  {commandUser.gradeLevel ? ` · ${commandUser.gradeLevel}` : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Display Name (Admin override bypasses 14-day lock)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={cmdDisplayName}
                    onChange={(e) => setCmdDisplayName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <button
                  type="button"
                  disabled={cmdBusy || !cmdDisplayName.trim()}
                  onClick={saveUserDisplayName}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Rename User
                </button>
              </div>

              {(() => {
                const cd = getUsernameCooldownStatus(
                  commandUser.usernameUpdatedAt,
                  commandUser.role
                );
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-slate-500 dark:text-slate-400">
                      14-Day Username Lock:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {cd.isLocked ? `Locked (${cd.remainingLabel} left)` : 'Unlocked'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      disabled={cmdBusy || !cd.isLocked}
                      onClick={unlockUserUsernameCooldown}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/30 font-semibold disabled:opacity-40"
                    >
                      <span>Unlock Username Edit</span>
                    </button>
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-slate-500 dark:text-slate-400">
                  Study Survey Status:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {commandUser.onboardingCompleted ? 'Completed' : 'Pending Popup'}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={cmdBusy || !commandUser.onboardingCompleted}
                  onClick={resetUserOnboarding}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-semibold disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Prompt Survey Again</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-slate-500 dark:text-slate-400">
                  3-Day Trial Status:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {commandUser.trialUsed ? 'Already Used' : 'Available'}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={cmdBusy || !commandUser.trialUsed}
                  onClick={resetUserTrial}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-semibold disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Trial Eligibility</span>
                </button>
              </div>
            </div>

            {/* 2b. Specific User Free Quota Overrides */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Free Plan Quota Overrides (This User)
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Leave blank to use global defaults ({rushCfg?.freeDailyQuestionLimit ?? 25} Q /{' '}
                  {rushCfg?.freeDailyLimit ?? 3} FLASH / {rushCfg?.freeBookmarkLimit ?? 15} Saved)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Daily Question Bank
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={cmdDailyQuestions}
                    onChange={(e) => setCmdDailyQuestions(e.target.value)}
                    placeholder={`Global (${rushCfg?.freeDailyQuestionLimit ?? 25})`}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Daily FLASH Drills
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={cmdDailyRush}
                    onChange={(e) => setCmdDailyRush(e.target.value)}
                    placeholder={`Global (${rushCfg?.freeDailyLimit ?? 3})`}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">
                    Saved Questions
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={cmdBookmarks}
                    onChange={(e) => setCmdBookmarks(e.target.value)}
                    placeholder={`Global (${rushCfg?.freeBookmarkLimit ?? 15})`}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={cmdBusy}
                  onClick={() => saveUserQuota(true)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold disabled:opacity-50"
                >
                  Reset to Global
                </button>
                <button
                  type="button"
                  disabled={cmdBusy}
                  onClick={() => saveUserQuota(false)}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50"
                >
                  Save User Quota
                </button>
              </div>
            </div>

            {/* 3. Ban Account & Prevent Re-Sign-Up */}
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-4 space-y-3 text-xs">
              <h3 className="font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <Ban className="h-3.5 w-3.5" />
                <span>Account Ban &amp; Re-Sign-Up Lock</span>
              </h3>

              {commandUser.id === profile.id ||
              commandUser.email.toLowerCase() === 'ahmedphamouda@gmail.com' ? (
                <p className="text-slate-600 dark:text-slate-400">
                  Protected administrator accounts cannot be banned or deleted.
                </p>
              ) : commandUser.isBanned ? (
                <div className="space-y-2.5">
                  <p className="text-rose-700 dark:text-rose-300">
                    This account is banned and blocked from signing back in or re-registering.
                    {commandUser.banReason ? ` Reason: "${commandUser.banReason}"` : ''}
                  </p>
                  <button
                    type="button"
                    disabled={cmdBusy}
                    onClick={() => toggleUserBan(commandUser, false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Unban Account</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-slate-600 dark:text-slate-400 mb-1">
                      Ban Reason (shown if they attempt to sign in)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={cmdBanReason}
                      onChange={(e) => setCmdBanReason(e.target.value)}
                      placeholder="e.g., Sharing account, cheating, or policy violation"
                      className="w-full px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={cmdDeleteOnBan}
                      onChange={(e) => setCmdDeleteOnBan(e.target.checked)}
                    />
                    <span>
                      Also wipe profile &amp; study data (email remains blocked from re-signing up)
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={cmdBusy}
                      onClick={() =>
                        toggleUserBan(commandUser, true, cmdBanReason, cmdDeleteOnBan)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>
                        {cmdDeleteOnBan ? 'Ban, Wipe & Block Re-Sign-Up' : 'Ban Account'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* 4. Permanent Delete */}
              {commandUser.id !== profile.id &&
                commandUser.email.toLowerCase() !== 'ahmedphamouda@gmail.com' && (
                  <div className="pt-3 border-t border-rose-200/70 dark:border-rose-900/50 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400 font-medium">
                        Permanent Deletion
                      </span>
                      {cmdDeleteConfirm === 'none' ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setCmdDeleteConfirm('delete')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 font-semibold"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete Only</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCmdDeleteConfirm('delete_block')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-400 dark:border-rose-700 bg-rose-100/70 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-semibold"
                          >
                            <Ban className="h-3 w-3" />
                            <span>Delete &amp; Block Re-Sign-Up</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-rose-700 dark:text-rose-300 font-semibold">
                            {cmdDeleteConfirm === 'delete_block'
                              ? 'Confirm delete & permanent block?'
                              : 'Confirm delete account?'}
                          </span>
                          <button
                            type="button"
                            disabled={cmdBusy}
                            onClick={() =>
                              deleteUserAccount(
                                commandUser,
                                cmdDeleteConfirm === 'delete_block'
                              )
                            }
                            className="px-3 py-1 rounded bg-rose-700 hover:bg-rose-800 text-white font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setCmdDeleteConfirm('none')}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* REFUND CONFIRMATION MODAL */}
      {refundTargetPayment && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="modal-panel w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-amber-600" />
                <span>Mark Payment as Refunded</span>
              </h2>
              <button
                type="button"
                onClick={() => setRefundTargetPayment(null)}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
              <p>
                Mark payment <span className="font-mono font-bold">#{refundTargetPayment.id}</span> for{' '}
                <span className="font-semibold">{refundTargetPayment.userDisplayName}</span> ({refundTargetPayment.email}) as refunded?
              </p>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Plan / Item:</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{refundTargetPayment.description}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Amount paid:</span>
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    {refundTargetPayment.currency === 'USD'
                      ? `$${(refundTargetPayment.amountCents / 100).toFixed(2)}`
                      : `${(refundTargetPayment.amountCents / 100).toFixed(2)} ${refundTargetPayment.currency}`}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium pt-1">
                This records the refund, revokes Pro access right away and stops the student's auto-renewing plan. It does not send money back: refund the payment in the Paddle dashboard (or the Paymob dashboard for an old payment).
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRefundTargetPayment(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={refundingPaymentId === refundTargetPayment.id}
                onClick={async () => {
                  const target = refundTargetPayment;
                  setRefundTargetPayment(null);
                  await refundAdminPayment(target.id, target.email);
                }}
                className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {refundingPaymentId === refundTargetPayment.id ? 'Saving...' : 'Mark as Refunded'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
