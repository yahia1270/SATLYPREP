import React, { useCallback, useEffect, useState } from 'react';
import { pluralize } from '../lib/pluralize.ts';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Gift,
  Link2,
  LogIn,
  RefreshCw,
  Share2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import {
  REFERRAL_MAX_PER_USER,
  REFERRAL_REQUIRED_QUESTIONS,
  REFERRAL_REWARD_DAYS,
  buildReferralInviteUrl,
  normalizeReferralCode,
} from '../lib/referrals.ts';

interface ReferralSignupRow {
  id: number;
  displayName: string;
  maskedEmail: string;
  codeUsed: string;
  rewardDaysGranted: number;
  questionsSolved: number;
  requiredQuestions: number;
  status: 'pending' | 'credited' | 'capped' | string;
  creditedAt: string | null;
  createdAt: string;
}

interface ReferralDashboardData {
  activeCode: string | null;
  codeCreatedAt: string | null;
  rewardDaysPerSignup: number;
  requiredQuestions: number;
  maxReferrals: number;
  remainingReferrals: number;
  limitReached: boolean;
  totalSignups: number;
  qualifiedSignups: number;
  pendingSignups: number;
  totalDaysEarned: number;
  alreadyReferred: boolean;
  canClaimReferral: boolean;
  referredBy: {
    codeUsed: string;
    status: 'pending' | 'credited' | string;
    rewardDaysGranted: number;
    questionsSolved: number;
    requiredQuestions: number;
    joinedAt: string;
    creditedAt: string | null;
  } | null;
  subscription: {
    plan: 'free' | 'premium';
    status: string;
    provider: string;
    currentPeriodEnd?: string | null;
  };
  signups: ReferralSignupRow[];
}

interface ReferralPageProps {
  onNavigate?: (route: NavRoute) => void;
}

function formatRemainingTime(endIso?: string | null): string | null {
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

export function ReferralPage({ onNavigate }: ReferralPageProps) {
  const {
    profile,
    isPremium,
    subscription,
    pendingReferralCode,
    apiFetch,
    refreshAccount,
    signInWithGoogle,
  } = useAuth();

  const [data, setData] = useState<ReferralDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);
  const [claimCodeInput, setClaimCodeInput] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [pendingInviteInfo, setPendingInviteInfo] = useState<{
    code: string;
    referrerDisplayName: string;
    rewardDaysPerSignup: number;
    requiredQuestions: number;
    limitReached?: boolean;
    errorMessage?: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReferrals = useCallback(async () => {
    if (!profile) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ReferralDashboardData>('/api/account/referrals');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load referral information.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, profile]);

  useEffect(() => {
    loadReferrals();
  }, [loadReferrals]);

  useEffect(() => {
    if (!pendingReferralCode || profile) {
      setPendingInviteInfo(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/account/referrals/validate/${encodeURIComponent(pendingReferralCode)}`)
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (cancelled || !payload) return;
        if (res.ok && payload.valid) {
          setPendingInviteInfo({
            code: payload.code,
            referrerDisplayName: payload.referrerDisplayName || 'a SatlyPrep student',
            rewardDaysPerSignup: Number(payload.rewardDaysPerSignup) || REFERRAL_REWARD_DAYS,
            requiredQuestions: Number(payload.requiredQuestions ?? REFERRAL_REQUIRED_QUESTIONS),
          });
        } else if (payload.limitReached) {
          setPendingInviteInfo({
            code: pendingReferralCode,
            referrerDisplayName: 'this inviter',
            rewardDaysPerSignup: REFERRAL_REWARD_DAYS,
            requiredQuestions: REFERRAL_REQUIRED_QUESTIONS,
            limitReached: true,
            errorMessage:
              payload.error ||
              `This invite link has reached the maximum of ${REFERRAL_MAX_PER_USER} referrals.`,
          });
        }
      })
      .catch(() => {
        // Ignore validation failure for preview banner
      });
    return () => {
      cancelled = true;
    };
  }, [pendingReferralCode, profile]);

  const handleGenerateLink = async (regenerate = false) => {
    setGenerating(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ activeCode: string }>('/api/account/referrals/generate', {
        method: 'POST',
        body: JSON.stringify({ regenerate }),
      });
      await loadReferrals();
      setFeedback(
        regenerate
          ? `New unique invite link generated (${res.activeCode}).`
          : 'Your unique invite link is ready to share.'
      );
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate invite link.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (text: string, type: 'link' | 'code') => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setError('Could not copy to clipboard. Please copy manually.');
    }
  };

  const handleShare = async (inviteUrl: string) => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on SatlyPrep',
          text: 'Practice Digital SAT questions, Timed Questions, and full-length practice tests on SatlyPrep.',
          url: inviteUrl,
        });
        return;
      } catch {
        // Fall through to copy on cancel or unsupported share target
      }
    }
    await handleCopy(inviteUrl, 'link');
  };

  const handleClaimManualCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeReferralCode(claimCodeInput);
    if (!clean) {
      setError('Please enter an invite code.');
      return;
    }
    setClaiming(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        claimed: boolean;
        status: 'pending' | 'credited';
        rewardDaysGranted: number;
        rewardDaysPerSignup: number;
        requiredQuestions: number;
        questionsSolved: number;
        referrerDisplayName: string;
      }>('/api/account/referrals/claim', {
        method: 'POST',
        body: JSON.stringify({ code: clean }),
      });
      setClaimCodeInput('');
      await Promise.all([loadReferrals(), refreshAccount()]);
      if (res.status === 'credited') {
        setFeedback(
          `Invite code applied! Both you and ${res.referrerDisplayName} earned +${pluralize(res.rewardDaysGranted, 'day')} of SatlyPrep Pro!`
        );
      } else {
        const remaining = Math.max(0, res.requiredQuestions - res.questionsSolved);
        setFeedback(
          `Invite code linked to ${res.referrerDisplayName}! Solve ${remaining} more question${remaining === 1 ? '' : 's'} (${res.questionsSolved}/${res.requiredQuestions}) so both of you unlock +${res.rewardDaysPerSignup} days of SatlyPrep Pro.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply invite code.');
    } finally {
      setClaiming(false);
    }
  };

  if (!profile) {
    const guestRewardDays = pendingInviteInfo?.rewardDaysPerSignup ?? REFERRAL_REWARD_DAYS;
    const guestReqQuestions = pendingInviteInfo?.requiredQuestions ?? REFERRAL_REQUIRED_QUESTIONS;
    return (
      <div className="max-w-2xl mx-auto mt-6 space-y-5">
        {pendingInviteInfo && (
          <div
            className={`rounded-2xl border p-5 space-y-1.5 ${
              pendingInviteInfo.limitReached
                ? 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                : 'border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30'
            }`}
          >
            <p
              className={`text-xs font-semibold ${
                pendingInviteInfo.limitReached
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-blue-700 dark:text-blue-300'
              }`}
            >
              {pendingInviteInfo.limitReached
                ? `Invite Limit Reached · Code ${pendingInviteInfo.code}`
                : `Pending Referral Invite · Code ${pendingInviteInfo.code}`}
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-100">
              {pendingInviteInfo.limitReached ? (
                pendingInviteInfo.errorMessage
              ) : (
                <>
                  You were invited by{' '}
                  <span className="font-semibold">{pendingInviteInfo.referrerDisplayName}</span>. Sign in to create your SatlyPrep account
                  {guestReqQuestions > 0
                    ? ` and solve at least ${guestReqQuestions} questions—both of you will get +${guestRewardDays} days of SatlyPrep Pro!`
                    : `—both of you will get +${guestRewardDays} days of SatlyPrep Pro!`}
                </>
              )}
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-4">
          <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <Gift className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white text-balance">
              Invite Friends &amp; You Both Get Pro
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              Sign in with Google to get your personal invite link. Up to {REFERRAL_MAX_PER_USER} friends can join—and when a friend signs up
              {guestReqQuestions > 0 ? ` and solves ${guestReqQuestions} questions` : ''}, you both earn +{guestRewardDays} days of SatlyPrep Pro!
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign in with Google</span>
          </button>
        </div>
      </div>
    );
  }

  const activeSub = data?.subscription || subscription;
  const periodEnd = activeSub?.currentPeriodEnd || null;
  const remainingLabel = formatRemainingTime(periodEnd);
  const rewardDaysPerSignup = data?.rewardDaysPerSignup ?? REFERRAL_REWARD_DAYS;
  const requiredQuestions = data?.requiredQuestions ?? REFERRAL_REQUIRED_QUESTIONS;
  const maxReferrals = data?.maxReferrals ?? REFERRAL_MAX_PER_USER;
  const qualifiedSignups = data?.qualifiedSignups ?? 0;
  const limitReached = data?.limitReached ?? qualifiedSignups >= maxReferrals;
  const inviteUrl = data?.activeCode ? buildReferralInviteUrl(data.activeCode) : '';

  const membershipSummary = isPremium
    ? periodEnd
      ? `Pro (${remainingLabel || 'Active'})`
      : 'Pro (Unlimited)'
    : 'Free Plan';

  return (
    <div className="max-w-5xl space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Invite &amp; Earn Membership Rewards
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-1 text-balance">
            Referral Program
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Share your link with up to{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {maxReferrals} friends
            </span>
            . For each friend who signs up
            {requiredQuestions > 0 ? ` and solves ${requiredQuestions} questions` : ''},{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              you both get +{rewardDaysPerSignup} days of SatlyPrep Pro
            </span>
            !
          </p>
        </div>

        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate(isPremium ? 'settings' : 'subscribe')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Crown className="h-3.5 w-3.5 text-amber-500" />
            <span>{isPremium ? 'View Membership' : 'Explore Pro Plans'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* 3-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Referrals Used</span>
            <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-2">
            {loading && !data ? '—' : `${qualifiedSignups} / ${maxReferrals}`}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {data
              ? limitReached
                ? `Limit of ${maxReferrals} referrals reached`
                : `${data.remainingReferrals} remaining · ${data.pendingSignups} pending`
              : `Max ${maxReferrals} referrals per account`}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Pro Days Earned</span>
            <Gift className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-2">
            {loading && !data ? '—' : `+${pluralize(data?.totalDaysEarned ?? 0, 'day')}`}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            +{rewardDaysPerSignup} days for you &amp; your friend
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Current Membership</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-2 truncate">
            {membershipSummary}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums truncate">
            {isPremium && periodEnd
              ? `Valid through ${new Date(periodEnd).toLocaleDateString()}`
              : isPremium
              ? 'Unlimited Pro access active'
              : `Earn +${rewardDaysPerSignup}d Pro each`}
          </p>
        </div>
      </div>

      {/* Invite Link Generator Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Link2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Your Unique Invite Link</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Share this link with up to {maxReferrals} friends. Once they qualify, both you and your friend receive +{rewardDaysPerSignup} days of SatlyPrep Pro!
            </p>
          </div>

          {data?.activeCode && !limitReached && (
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerateLink(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
              <span>{generating ? 'Generating...' : 'Generate New Link'}</span>
            </button>
          )}
        </div>

        {loading && !data ? (
          <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : limitReached ? (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
            You&apos;ve reached the maximum of <span className="font-semibold">{maxReferrals} referrals</span> and earned{' '}
            <span className="font-semibold">+{pluralize(data?.totalDaysEarned ?? 0, 'day')}</span> of SatlyPrep Pro!
          </div>
        ) : !data?.activeCode ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              You haven&apos;t created an invite link yet. Generate your personal link in one click to invite up to {maxReferrals} friends.
            </p>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGenerateLink(false)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Gift className="h-4 w-4" />
              <span>{generating ? 'Generating Link...' : 'Generate Unique Invite Link'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Your unique referral invite link"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs sm:text-sm text-slate-800 dark:text-slate-100 select-all"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(inviteUrl, 'link')}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {copiedType === 'link' ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied Link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleShare(inviteUrl)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Invite Code:{' '}
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {data.activeCode}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleCopy(data.activeCode!, 'code')}
                className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
              >
                {copiedType === 'code' ? 'Code copied' : 'Copy code'}
              </button>
              {data.codeCreatedAt && (
                <span>· Active since {new Date(data.codeCreatedAt).toLocaleDateString()}</span>
              )}
            </div>
          </div>
        )}

        {/* 3-Step Horizontal Breakdown separated by hairline divider */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              01. Generate your invite link
            </p>
            <p className="text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Create your personal link above and send it via WhatsApp, Discord, or email.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              02. Friend signs up &amp; practices
            </p>
            <p className="text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {requiredQuestions > 0
                ? `Your friend joins using your link and solves at least ${requiredQuestions} questions in Question Bank, FLASH, or Exams.`
                : 'Your friend opens your link and signs in to create a new SatlyPrep account.'}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              03. Both of you get +{rewardDaysPerSignup} Pro days
            </p>
            <p className="text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Both you and your friend receive +{rewardDaysPerSignup} days of SatlyPrep Pro (up to {maxReferrals} referrals total).
            </p>
          </div>
        </div>
      </section>

      {/* Eligible New-User Manual Code Entry */}
      {data?.canClaimReferral && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Were You Invited by a Friend?</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Since your account was created within the last 24 hours, you can apply a friend&apos;s invite code below.
              {requiredQuestions > 0
                ? ` Once you solve ${requiredQuestions} questions, both you and your friend get +${rewardDaysPerSignup} days of SatlyPrep Pro!`
                : ` Both you and your friend get +${rewardDaysPerSignup} days of SatlyPrep Pro!`}
            </p>
          </div>

          <form onSubmit={handleClaimManualCode} className="flex flex-col sm:flex-row gap-2.5">
            <input
              aria-label={"Friend's invite code"}
              type="text"
              placeholder="e.g. SATLY-7K4M9P"
              value={claimCodeInput}
              onChange={(e) => setClaimCodeInput(e.target.value)}
              maxLength={32}
              className="sm:max-w-xs px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm uppercase"
            />
            <button
              type="submit"
              disabled={claiming || !claimCodeInput.trim()}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
            >
              {claiming ? 'Applying...' : 'Apply Invite Code'}
            </button>
          </form>
        </section>
      )}

      {data?.alreadyReferred && data.referredBy && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <p className="text-slate-700 dark:text-slate-200">
              Account linked to invite code{' '}
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {data.referredBy.codeUsed}
              </span>{' '}
              on {new Date(data.referredBy.joinedAt).toLocaleDateString()}.
            </p>
            {data.referredBy.status === 'pending' ? (
              <p className="text-amber-700 dark:text-amber-300 font-medium">
                Solve{' '}
                {Math.max(0, data.referredBy.requiredQuestions - data.referredBy.questionsSolved)}{' '}
                more question
                {data.referredBy.requiredQuestions - data.referredBy.questionsSolved === 1 ? '' : 's'}{' '}
                ({data.referredBy.questionsSolved}/{data.referredBy.requiredQuestions}) so both you and your friend unlock +{rewardDaysPerSignup} days of Pro!
              </p>
            ) : data.referredBy.status === 'capped' ? (
              <p className="text-slate-600 dark:text-slate-400 font-medium">
                Your friend reached the {maxReferrals}-referral limit before this invite qualified.
              </p>
            ) : (
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                Unlocked! ({data.referredBy.questionsSolved} solved) — Both you and your friend received +{data.referredBy.rewardDaysGranted} days of SatlyPrep Pro.
              </p>
            )}
          </div>
          {onNavigate && data.referredBy.status === 'pending' && (
            <button
              type="button"
              onClick={() => onNavigate('question-bank')}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shrink-0"
            >
              Practice Questions
            </button>
          )}
        </section>
      )}

      {/* Tracked Signups Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Invited Friends ({data?.totalSignups ?? 0})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Track signup qualification progress ({requiredQuestions}+ solved questions) and Premium days credited.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={loadReferrals}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loading && !data ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : !data || data.signups.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No referral signups tracked yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Once a friend signs up using your link
              {requiredQuestions > 0 ? ` and solves at least ${requiredQuestions} questions` : ''}, your +{rewardDaysPerSignup}-day Premium reward will be credited here.
            </p>
            {data?.activeCode ? (
              <button
                type="button"
                onClick={() => handleCopy(inviteUrl, 'link')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedType === 'link' ? 'Copied Invite Link' : 'Copy Invite Link'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerateLink(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <Gift className="h-3.5 w-3.5" />
                <span>Generate Unique Invite Link</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-2.5 px-6 text-left font-medium">Invited Friend</th>
                  <th className="py-2.5 px-4 text-left font-medium">Invite Code</th>
                  <th className="py-2.5 px-4 text-left font-medium">Questions Solved</th>
                  <th className="py-2.5 px-4 text-left font-medium">Signed Up</th>
                  <th className="py-2.5 px-4 text-left font-medium">Status</th>
                  <th className="py-2.5 px-6 text-right font-medium">Premium Reward</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.signups.map((row) => {
                  const isCredited = row.status === 'credited';
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-6">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {row.displayName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {row.maskedEmail}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {row.codeUsed}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            {row.questionsSolved}/{row.requiredQuestions}
                          </span>
                          <progress
                            value={Math.min(row.questionsSolved, Math.max(1, row.requiredQuestions))}
                            max={Math.max(1, row.requiredQuestions)}
                            className={`w-16 h-1.5 rounded-full overflow-hidden ${
                              isCredited ? 'accent-emerald-500' : 'accent-amber-500'
                            }`}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                        {new Date(row.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4">
                        {isCredited ? (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            Credited (Both got Pro)
                          </span>
                        ) : row.status === 'capped' ? (
                          <span className="font-semibold text-slate-500 dark:text-slate-400">
                            Limit Reached
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right font-mono font-bold tabular-nums">
                        {isCredited ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            +{row.rewardDaysGranted} days
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            0 / +{rewardDaysPerSignup}d
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
