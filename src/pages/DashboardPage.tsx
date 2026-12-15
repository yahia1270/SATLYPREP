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
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Digital SAT practice
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-1 text-balance">
              {profile ? `Welcome back, ${profile.displayName}` : 'Get ready for the Digital SAT'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
              {profile
                ? `Your goal: ${profile.targetScore}${
                    profile.previousScore ? ` · Last score: ${profile.previousScore}` : ''
                  }`
                : 'Practice questions by topic, do quick timed sets, and take full practice tests.'}
            </p>
          </div>

          {profile ? (
            <div className="flex flex-wrap items-center gap-6 lg:gap-8 shrink-0 lg:border-l lg:border-slate-200 lg:dark:border-slate-800 lg:pl-8">
              {profile.examDate && (
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Your SAT date</div>
                  <div className="flex items-center gap-1.5 text-sm font-display font-bold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                    <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{formatExamDateDisplay(profile.examDate)}</span>
                  </div>
                </div>
              )}
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Days in a row</div>
                <div className="flex items-center gap-1.5 text-base font-display font-bold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  <Flame className="h-4 w-4 text-amber-500" />
                  <span>{pluralize(dashboardData?.analytics.studyStreak ?? 0, 'day')}</span>
                </div>
              </div>
              {isPremium ? (
                <a
                  href="#settings"
                  onClick={(e) => navLinkClick(e, () => onNavigate('settings'))}
                  className="text-left group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  <div className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-500 font-semibold">
                    <Crown className="h-3.5 w-3.5" />
                    <span>
                      {subscription?.autoRenew && !subscription?.cancelAtPeriodEnd
                        ? 'Pro'
                        : subscription?.status === 'trialing'
                        ? 'Pro trial (3 days)'
                        : 'SatlyPrep Pro'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5 text-slate-900 dark:text-white group-hover:underline">
                    {subscription?.currentPeriodEnd
                      ? `${subscription.autoRenew && !subscription.cancelAtPeriodEnd ? 'Renews' : 'Ends'} ${new Date(
                          subscription.currentPeriodEnd
                        ).toLocaleDateString()}`
                      : 'Active'}
                  </div>
                </a>
              ) : usage ? (
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Free today</div>
                  <div className="text-sm font-semibold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                    {usage.dailyQuestionAttempts}/{usage.dailyQuestionLimit} questions ·{' '}
                    {usage.dailyRushSessions}/{usage.dailyRushLimit} FLASH
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <button
              onClick={signInWithGoogle}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold text-center transition-colors sm:whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>Sign in with Google to save your progress</span>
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
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Megaphone className="h-3.5 w-3.5 text-violet-500" />
                <span>News and offers</span>
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleNewsItems.slice(0, 4).map((item) => {
              const isPromo = item.category === 'promo';
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          isPromo
                            ? 'text-amber-700 dark:text-amber-500'
                            : item.category === 'alert'
                            ? 'text-red-500'
                            : 'text-violet-500'
                        }`}
                      >
                        {item.badgeLabel}
                      </span>
                      {item.promoCode && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-400">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(item.promoCode || '').catch(() => {});
                              setCopiedNewsId(item.id);
                              window.setTimeout(() => setCopiedNewsId(null), 1800);
                            }}
                            className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                          >
                            <Tag className="h-3 w-3" />
                            <span>{item.promoCode}</span>
                            {copiedNewsId === item.id ? (
                              <Check className="h-3 w-3 text-emerald-500" />
                            ) : (
                              <Copy className="h-3 w-3 opacity-60" />
                            )}
                          </button>
                        </>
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
                        <span>{item.ctaLabel || 'See more'}</span>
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
              <p className="font-semibold">Your Pro payment didn’t go through</p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                You still have Pro until{' '}
                {new Date(subscription.gracePeriodEndsAt).toLocaleString()}. Update your payment before then to keep it.
              </p>
            </div>
          </div>
          <a
            href="#settings"
            onClick={(e) => navLinkClick(e, () => onNavigate('settings'))}
            className="inline-block px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Fix payment
          </a>
        </section>
      )}

      {profile && !isPremium && subscription?.status === 'suspended' && (
        <section className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-rose-900 dark:text-rose-200">
            <p className="font-semibold">Your Pro plan is paused</p>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              We couldn’t take your last payment. Sign up again any time to get Pro back.
            </p>
          </div>
          <a
            href="#subscribe"
            onClick={(e) => navLinkClick(e, () => onNavigate('subscribe'))}
            className="inline-block px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            See plans
          </a>
        </section>
      )}

      {/* Next up: the one thing to do now */}
      {(() => {
        type NextStep = {
          title: string;
          hint: string;
          cta: string;
          onClick: () => void;
          secondary?: { label: string; onClick: () => void };
        };
        const canPractice = !isTabHidden('question-bank');
        const canTest = !isTabHidden('tests') && (publishedExamCount ?? 0) > 0;
        const weak = dashboardData?.recommendations.weakTopics?.[0];
        const mistakes = dashboardData?.recommendations.recentIncorrectQuestions.length ?? 0;
        const answered = dashboardData?.analytics.totalAttempted ?? 0;
        const reviewMistakes =
          mistakes > 0 && !isTabHidden('saved')
            ? { label: 'Or review your mistakes', onClick: () => onNavigate('saved') }
            : undefined;

        let next: NextStep | null = null;
        if (!profile) {
          next = canPractice
            ? {
                title: 'Try some practice questions',
                hint: 'Free to start. Sign in any time to save your progress.',
                cta: 'Start practice',
                onClick: () => onNavigate('question-bank'),
              }
            : null;
        } else if (loading && !dashboardData) {
          next = null;
        } else if (answered === 0 && canPractice) {
          next = {
            title: 'Answer your first questions',
            hint: 'Pick Reading and Writing or Math, then choose a topic.',
            cta: 'Start practice',
            onClick: () => onNavigate('question-bank'),
          };
        } else if (weak && canPractice) {
          next = {
            title: `Work on ${weak.topicName}`,
            hint:
              weak.accuracyPct !== null
                ? `You got ${weak.accuracyPct}% right here. A few more questions will help.`
                : 'A few more questions here will help.',
            cta: 'Practice this',
            onClick: () => onNavigate('question-bank'),
            secondary: reviewMistakes,
          };
        } else if (canTest) {
          next = {
            title: 'Take a practice test',
            hint: 'See where you stand with a full, timed SAT.',
            cta: 'Start a test',
            onClick: () => onNavigate('tests'),
            secondary: reviewMistakes,
          };
        } else if (canPractice) {
          next = {
            title: 'Keep practicing',
            hint: 'A little every day adds up.',
            cta: 'Start practice',
            onClick: () => onNavigate('question-bank'),
            secondary: reviewMistakes,
          };
        }
        if (!next) return null;
        return (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Next up
            </p>
            <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white">
                  {next.title}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">{next.hint}</p>
              </div>
              <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={next.onClick}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <span>{next.cta}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                {next.secondary && (
                  <button
                    type="button"
                    onClick={next.secondary.onClick}
                    className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline cursor-pointer"
                  >
                    {next.secondary.label}
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })()}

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
            Practice questions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Reading, Writing and Math questions, sorted by topic.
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
            FLASH
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Quick timed sets to get faster.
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
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Coming soon
              </span>
            </div>
            <h2 className="text-base font-display font-bold text-slate-700 dark:text-slate-300">
              Practice tests
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Coming soon. For now, try FLASH or practice questions.
            </p>
          </div>
        ) : (
        <a
          href="#tests"
            onClick={(e) => navLinkClick(e, () => onNavigate('tests'))}
          className="inline-block text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-violet-500/60 transition-colors group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <div className="flex items-center justify-between mb-3">
            <FileCheck2 className="h-5 w-5 text-violet-500" />
            <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-violet-500 transition-colors" />
          </div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Practice tests
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            A full SAT, timed like the real test, with your score at the end.
          </p>
        </a>
        ))}
      </section>
      )}

      {/* Subject Completion + Core Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Question Bank Subject Progress */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Questions done
            </h2>
            {!isTabHidden('question-bank') && (
            <a
              href="#question-bank"
              onClick={(e) => navLinkClick(e, () => onNavigate('question-bank'))}
              className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Practice
            </a>
            )}
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {/* Reading & Writing */}
            <div className="pb-4">
              <div className="flex items-center justify-between mb-2">
                {!isTabHidden('question-bank') ? (
                <a
                  href="#question-bank-rw"
                  onClick={(e) => navLinkClick(e, () => onNavigate('question-bank-rw'))}
                  className="inline-block text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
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
                  className="h-full rounded-full bg-violet-500"
                  style={{ width: `${rw?.completionPct ?? 0}%` }}
                />
              </div>
            </div>

            {/* Math */}
            <div className="pt-4">
              <div className="flex items-center justify-between mb-2">
                {!isTabHidden('question-bank') ? (
                <a
                  href="#question-bank-math"
                  onClick={(e) => navLinkClick(e, () => onNavigate('question-bank-math'))}
                  className="inline-block text-sm font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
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
                  className="h-full rounded-full bg-blue-600"
                  style={{ width: `${math?.completionPct ?? 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* 4 Key Metrics */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-slate-200/80 dark:border-slate-800">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Your numbers
            </h2>
            {!isTabHidden('progress') && (
            <a
              href="#progress"
              onClick={(e) => navLinkClick(e, () => onNavigate('progress'))}
              className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              See more
            </a>
            )}
          </div>
          <div className="grid grid-cols-2 flex-1 divide-x divide-y divide-slate-200/80 dark:divide-slate-800">
            <div className="p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Answered</span>
                <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
                {loading ? '—' : dashboardData?.analytics.totalAttempted ?? 0}
              </div>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Correct</span>
                <Target className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
                {dashboardData?.analytics.overallAccuracy !== null &&
                dashboardData?.analytics.overallAccuracy !== undefined
                  ? `${dashboardData.analytics.overallAccuracy}%`
                  : '—'}
              </div>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Saved</span>
                <Bookmark className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
                {loading ? '—' : dashboardData?.analytics.savedQuestions ?? 0}
              </div>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Time per question</span>
                <Clock className="h-4 w-4 text-violet-500" />
              </div>
              <div className="text-2xl font-display font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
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
              Topics to work on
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
                        {pluralize(wt.attempts, 'try', 'tries')}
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
                    Review {pluralize(dashboardData.recommendations.recentIncorrectQuestions.length, 'recent mistake')}
                  </a>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Answer a few questions and we’ll show you what to work on.
                </p>
                {!isTabHidden('question-bank') && (
                <a
                  href="#question-bank"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank'))}
                  className="inline-block mt-3 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Start practice
                </a>
                )}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white mb-4">
              What you did lately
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
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {new Date(act.date).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Your practice, FLASH sets and tests will show up here.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Pro Offer */}
      {!isPremium && activePromo && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                {activePromo.badgeLabel} · {activePromo.title}
              </p>
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                Get unlimited SAT practice with Pro
              </h2>
              <div className="space-y-2 pt-1 text-slate-600 dark:text-slate-300 text-sm">
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Unlimited questions in every Reading, Writing and Math topic</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Unlimited FLASH sets and step-by-step answers</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Every practice test, plus a review of your mistakes</span>
                </div>
              </div>
            </div>

            <div className="shrink-0">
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
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>View plans ({priceText(activePromo.formattedDiscount)})</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
