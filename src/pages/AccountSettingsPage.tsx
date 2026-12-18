import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Crown,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Save,
  Loader2,
  Scale,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { AccountSecuritySection } from '../components/AccountSecuritySection.tsx';
import {
  FOCUS_SECTION_OPTIONS,
  GRADE_LEVEL_OPTIONS,
  getUpcomingSatExams,
  isKnownSatExamDate,
} from '../lib/satDates.ts';
import type { StudentSurveyItemDTO } from '../lib/surveyTypes.ts';
import {
  getUsernameCooldownStatus,
  validateDisplayName,
} from '../lib/usernameValidation.ts';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';

interface BillingData {
  subscription: {
    plan: 'free' | 'premium';
    planId?: string;
    billingType?: 'one_time' | 'recurring';
    status: string;
    provider: string;
    autoRenew?: boolean;
    startsAt?: string | null;
    expiresAt?: string | null;
    currentPeriodStart?: string | null;
    currentPeriodEnd?: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt?: string | null;
    gracePeriodEndsAt?: string | null;
    inGracePeriod?: boolean;
  };
  isPremium?: boolean;
  inGracePeriod?: boolean;
  payments: Array<{
    id: number;
    planId?: string;
    billingType?: string;
    paymentMethod?: string;
    amountCents: number;
    currency: string;
    status: string;
    description: string;
    paidAt?: string | null;
    createdAt: string;
  }>;
  recurringConfigured?: boolean;
  /** Auto-renewing Paddle plan: next billing date. */
  renewsAt?: string | null;
  /** True when the plan is an auto-renewing Paddle subscription (managed at Paddle). */
  paddleManaged?: boolean;
}

interface SubscriptionHistoryItem {
  id: number;
  planId: string;
  billingType: string;
  status: string;
  eventType: string;
  startsAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

function formatTimeRemaining(endIso?: string | null): string | null {
  if (!endIso) return null;
  const diffMs = new Date(endIso).getTime() - Date.now();
  if (diffMs <= 0) return 'Expired';
  const totalHours = Math.ceil(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h left` : `${days}d left`;
  }
  return `${totalHours}h left`;
}

interface AccountSettingsPageProps {
  onNavigate?: (route: NavRoute) => void;
}

export function AccountSettingsPage({ onNavigate }: AccountSettingsPageProps = {}) {
  const {
    profile,
    subscription,
    isPremium,
    usage,
    apiFetch,
    openAuthModal,
    openTrialModal,
    signInWithGoogle,
    signOut,
    deleteAccount,
    refreshAccount,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [targetScore, setTargetScore] = useState(1450);
  const [previousScore, setPreviousScore] = useState<string>('');
  const [gradeLevel, setGradeLevel] = useState<string>('');
  const [focusSection, setFocusSection] = useState<'balanced' | 'reading-writing' | 'math'>('balanced');
  const [weeklyStudyHours, setWeeklyStudyHours] = useState<number>(8);
  const [studyGoal, setStudyGoal] = useState('');
  const [dailyQuestionGoal, setDailyQuestionGoal] = useState(20);
  const [examSelection, setExamSelection] = useState('');
  const [customExamDate, setCustomExamDate] = useState('');

  const upcomingExams = getUpcomingSatExams();

  const [billing, setBilling] = useState<BillingData | null>(null);
  const [subHistory, setSubHistory] = useState<SubscriptionHistoryItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancelingSub, setCancelingSub] = useState(false);
  const [billingActionBusy, setBillingActionBusy] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [refundPolicyModalOpen, setRefundPolicyModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [copiedSupportEmail, setCopiedSupportEmail] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [assignedSurveys, setAssignedSurveys] = useState<StudentSurveyItemDTO[]>([]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setTargetScore(profile.targetScore);
      setPreviousScore(
        profile.previousScore !== null && profile.previousScore !== undefined
          ? String(profile.previousScore)
          : ''
      );
      setGradeLevel(profile.gradeLevel || '');
      setFocusSection(profile.focusSection || 'balanced');
      setWeeklyStudyHours(profile.weeklyStudyHours ?? 8);
      setStudyGoal(profile.studyGoal);
      setDailyQuestionGoal(profile.dailyQuestionGoal);
      if (profile.examDate) {
        if (isKnownSatExamDate(profile.examDate)) {
          setExamSelection(profile.examDate);
          setCustomExamDate('');
        } else {
          setExamSelection('custom');
          setCustomExamDate(profile.examDate);
        }
      } else {
        setExamSelection('');
        setCustomExamDate('');
      }
    }
  }, [profile]);

  const loadBilling = useCallback(async () => {
    if (!profile) return;
    try {
      const [billingRes, historyRes] = await Promise.all([
        apiFetch<BillingData>('/api/account/billing'),
        apiFetch<{ history: SubscriptionHistoryItem[] }>('/api/subscriptions/history').catch(() => ({
          history: [],
        })),
      ]);
      setBilling(billingRes);
      setSubHistory(Array.isArray(historyRes.history) ? historyRes.history : []);
    } catch (err) {
      console.error('Billing load failed:', err);
    }
  }, [apiFetch, profile]);

  const loadAssignedSurveys = useCallback(async () => {
    if (!profile) {
      setAssignedSurveys([]);
      return;
    }
    try {
      const res = await apiFetch<{ surveys: StudentSurveyItemDTO[] }>('/api/account/surveys');
      setAssignedSurveys(res.surveys);
    } catch (err) {
      console.error('Assigned surveys load failed:', err);
    }
  }, [apiFetch, profile]);

  useEffect(() => {
    loadBilling();
    loadAssignedSurveys();
  }, [loadAssignedSurveys, loadBilling]);

  useEffect(() => {
    const onUpdated = () => loadAssignedSurveys();
    window.addEventListener('satly:surveys-updated', onUpdated);
    return () => window.removeEventListener('satly:surveys-updated', onUpdated);
  }, [loadAssignedSurveys]);

  const usernameCooldown = getUsernameCooldownStatus(profile?.usernameUpdatedAt, profile?.role);
  const usernameCheck = profile
    ? validateDisplayName(displayName, { isAdmin: profile.role === 'admin' })
    : { valid: true, normalized: displayName.trim() };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameCooldown.isLocked && !usernameCheck.valid) {
      setError(usernameCheck.error || 'Please choose a valid username.');
      return;
    }
    const parsedPrevScore =
      previousScore.trim() === '' ? null : Number(previousScore.trim());
    if (
      parsedPrevScore !== null &&
      (Number.isNaN(parsedPrevScore) || parsedPrevScore < 400 || parsedPrevScore > 1600)
    ) {
      setError('Previous score must be between 400 and 1600 (or left blank).');
      return;
    }
    const resolvedExamDate =
      examSelection === 'custom'
        ? customExamDate.trim() || null
        : examSelection.trim() || null;

    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/account/me', {
        method: 'PATCH',
        body: JSON.stringify({
          ...(usernameCooldown.isLocked ? {} : { displayName: usernameCheck.normalized }),
          targetScore: Number(targetScore),
          previousScore: parsedPrevScore,
          gradeLevel: gradeLevel || null,
          focusSection,
          weeklyStudyHours: Math.min(60, Math.max(1, Number(weeklyStudyHours) || 8)),
          studyGoal: studyGoal.trim(),
          dailyQuestionGoal: Number(dailyQuestionGoal),
          examDate: resolvedExamDate,
        }),
      });
      // The PATCH already saved everything. Reloading the whole account (security, usage,
      // subscription...) is slow, so it runs in the background instead of holding the button.
      void refreshAccount().catch(() => {});
      setFeedback('Profile settings updated.');
      setTimeout(() => setFeedback(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleGoToSubscribe = () => {
    if (onNavigate) {
      onNavigate('subscribe');
    } else if (typeof window !== 'undefined') {
      window.location.hash = 'subscribe';
    }
  };

  const handleCancelSubscription = async () => {
    setCancelingSub(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/subscriptions/cancel', { method: 'POST' });
      setCancelConfirmOpen(false);
      await loadBilling();
      void refreshAccount().catch(() => {});
      setFeedback(
        'Cancellation scheduled. Future auto-renewals are stopped and your Premium access remains active through the end of your paid period.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel subscription.');
    } finally {
      setCancelingSub(false);
    }
  };

  // Auto-renewing Paddle plan: undo a scheduled cancel, or open Paddle's billing page
  // (payment method, invoices, cancel) in a new tab.
  const handleKeepPlan = async () => {
    setBillingActionBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/payments/paddle/resume', { method: 'POST' });
      await loadBilling();
      await refreshAccount();
      setFeedback('Your plan will renew automatically again.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not keep your plan.');
    } finally {
      setBillingActionBusy(false);
    }
  };

  const handleManageBilling = async () => {
    setBillingActionBusy(true);
    setError(null);
    const popup = window.open('', '_blank');
    try {
      const res = await apiFetch<{ url: string }>('/api/payments/paddle/portal', { method: 'POST' });
      if (popup) {
        popup.opener = null;
        popup.location.href = res.url;
      } else {
        window.location.href = res.url;
      }
    } catch (err) {
      popup?.close();
      setError(err instanceof Error ? err.message : 'Could not open billing management.');
    } finally {
      setBillingActionBusy(false);
    }
  };

  const handleStartFreeTrial = () => {
    setError(null);
    setFeedback(null);
    openTrialModal(async () => {
      await loadBilling();
      setFeedback('Your 3-Day Free Trial is now active! Enjoy unlimited SatlyPrep Pro access.');
    });
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAccount();
      setDeleteModalOpen(false);
      setDeleteConfirmText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete account.');
      setDeleteModalOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (!profile) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-8">
        <Settings className="h-10 w-10 text-blue-600 mx-auto mb-3" />
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Sign in to Manage Account &amp; Plan
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6">
          Customize your Digital SAT score goal, security settings, and SatlyPrep subscription.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => openAuthModal('signin')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In / Create Account</span>
          </button>
          <button
            onClick={signInWithGoogle}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <span>Continue with Google</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Profile, Goals &amp; Membership
        </p>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white mt-1">
          Account Settings
        </h1>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30 p-4 text-sm text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Profile & Study Targets */}
      <form
        onSubmit={saveProfile}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Profile &amp; SAT Goals
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('satly:open-survey'))}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors"
            >
              <Sparkles className="h-3 w-3" />
              <span>Open Study Survey</span>
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400">{profile.email}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="account-settings-username" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Username
              </label>
              {usernameCooldown.isLocked && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Lock className="h-3 w-3" />
                  <span>Locked · {usernameCooldown.remainingLabel} left</span>
                </span>
              )}
            </div>
            <input
              id="account-settings-username"
              type="text"
              required
              maxLength={40}
              disabled={usernameCooldown.isLocked}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={`w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm disabled:opacity-60 disabled:cursor-not-allowed ${
                !usernameCooldown.isLocked && displayName.trim().length > 0 && !usernameCheck.valid
                  ? 'border-rose-400 dark:border-rose-700'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            />
            {usernameCooldown.isLocked ? (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                Students can edit their username once every 14 days ({usernameCooldown.remainingLabel} remaining). Only an admin can change it sooner.
              </p>
            ) : displayName.trim().length > 0 && !usernameCheck.valid ? (
              <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                {usernameCheck.error}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                2–40 characters. Once changed, locked for 14 days for students.
              </p>
            )}
          </div>

          {/* items-end keeps both boxes level when the longer label wraps on a phone. */}
          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label htmlFor="account-settings-wanted-score-400-1600" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Wanted Score (400–1600)
              </label>
              <input
                id="account-settings-wanted-score-400-1600"
                type="number"
                min={400}
                max={1600}
                step={10}
                value={targetScore}
                onChange={(e) => setTargetScore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="account-settings-last-score-optional" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Last Score (Optional)
              </label>
              <input
                id="account-settings-last-score-optional"
                type="number"
                min={400}
                max={1600}
                step={10}
                placeholder="None yet"
                value={previousScore}
                onChange={(e) => setPreviousScore(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="account-settings-next-sat-exam-day" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Next SAT Exam Day
            </label>
            <select
              id="account-settings-next-sat-exam-day"
              value={examSelection}
              onChange={(e) => setExamSelection(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {upcomingExams.map((ex) => (
                <option key={ex.date} value={ex.date}>
                  {ex.label} ({ex.status === 'official' ? 'Official' : 'Anticipated'} · {ex.daysUntil}d left)
                </option>
              ))}
              <option value="custom">School Day SAT / Custom Date</option>
              <option value="">Not registered yet / Undecided</option>
            </select>
            {examSelection === 'custom' && (
              <input
                aria-label="Your SAT date"
                type="date"
                value={customExamDate}
                onChange={(e) => setCustomExamDate(e.target.value)}
                className="mt-2 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="account-settings-daily-question-goal" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Daily Question Goal
              </label>
              <input
                id="account-settings-daily-question-goal"
                type="number"
                min={5}
                max={200}
                value={dailyQuestionGoal}
                onChange={(e) => setDailyQuestionGoal(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="account-settings-weekly-study-hours" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Weekly Study Hours
              </label>
              <input
                id="account-settings-weekly-study-hours"
                type="number"
                min={1}
                max={60}
                value={weeklyStudyHours}
                onChange={(e) => setWeeklyStudyHours(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="account-settings-grade-level" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Grade Level
            </label>
            <select
              id="account-settings-grade-level"
              value={gradeLevel}
              onChange={(e) => setGradeLevel(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              <option value="">Select grade level</option>
              {GRADE_LEVEL_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="account-settings-priority-focus-area" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Priority Focus Area
            </label>
            <select
              id="account-settings-priority-focus-area"
              value={focusSection}
              onChange={(e) =>
                setFocusSection(e.target.value as 'balanced' | 'reading-writing' | 'math')
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {FOCUS_SECTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="account-settings-study-goal" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Study Goal
            </label>
            <input
              id="account-settings-study-goal"
              type="text"
              value={studyGoal}
              onChange={(e) => setStudyGoal(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-70 text-white text-sm font-semibold"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>

      {/* Assigned Custom Surveys */}
      {assignedSurveys.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Surveys ({assignedSurveys.length})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Complete any pending surveys or view your submitted answers.
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {assignedSurveys.map((s) => (
              <div
                key={s.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {s.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {s.questions.length} question{s.questions.length === 1 ? '' : 's'} ·{' '}
                    {s.myResponse ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Submitted {new Date(s.myResponse.submittedAt).toLocaleDateString()}
                      </span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">
                        Pending Response
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('satly:open-custom-survey', {
                        detail: { surveyId: s.id },
                      })
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {s.myResponse
                    ? s.allowEdit
                      ? 'Edit Answers'
                      : 'View Answers'
                    : 'Take Survey'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Freemium vs Premium Comparison */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
        {(() => {
          const activeSub = billing?.subscription || subscription;
          // Auto-renewing Paddle plans show their real billing date (the server keeps a short buffer on access).
          const periodEnd = billing?.renewsAt || activeSub?.currentPeriodEnd || activeSub?.expiresAt || null;
          const paddleManaged = Boolean(billing?.paddleManaged);
          const remaining = formatTimeRemaining(periodEnd);
          const isTrialing = isPremium && activeSub?.status === 'trialing';
          const isRecurring = activeSub?.billingType === 'recurring';
          const isPastDue = activeSub?.status === 'past_due';
          const isGraceActive = Boolean(activeSub?.inGracePeriod || billing?.inGracePeriod || (isPremium && isPastDue));
          const isTimed = isPremium && !isTrialing && Boolean(periodEnd);
          const planLabel = isTrialing && paddleManaged
            ? activeSub?.cancelAtPeriodEnd
              ? 'SatlyPrep Pro Free Trial (Cancelled · Ends with the trial, no charge)'
              : 'SatlyPrep Pro Free Trial (Auto-renewing plan starts when the trial ends)'
            : isTrialing
            ? activeSub?.cancelAtPeriodEnd
              ? '3-Day Free Trial (Cancels at period end)'
              : '3-Day Free Trial (Full Premium)'
            : isPastDue && isGraceActive
            ? 'SatlyPrep Pro Recurring (Payment Past Due — Grace Period Active)'
            : isRecurring && isPremium
            ? activeSub?.cancelAtPeriodEnd || !activeSub?.autoRenew
              ? 'SatlyPrep Pro Recurring (Auto-Renew Off · Ends at Period End)'
              : 'SatlyPrep Pro Recurring (Auto-Renew On)'
            : isTimed
            ? activeSub?.cancelAtPeriodEnd
              ? 'Timed SatlyPrep Pro Pass (Cancels at period end)'
              : 'One-Time SatlyPrep Pro Pass'
            : isPremium
            ? 'SatlyPrep Premium (Unlimited)'
            : activeSub?.status === 'suspended'
            ? 'SatlyPrep Free (Subscription suspended after unpaid renewal)'
            : activeSub?.status === 'refunded'
            ? 'SatlyPrep Free (Payment refunded)'
            : activeSub?.status === 'canceled'
            ? 'SatlyPrep Free (Subscription canceled)'
            : activeSub?.status === 'expired'
            ? 'SatlyPrep Free (Previous pass expired)'
            : 'SatlyPrep Free';

          return (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Crown className={`h-4 w-4 ${isPremium ? 'text-amber-500' : 'text-slate-400'}`} />
                    <span>Subscription &amp; Billing</span>
                    {isRecurring && isPremium && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider ${
                          activeSub?.autoRenew && !activeSub?.cancelAtPeriodEnd
                            ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {activeSub?.autoRenew && !activeSub?.cancelAtPeriodEnd
                          ? 'Auto-Renew On'
                          : 'Cancels at Period End'}
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Current Plan:{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">{planLabel}</span>
                    {isPremium && periodEnd && (
                      <span className="inline-flex items-center gap-1 ml-2 text-blue-600 dark:text-blue-400 font-medium tabular-nums">
                        <Clock className="h-3 w-3" />
                        {remaining} ·{' '}
                        {activeSub?.autoRenew && !activeSub?.cancelAtPeriodEnd
                          ? 'Next renewal'
                          : activeSub?.cancelAtPeriodEnd
                          ? 'Ends'
                          : 'Expires'}{' '}
                        {new Date(periodEnd).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    )}
                    {usage && !isPremium && (
                      <span>
                        {' '}
                        · Today: {usage.dailyQuestionAttempts}/{usage.dailyQuestionLimit} questions ·{' '}
                        {usage.dailyRushSessions}/{usage.dailyRushLimit} FLASH · {usage.bookmarkCount}/
                        {usage.bookmarkLimit} saved
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                {paddleManaged && (activeSub?.status !== 'canceled') && (
                  <button
                    type="button"
                    onClick={handleManageBilling}
                    disabled={billingActionBusy}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    Manage billing
                  </button>
                )}
                {isPremium && paddleManaged && billing?.subscription.cancelAtPeriodEnd && (
                  <button
                    type="button"
                    onClick={handleKeepPlan}
                    disabled={billingActionBusy}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    Keep my plan
                  </button>
                )}
                {isPremium &&
                  (billing?.subscription.provider === 'paymob' || billing?.subscription.provider === 'paddle') &&
                  !billing?.subscription.cancelAtPeriodEnd && (
                    <button
                      type="button"
                      onClick={() => setCancelConfirmOpen((prev) => !prev)}
                      className="px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                    >
                      Cancel subscription
                    </button>
                  )}
                </div>
              </div>

              {isGraceActive && activeSub?.gracePeriodEndsAt && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
                  <div>
                    <p className="font-semibold">
                      Recurring Renewal Failed — Grace Period Active
                    </p>
                    <p className="mt-0.5">
                      Your Premium access stays active until{' '}
                      <span className="font-semibold">
                        {new Date(activeSub.gracePeriodEndsAt).toLocaleString()}
                      </span>
                      . Please renew or update your payment method before then to avoid suspension.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={paddleManaged ? handleManageBilling : handleGoToSubscribe}
                    className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
                  >
                    {paddleManaged ? 'Update payment method' : 'Renew Plan'}
                  </button>
                </div>
              )}

              {activeSub?.status === 'suspended' && !isPremium && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-300">
                  <div>
                    <p className="font-semibold">Subscription Suspended</p>
                    <p className="mt-0.5">
                      Your recurring billing cycle was suspended after the grace period expired without a successful charge.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGoToSubscribe}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shrink-0"
                  >
                    Resubscribe
                  </button>
                </div>
              )}

              {cancelConfirmOpen && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <p className="text-slate-700 dark:text-slate-200">
                    Cancel your subscription? You won’t be charged again, and Pro stays on until{' '}
                    <span className="font-semibold">
                      {periodEnd ? new Date(periodEnd).toLocaleDateString() : 'period end'}
                    </span>
                    .
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={cancelingSub}
                      onClick={() => setCancelConfirmOpen(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Keep plan
                    </button>
                    <button
                      type="button"
                      disabled={cancelingSub}
                      onClick={handleCancelSubscription}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold"
                    >
                      {cancelingSub && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{cancelingSub ? 'Canceling...' : 'Yes, cancel subscription'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-slate-900 dark:text-white">Free Plan</h3>
              <span className="font-mono text-sm font-bold text-slate-700 dark:text-slate-300">$0</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> {usage?.dailyQuestionLimit ?? 25} practice questions per day
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> {usage?.dailyRushLimit ?? 3} Timed Questions (FLASH) sessions per day
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> Save up to {usage?.bookmarkLimit ?? 15} questions
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> Full-Length Practice Test #1
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 p-5 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-3">
                <h3 className="font-display font-bold text-slate-900 dark:text-white">SatlyPrep Pro</h3>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Monthly, 3, 6 or 12 months
                </span>
              </div>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 mb-5">
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" /> Unlimited Question Bank practice &amp; insights
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" /> Unlimited Timed Questions (FLASH)
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" /> Save unlimited questions &amp; review mistakes
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" /> All Full-Length Practice Tests
                </li>
              </ul>
            </div>

            {!isPremium && (
              <div className="space-y-2.5">
                {!profile.trialUsed && profile.trialEligible !== false ? (
                  <button
                    onClick={handleStartFreeTrial}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Start 3-Day Free Trial (72 Hours)</span>
                  </button>
                ) : (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                    {profile.trialIneligibleReason || 'Your 3-day free trial has been used.'}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleGoToSubscribe}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <span>Subscribe</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <div className="rounded-lg border border-blue-200/80 dark:border-blue-800/70 bg-white dark:bg-slate-900 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>Payment issues?</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText('satlysupport@gmail.com');
                        setCopiedSupportEmail(true);
                        setTimeout(() => setCopiedSupportEmail(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copiedSupportEmail ? 'Copied' : 'Copy Email'}</span>
                    </button>
                  </div>
                  <p className="leading-relaxed">
                    For payment issues, contact{' '}
                    <a
                      href="mailto:satlysupport@gmail.com"
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      satlysupport@gmail.com
                    </a>{' '}
                    with your account email and payment receipt.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Payment History */}
        {billing && billing.payments.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
              Payment History
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {billing.payments.map((p) => {
                const curr = (p.currency || 'EGP').toUpperCase();
                return (
                  <div
                    key={p.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {p.description.replace(/ (\(|days )via Paymob\)/, (_, a) => (a === '(' ? '' : ' days)')).trim()}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 ml-2">
                        · {p.billingType === 'recurring' ? 'Recurring' : 'One-Time'}
                        {p.paymentMethod && p.paymentMethod !== 'paymob' ? ` (${p.paymentMethod})` : ''} ·{' '}
                        {new Date(p.paidAt || p.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="font-mono font-semibold tabular-nums flex items-center gap-2">
                      <span>
                        {curr === 'USD'
                          ? `$${(p.amountCents / 100).toFixed(2)}`
                          : `${(p.amountCents / 100).toFixed(2)} ${curr}`}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-sans font-semibold ${
                          p.status === 'succeeded'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : p.status === 'refunded'
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                            : p.status === 'pending'
                            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Subscription Lifecycle History */}
        {subHistory.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
              Subscription History
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {subHistory.slice(0, 15).map((entry) => (
                <div
                  key={entry.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold capitalize text-slate-800 dark:text-slate-200">
                      {entry.eventType.replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 ml-2">
                      · {entry.planId} ({entry.billingType === 'recurring' ? 'Recurring' : 'One-Time'})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {entry.expiresAt
                      ? `Valid until ${new Date(entry.expiresAt).toLocaleDateString()} · `
                      : ''}
                    {new Date(entry.createdAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* REFUND POLICY & GUARANTEE SECTION */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Refund Policy (14d Multi-Month · 5d Exam · 3d 1-Month)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Eligible for 14-day refund on multi-month passes, 5-day on exam passes, and 3-day on the 1-month plan. Learn about criteria and support.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRefundPolicyModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0 shadow-xs transition-colors"
          >
            View Refund Policy
          </button>
        </div>
      </section>

      {/* Account Security, Sessions & Admin 2FA */}
      <AccountSecuritySection />

      {/* Account Session & Danger Zone */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Account Actions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Sign out of your current session or permanently delete your SatlyPrep account and all stored practice records.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span>Log out</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmText('');
              setDeleteModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 transition-colors"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete Account</span>
          </button>
        </div>
      </section>

      {/* Legal & Non-Affiliation Notice */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-6 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-900 dark:text-white">
          <Scale className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <span>Legal &amp; Non-Affiliation Disclaimer</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          SatlyPrep is a standalone, independent educational website and is not connected to, partnered with, or related to any other websites. SatlyPrep is not affiliated with, endorsed by, sponsored by, or associated with the College Board or the official SAT® examination. SAT® is a registered trademark of the College Board, which was not involved in the production of, and does not endorse, this platform. All practice questions and score estimates are provided solely for educational self-study.
        </p>
      </section>

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => !deleting && setDeleteModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="delete-account-title"
                    className="text-base font-display font-bold text-slate-900 dark:text-white"
                  >
                    Delete Account Permanently
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    This action cannot be undone
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Cancel deletion"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Deleting your account will permanently erase your profile ({profile.email}), Question Bank history, FLASH runs, Full-Length Test scores, bookmarks, study plan, and subscription status.
            </p>

            <div>
              <label htmlFor="account-settings-type-delete-to-confirm" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Type <span className="font-mono font-bold text-rose-600 dark:text-rose-400">DELETE</span> to confirm
              </label>
              <input
                id="account-settings-type-delete-to-confirm"
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                disabled={deleting}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleDeleteAccount}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleting ? 'Deleting...' : 'Permanently Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REFUND POLICY MODAL */}
      {refundPolicyModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Refund policy"
        >
          <EscapeToClose onClose={() => setRefundPolicyModalOpen(false)} />
          <div className="modal-panel w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
                  <Scale className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                    SatlyPrep Refund Policy &amp; Guidelines
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Transparent criteria, timeframes, and step-by-step refund support.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRefundPolicyModalOpen(false)}
                aria-label="Close refund policy"
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 space-y-1">
                <h3 className="font-semibold text-blue-900 dark:text-blue-200">
                  Money-Back Guarantee (14 Days for Multi-Month / 5 Days for Exam Passes / 3 Days for 1-Month)
                </h3>
                <p className="text-blue-800/90 dark:text-blue-300">
                  We want you to succeed on the SAT. Eligible purchases are backed by our refund policy: 14 calendar days for multi-month passes, 5 calendar days for exam passes, and 3 calendar days for the 1-month plan.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-display font-bold text-slate-900 dark:text-white text-sm">
                  1. Eligibility Criteria &amp; Timeframes
                </h4>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-400">
                  <li className="flex items-start gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">1-Month Plan:</span> Eligible for a full refund within <span className="font-semibold">3 calendar days</span> of initial purchase.
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">Exam Passes:</span> Eligible for a full refund within <span className="font-semibold">5 calendar days</span> of initial purchase.
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">Multi-Month Passes (3, 6, 12 Months):</span> Eligible for a full refund within <span className="font-semibold">14 calendar days</span> of initial purchase.
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">Account Standing:</span> Accounts in good standing without violations of our Terms of Service.
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">Your legal rights:</span> This policy is in addition to, and doesn’t limit, your rights under consumer protection law. Billing errors are always refunded.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="font-display font-bold text-slate-900 dark:text-white text-sm">
                  2. Step-by-Step Request Process
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-1">
                    <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-blue-600 text-white font-mono text-[11px] font-bold">1</span>
                    <h5 className="font-semibold text-slate-900 dark:text-white">Check Details</h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Locate your Transaction ID or Order Reference in your Payment History below.</p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-1">
                    <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-blue-600 text-white font-mono text-[11px] font-bold">2</span>
                    <h5 className="font-semibold text-slate-900 dark:text-white">Contact Support</h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Email our support team with your account email and order details.</p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 space-y-1">
                    <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-blue-600 text-white font-mono text-[11px] font-bold">3</span>
                    <h5 className="font-semibold text-slate-900 dark:text-white">Funds Returned</h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Upon verification, funds are returned to your card/wallet in 3-5 days.</p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-display font-bold text-slate-900 dark:text-white text-sm">
                  3. Automated Support Contact
                </h4>
                <p className="text-slate-600 dark:text-slate-400">
                  Ready to request your refund or have questions about your billing? Click below to open an automated support email pre-formatted with your details.
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-3">
                  <a
                    href={`mailto:satlysupport@gmail.com?subject=${encodeURIComponent(
                      `Refund Request - Account ${profile?.email || ''}`
                    )}&body=${encodeURIComponent(
                      `Hello SatlyPrep Support,\n\nI would like to request a refund for my recent SatlyPrep Pro purchase.\n\nAccount Email: ${
                        profile?.email || ''
                      }\nUser ID: ${profile?.id || ''}\nTransaction ID / Order Reference: (Check Payment History below)\nReason for Refund: \n\nThank you!`
                    )}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Mail className="h-4 w-4" />
                    <span>Contact Support &amp; Request Refund</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText('satlysupport@gmail.com');
                      setCopiedSupportEmail(true);
                      setTimeout(() => setCopiedSupportEmail(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {copiedSupportEmail ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedSupportEmail ? 'Copied Email!' : 'Copy Support Email'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRefundPolicyModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Close Policy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
