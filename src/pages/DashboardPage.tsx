import React, { useEffect, useState } from 'react';
import { pluralize } from '../lib/pluralize.ts';
import { navLinkClick } from '../lib/navLink.ts';
import { usePublishedExamCount } from '../hooks/usePublishedExamCount.ts';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Copy,
  Crown,
  FileCheck2,
  Flame,
  LogIn,
  Megaphone,
  Sparkles,
  Tag,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import { useCurrency } from '../hooks/useCurrency.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { DailyQuestionsSection } from '../components/DailyQuestions.tsx';
import { PENDING_PROMO_STORAGE_KEY } from '../components/NewsPopupModal.tsx';
import type { NewsAnnouncementDTO } from '../lib/newsTypes.ts';
import { isUpgradePromoAnnouncement } from '../lib/targeting.ts';
import { formatExamDateDisplay } from '../lib/satDates.ts';

interface DashboardAnalytics {
  analytics: {
    totalAttempted: number;
    uniqueCompleted: number;
    overallAccuracy: number | null;
    savedQuestions: number;
    avgSolvingTimeSec: number | null;
    studyStreak: number;
    subjectSummaries: Array<{
      slug: 'reading-writing' | 'math';
      name: string;
      totalQuestions: number;
      uniqueSolved: number;
      completionPct: number;
      accuracyPct: number | null;
    }>;
    recentActivity: Array<{
      type: 'practice' | 'rush' | 'exam';
      id: number;
      title: string;
      detail: string;
      date: string;
      status: string;
    }>;
  };
  recommendations: {
    weakTopics: Array<{
      topicId: number;
      topicName: string;
      attempts: number;
      accuracyPct: number | null;
    }>;
    recentIncorrectQuestions: Array<{
      id: number;
      code: string;
      promptText: string;
      difficulty: string;
    }>;
  };
}

interface PublicOverview {
  subjects: Array<{
    slug: 'reading-writing' | 'math';
    name: string;
    totalQuestions: number;
    uniqueSolved: number;
    completionPct: number;
    accuracyPct: number | null;
  }>;
}

export function DashboardPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const {
    loading: authLoading,
    profile,
    apiFetch,
    signInWithGoogle,
    usage,
    isPremium,
    subscription,
    inGracePeriod,
    hiddenTabs,
    activePromo,
  } = useAuth();
  const { priceText } = useCurrency();
  const isTabHidden = (tabId: string) => hiddenTabs.includes(tabId as (typeof hiddenTabs)[number]);
  const [dashboardData, setDashboardData] = useState<DashboardAnalytics | null>(() =>
    peekStaleGet<DashboardAnalytics>('/api/account/analytics')
  );
  const [publicOverview, setPublicOverview] = useState<PublicOverview | null>(null);
  const [loading, setLoading] = useState(dashboardData === null);
  const [newsItems, setNewsItems] = useState<NewsAnnouncementDTO[]>([]);
  const [copiedNewsId, setCopiedNewsId] = useState<number | null>(null);
  const publishedExamCount = usePublishedExamCount();

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    const loadNews = () => {
      apiFetch<{ items: NewsAnnouncementDTO[] }>('/api/account/news')
        .then((res) => {
          if (active) setNewsItems(res.items || []);
        })
        .catch(() => {
          if (active) setNewsItems([]);
        });
    };
    loadNews();
    window.addEventListener('satly:news-updated', loadNews);
    return () => {
      active = false;
      window.removeEventListener('satly:news-updated', loadNews);
    };
  }, [apiFetch, authLoading, profile?.id]);

  useEffect(() => {
    let active = true;
    // Show the last known numbers immediately (if any) and refresh them in the background.
    const cached = profile
      ? peekStaleGet<DashboardAnalytics>('/api/account/analytics')
      : peekStaleGet<PublicOverview>('/api/question-bank/overview');
    if (cached) {
      if (profile) setDashboardData(cached as DashboardAnalytics);
      else setPublicOverview(cached as PublicOverview);
    }
    setLoading(!cached);
    if (profile) {
      apiFetch<DashboardAnalytics>('/api/account/analytics')
        .then((res) => {
          if (active) setDashboardData(res);
        })
        .catch(console.error)
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      apiFetch<PublicOverview>('/api/question-bank/overview')
        .then((res) => {
          if (active) setPublicOverview(res);
        })
        .catch(console.error)
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [apiFetch, profile]);

  const subjects = dashboardData?.analytics.subjectSummaries || publicOverview?.subjects || [];
  const rw = subjects.find((s) => s.slug === 'reading-writing');
  const math = subjects.find((s) => s.slug === 'math');

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Digital SAT Preparation Platform
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-1 text-balance">
              {profile ? `Welcome back, ${profile.displayName}` : 'Prepare Smarter for the Digital SAT'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
              {profile
                ? `${profile.studyGoal} · Target Score: ${profile.targetScore}${
                    profile.previousScore ? ` (Last: ${profile.previousScore})` : ''
                  }`
                : 'Practice by SAT skill in the Question Bank, build speed with Timed Questions, and take full-length practice tests.'}
            </p>
          </div>

          {profile ? (
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              {profile.examDate && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Next SAT Exam</div>
                  <div className="flex items-center gap-1.5 text-sm font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
                    <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{formatExamDateDisplay(profile.examDate)}</span>
                  </div>
                </div>
              )}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Study Streak</div>
                <div className="flex items-center gap-1.5 text-lg font-display font-bold tabular-nums mt-0.5">
                  <Flame className="h-4 w-4 text-orange-500" />
                  <span>{pluralize(dashboardData?.analytics.studyStreak ?? 0, 'day')}</span>
                </div>
              </div>
              {isPremium ? (
                <a
                  href="#settings"
            onClick={(e) => navLinkClick(e, () => onNavigate('settings'))}
                  className="inline-block text-left rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/30 px-4 py-3 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                    <Crown className="h-3.5 w-3.5 text-amber-500" />
                    <span>
                      {subscription?.autoRenew && !subscription?.cancelAtPeriodEnd
                        ? 'Pro Auto-Renew'
                        : subscription?.status === 'trialing'
                        ? '3-Day Pro Trial'
                        : 'SatlyPrep Pro'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {subscription?.currentPeriodEnd
                      ? `${subscription.autoRenew && !subscription.cancelAtPeriodEnd ? 'Renews' : 'Ends'} ${new Date(
                          subscription.currentPeriodEnd
                        ).toLocaleDateString()}`
                      : 'Active'}
                  </div>
                </a>
              ) : usage ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Today’s Free Limit</div>
                  <div className="text-sm font-semibold tabular-nums mt-1">
                    {usage.dailyQuestionAttempts}/{usage.dailyQuestionLimit} Questions ·{' '}
                    {usage.dailyRushSessions}/{usage.dailyRushLimit} FLASH
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <button
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign in with Google to Track Progress</span>
            </button>
          )}
        </div>
      </section>

      {(() => {
        const visibleNewsItems = isPremium
          ? newsItems.filter((item) => !isUpgradePromoAnnouncement(item))
          : newsItems;
        if (visibleNewsItems.length === 0) return null;
        return (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Megaphone className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>Announcements &amp; Offers</span>
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleNewsItems.slice(0, 4).map((item) => {
              const isPromo = item.category === 'promo';
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-3 ${
                    isPromo
                      ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          isPromo
                            ? 'bg-amber-500 text-white'
                            : item.category === 'alert'
                            ? 'bg-rose-600 text-white'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        {isPromo && <Sparkles className="h-3 w-3" />}
                        <span>{item.badgeLabel}</span>
                      </span>
                      {item.promoCode && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(item.promoCode || '').catch(() => {});
                            setCopiedNewsId(item.id);
                            window.setTimeout(() => setCopiedNewsId(null), 1800);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-[11px] font-mono font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-50"
                        >
                          <Tag className="h-3 w-3" />
                          <span>{item.promoCode}</span>
                          {copiedNewsId === item.id ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3 opacity-70" />
                          )}
                        </button>
                      )}
                    </div>
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    {item.body && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                        {item.body}
                      </p>
                    )}
                  </div>

                  {item.ctaRoute !== 'none' && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            item.promoCode &&
                            (item.ctaRoute === 'subscribe' || item.ctaRoute === 'settings')
                          ) {
                            try {
                              window.localStorage.setItem(
                                PENDING_PROMO_STORAGE_KEY,
                                item.promoCode
                              );
                            } catch {
                              // Ignore storage errors
                            }
                          }
                          if (item.ctaRoute !== 'none') {
                            onNavigate(item.ctaRoute);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <span>{item.ctaLabel || 'View Details'}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          </section>
        );
      })()}

      {profile && inGracePeriod && subscription?.gracePeriodEndsAt && (
        <section className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Recurring Subscription Payment Past Due</p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                Your Premium grace period remains active until{' '}
                {new Date(subscription.gracePeriodEndsAt).toLocaleString()}. Update or renew your plan before expiration.
              </p>
            </div>
          </div>
          <a
            href="#settings"
            onClick={(e) => navLinkClick(e, () => onNavigate('settings'))}
            className="inline-block px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Manage Billing
          </a>
        </section>
      )}

      {profile && !isPremium && subscription?.status === 'suspended' && (
        <section className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-rose-900 dark:text-rose-200">
            <p className="font-semibold">Recurring Subscription Suspended</p>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              Your previous recurring renewal could not be collected. Resubscribe anytime to restore unlimited access.
            </p>
          </div>
          <a
            href="#subscribe"
            onClick={(e) => navLinkClick(e, () => onNavigate('subscribe'))}
            className="inline-block px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            View Plans
          </a>
        </section>
      )}

      {/* Daily Questions (Random RW + Math from QB with Real Student Stats) */}
      <DailyQuestionsSection />

      {/* Quick Actions */}
      {(!isTabHidden('question-bank') || !isTabHidden('rush') || !isTabHidden('tests')) && (
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {!isTabHidden('question-bank') && (
        <a
          href="#question-bank"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank'))}
          className="inline-block text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <div className="flex items-center justify-between mb-3">
            <BookOpen className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
          </div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Open Question Bank
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Practice Reading &amp; Writing and Math step by step across every SAT topic.
          </p>
        </a>
        )}

        {!isTabHidden('rush') && (
        <a
          href="#rush"
            onClick={(e) => navLinkClick(e, () => onNavigate('rush'))}
          className="inline-block text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-amber-400 dark:hover:border-amber-500 transition-colors group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <div className="flex items-center justify-between mb-3">
            <Zap className="h-5 w-5 text-amber-500" />
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-amber-500 transition-colors" />
          </div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Start FLASH
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Timed Questions to sharpen pacing and accuracy.
          </p>
        </a>
        )}

        {!isTabHidden('tests') && (publishedExamCount === 0 ? (
          <div
            aria-disabled="true"
            className="text-left rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-5 opacity-80"
          >
            <div className="flex items-center justify-between mb-3">
              <FileCheck2 className="h-5 w-5 text-slate-400" />
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Coming soon
              </span>
            </div>
            <h2 className="text-base font-display font-bold text-slate-700 dark:text-slate-300">
              Full-Length Tests
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Full-length tests are coming soon. Start practicing with FLASH or the Question Bank!
            </p>
          </div>
        ) : (
        <a
          href="#tests"
            onClick={(e) => navLinkClick(e, () => onNavigate('tests'))}
          className="inline-block text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-purple-400 dark:hover:border-purple-500 transition-colors group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <div className="flex items-center justify-between mb-3">
            <FileCheck2 className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-purple-500 transition-colors" />
          </div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Start Full-Length Test
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Take a complete, realistic Digital SAT practice test from start to finish.
          </p>
        </a>
        ))}
      </section>
      )}

      {/* Subject Completion + Core Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Question Bank Subject Progress */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Question Bank Completion
            </h2>
            {!isTabHidden('question-bank') && (
            <a
              href="#question-bank"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank'))}
              className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Open Bank
            </a>
            )}
          </div>

          <div className="space-y-4">
            {/* Reading & Writing */}
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="flex items-center justify-between mb-2">
                {!isTabHidden('question-bank') ? (
                <a
                  href="#question-bank-rw"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank-rw'))}
                  className="inline-block text-sm font-semibold text-slate-900 dark:text-white hover:text-purple-600 dark:hover:text-purple-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Reading &amp; Writing
                </a>
                ) : (
                <span className="inline-block text-sm font-semibold text-slate-900 dark:text-white">
                  Reading &amp; Writing
                </span>
                )}
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  {rw ? `${rw.uniqueSolved}/${rw.totalQuestions} (${rw.completionPct}%)` : '—'}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-purple-600"
                  style={{ width: `${rw?.completionPct ?? 0}%` }}
                />
              </div>
            </div>

            {/* Math */}
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <div className="flex items-center justify-between mb-2">
                {!isTabHidden('question-bank') ? (
                <a
                  href="#question-bank-math"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank-math'))}
                  className="inline-block text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Math
                </a>
                ) : (
                <span className="inline-block text-sm font-semibold text-slate-900 dark:text-white">
                  Math
                </span>
                )}
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  {math ? `${math.uniqueSolved}/${math.totalQuestions} (${math.completionPct}%)` : '—'}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600"
                  style={{ width: `${math?.completionPct ?? 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* 4 Key Metrics */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Performance Snapshot
            </h2>
            {!isTabHidden('progress') && (
            <a
              href="#progress"
            onClick={(e) => navLinkClick(e, () => onNavigate('progress'))}
              className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Detailed Progress
            </a>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Questions Answered</span>
                <TrendingUp className="h-4 w-4 text-blue-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2">
                {loading ? '—' : dashboardData?.analytics.totalAttempted ?? 0}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Accuracy</span>
                <Target className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2">
                {dashboardData?.analytics.overallAccuracy !== null &&
                dashboardData?.analytics.overallAccuracy !== undefined
                  ? `${dashboardData.analytics.overallAccuracy}%`
                  : '—'}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Saved Questions</span>
                <Bookmark className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2">
                {loading ? '—' : dashboardData?.analytics.savedQuestions ?? 0}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Avg Solving Time</span>
                <Clock className="h-4 w-4 text-purple-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2">
                {dashboardData?.analytics.avgSolvingTimeSec
                  ? `${dashboardData.analytics.avgSolvingTimeSec}s`
                  : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recommended Practice & Recent Activity (Real Student Data Only) */}
      {profile && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white mb-4">
              Recommended Focus Areas
            </h2>
            {dashboardData?.recommendations.weakTopics &&
            dashboardData.recommendations.weakTopics.length > 0 ? (
              <div className="space-y-3">
                {dashboardData.recommendations.weakTopics.map((wt) => (
                  <div
                    key={wt.topicId}
                    className="flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 px-4 py-3"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {wt.topicName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {wt.attempts} attempts
                      </p>
                    </div>
                    <span
                      className={`text-sm font-bold tabular-nums shrink-0 ${
                        (wt.accuracyPct ?? 0) >= 70
                          ? 'text-emerald-600'
                          : (wt.accuracyPct ?? 0) >= 50
                          ? 'text-amber-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {wt.accuracyPct}%
                    </span>
                  </div>
                ))}
                {!isTabHidden('saved') &&
                dashboardData.recommendations.recentIncorrectQuestions.length > 0 && (
                  <a
                    href="#saved"
            onClick={(e) => navLinkClick(e, () => onNavigate('saved'))}
                    className="inline-block w-full mt-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    Review {dashboardData.recommendations.recentIncorrectQuestions.length} Recent Mistakes
                  </a>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Answer a few practice questions to see which topics to focus on next.
                </p>
                {!isTabHidden('question-bank') && (
                <a
                  href="#question-bank"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank'))}
                  className="inline-block mt-3 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Start Practicing
                </a>
                )}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white mb-4">
              Recent Activity
            </h2>
            {dashboardData?.analytics.recentActivity &&
            dashboardData.analytics.recentActivity.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {dashboardData.analytics.recentActivity.map((act) => (
                  <div
                    key={`${act.type}-${act.id}`}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 capitalize truncate">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {act.detail}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                      {new Date(act.date).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Your recent practice sessions, FLASH sets, and practice tests will show up here.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Dashboard Pro Hero Promo Card matching screenshot */}
      {!isPremium && activePromo && (
        <section className="relative overflow-hidden rounded-2xl border border-emerald-500/30 dark:border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-blue-950/40 to-slate-900 p-6 sm:p-8 shadow-xl">
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-bold uppercase tracking-wider">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>{activePromo.badgeLabel}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
                Reach your score goal 4× faster with Pro
              </h2>
              <div className="space-y-2 pt-1 text-slate-200 text-sm">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>Unlimited practice questions across all Reading, Writing &amp; Math topics</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>Unlimited Timed Questions (FLASH) &amp; step-by-step explanations</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </div>
                  <span>Full access to every full-length practice test &amp; mistake review</span>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      window.localStorage.setItem(PENDING_PROMO_STORAGE_KEY, activePromo.code);
                    } catch {
                      // ignore
                    }
                    onNavigate('subscribe');
                  }}
                  className="inline-flex items-center gap-2 bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-slate-950 font-bold px-6 py-3 rounded-xl text-sm transition shadow-lg cursor-pointer"
                >
                  <span>View plans {priceText(activePromo.formattedDiscount)}</span>
                  <ArrowRight className="h-4 w-4 stroke-[2.5]" />
                </button>
              </div>
            </div>

            {/* Right graphic badge matching screenshot */}
            <div className="shrink-0 flex items-center justify-center">
              <div className="relative flex items-center justify-center p-8 sm:p-10 rounded-2xl bg-gradient-to-tr from-amber-500/30 via-amber-400/20 to-blue-500/20 border border-amber-400/40 shadow-2xl backdrop-blur-md">
                <div className="absolute inset-0 bg-amber-400/10 blur-2xl rounded-full" />
                <div className="relative flex flex-col items-center text-center gap-2">
                  <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-300 text-slate-950 flex items-center justify-center shadow-lg">
                    <Crown className="h-8 w-8 fill-slate-950/20" />
                  </div>
                  <span className="font-display font-extrabold text-2xl tracking-wider text-amber-300">
                    PRO
                  </span>
                  <span className="text-[11px] font-semibold text-slate-300 tracking-tight bg-slate-900/60 px-2 py-0.5 rounded-md border border-slate-700/60">
                    {activePromo.title}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
