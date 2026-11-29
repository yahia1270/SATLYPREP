import React, { useEffect, useState } from 'react';
import { navLinkClick } from '../lib/navLink.ts';
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Flame,
  Target,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { DailyGoalBar } from '../components/DailyGoalBar.tsx';
import rwIllustration from '../assets/images/rw_card_illustration_1794768269961.jpg';
import mathIllustration from '../assets/images/math_card_illustration_1794768270276.jpg';

interface SubjectSummary {
  slug: 'reading-writing' | 'math';
  name: string;
  totalQuestions: number;
  uniqueSolved: number;
  completionPct: number;
  accuracyPct: number | null;
}

interface ActivityTrendPoint {
  date: string;
  label: string;
  wrongBoss: number;
  wrongHard: number;
  wrongMedium: number;
  wrongEasy: number;
  correctBoss: number;
  correctHard: number;
  correctMedium: number;
  correctEasy: number;
}

interface TopicAccuracyRow {
  topicId: number;
  topicName: string;
  attempts: number;
  accuracyPct: number | null;
}

interface OverviewResponse {
  subjects: SubjectSummary[];
  questionAnalytics: {
    questionsAttempted: number;
    correctCount?: number;
    incorrectCount?: number;
    currentAccuracy: number | null;
    savedQuestions: number;
    studyStreak: number;
  };
  activityTrend?: ActivityTrendPoint[];
  rwTopicAccuracy?: TopicAccuracyRow[];
  mathTopicAccuracy?: TopicAccuracyRow[];
}

interface QuestionBankHomePageProps {
  onNavigate: (route: NavRoute) => void;
}

function TopicAccuracyList({
  title,
  topics,
  onOpenSubject,
}: {
  title: string;
  topics: TopicAccuracyRow[];
  onOpenSubject: () => void;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy by topic</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> ≥ 85%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> 60–84%
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" /> &lt; 60%
          </span>
        </div>
      </div>

      <div className="space-y-3.5">
        {topics.slice(0, 6).map((t) => {
          const pct = t.accuracyPct;
          const markerPos = pct === null ? null : Math.max(4, Math.min(96, pct));
          const dotColor =
            pct === null
              ? 'bg-slate-300 dark:bg-slate-700'
              : pct >= 85
              ? 'bg-emerald-500'
              : pct >= 60
              ? 'bg-amber-500'
              : 'bg-rose-500';
          return (
            <button
              key={t.topicId}
              onClick={onOpenSubject}
              className="w-full text-left flex items-center gap-4 group"
            >
              <div className="w-[44%] min-w-0">
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {t.topicName}
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {t.attempts} {t.attempts === 1 ? 'attempt' : 'attempts'}
                </div>
              </div>

              <div className="flex-1 flex items-center gap-1 relative h-3">
                <div className="h-1.5 flex-[6] rounded-full bg-rose-500/85 dark:bg-rose-500/75" />
                <div className="h-1.5 flex-[2.5] rounded-full bg-amber-400/90 dark:bg-amber-500/80" />
                <div className="h-1.5 flex-[1.5] rounded-full bg-emerald-500/90 dark:bg-emerald-500/80" />
                {markerPos !== null && (
                  <span
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-slate-900 shadow-xs ${dotColor}`}
                    style={{ left: `${markerPos}%` }}
                  />
                )}
              </div>

              <div className="w-12 text-right font-display font-bold text-sm tabular-nums text-slate-900 dark:text-white shrink-0">
                {pct !== null ? `${pct}%` : '—'}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function QuestionBankHomePage({ onNavigate }: QuestionBankHomePageProps) {
  const { apiFetch, profile } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(() =>
    peekStaleGet<OverviewResponse>('/api/question-bank/overview')
  );
  const [loading, setLoading] = useState(data === null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const cached = peekStaleGet<OverviewResponse>('/api/question-bank/overview');
    if (cached) setData(cached);
    setLoading(!cached);
    apiFetch<OverviewResponse>('/api/question-bank/overview')
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load overview');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, profile?.id]);

  const rw = data?.subjects.find((s) => s.slug === 'reading-writing') || {
    slug: 'reading-writing',
    name: 'Reading & Writing',
    totalQuestions: 0,
    uniqueSolved: 0,
    completionPct: 0,
    accuracyPct: null,
  };

  const math = data?.subjects.find((s) => s.slug === 'math') || {
    slug: 'math',
    name: 'Math',
    totalQuestions: 0,
    uniqueSolved: 0,
    completionPct: 0,
    accuracyPct: null,
  };

  const stats = data?.questionAnalytics || {
    questionsAttempted: 0,
    correctCount: 0,
    incorrectCount: 0,
    currentAccuracy: null,
    savedQuestions: 0,
    studyStreak: 0,
  };

  const activityTrend = data?.activityTrend || [];
  const rwTopics = data?.rwTopicAccuracy || [];
  const mathTopics = data?.mathTopicAccuracy || [];

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-2.5">
        <BookOpen className="h-5 w-5 text-slate-500 dark:text-slate-400" />
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Question Bank
        </h1>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <DailyGoalBar />

      {/* Side-by-Side Subject Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Reading & Writing Card (User's Fuchsia / Purple Gradient) */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-fuchsia-600 via-purple-600 to-indigo-700 text-white p-6 flex items-center justify-between gap-5 shadow-xs">
          <div className="flex-1 min-w-0 z-10 space-y-4">
            <div>
              <h2 className="text-xl font-display font-bold">Reading &amp; Writing</h2>
              <div className="flex items-center justify-between text-xs text-purple-100/95 mt-2 tabular-nums">
                <span>
                  {loading ? '—' : `${rw.uniqueSolved} of ${rw.totalQuestions} solved`}
                </span>
                <span className="font-semibold">
                  {loading ? '—' : `${rw.completionPct}%`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/25 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-white transition-all duration-300"
                  style={{ width: `${rw.completionPct}%` }}
                />
              </div>
            </div>

            <a
              href="#question-bank-rw"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank-rw'))}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-purple-700 hover:bg-purple-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span>Open</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="w-32 sm:w-40 h-28 rounded-xl overflow-hidden bg-white/15 border border-white/20 shrink-0">
            <img
              src={rwIllustration}
              alt="Reading and Writing study illustration"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Math Card (User's Sky / Cyan / Blue Gradient) */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-sky-500 via-cyan-600 to-blue-700 text-white p-6 flex items-center justify-between gap-5 shadow-xs">
          <div className="flex-1 min-w-0 z-10 space-y-4">
            <div>
              <h2 className="text-xl font-display font-bold">Math</h2>
              <div className="flex items-center justify-between text-xs text-sky-100/95 mt-2 tabular-nums">
                <span>
                  {loading ? '—' : `${math.uniqueSolved} of ${math.totalQuestions} solved`}
                </span>
                <span className="font-semibold">
                  {loading ? '—' : `${math.completionPct}%`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/25 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-white transition-all duration-300"
                  style={{ width: `${math.completionPct}%` }}
                />
              </div>
            </div>

            <a
              href="#question-bank-math"
            onClick={(e) => navLinkClick(e, () => onNavigate('question-bank-math'))}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-blue-700 hover:bg-sky-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span>Open</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="w-32 sm:w-40 h-28 rounded-xl overflow-hidden bg-white/15 border border-white/20 shrink-0">
            <img
              src={mathIllustration}
              alt="Mathematics study illustration"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Question Analytics Header + Joined 4-Column Stat Strip */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-slate-500 dark:text-slate-400" />
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Question Analytics
            </h2>
          </div>
          <a
            href="#progress"
            onClick={(e) => navLinkClick(e, () => onNavigate('progress'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <span>View all analytics</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          <div className="relative p-5 overflow-hidden">
            <div className="text-xs text-slate-500 dark:text-slate-400">Questions Attempted</div>
            <div className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
              {stats.questionsAttempted}
            </div>
            <CheckCircle2 className="absolute -bottom-2 right-3 h-11 w-11 text-slate-100 dark:text-slate-800/80 pointer-events-none" />
          </div>

          <div className="relative p-5 overflow-hidden">
            <div className="text-xs text-slate-500 dark:text-slate-400">Current Accuracy</div>
            <div className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
              {stats.currentAccuracy !== null ? `${stats.currentAccuracy}%` : '—'}
            </div>
            <Target className="absolute -bottom-2 right-3 h-11 w-11 text-slate-100 dark:text-slate-800/80 pointer-events-none" />
          </div>

          <div className="relative p-5 overflow-hidden flex items-end justify-between">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Saved Questions</div>
              <div className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
                {stats.savedQuestions}
              </div>
            </div>
            <a
              href="#saved"
            onClick={(e) => navLinkClick(e, () => onNavigate('saved'))}
              className="inline-block relative z-10 px-3 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              View
            </a>
            <Bookmark className="absolute -bottom-2 right-3 h-11 w-11 text-slate-100 dark:text-slate-800/80 pointer-events-none" />
          </div>

          <div className="relative p-5 overflow-hidden">
            <div className="text-xs text-slate-500 dark:text-slate-400">Study Streak</div>
            <div className="text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
              {stats.studyStreak}
            </div>
            <Flame className="absolute -bottom-2 right-3 h-11 w-11 text-slate-100 dark:text-slate-800/80 pointer-events-none" />
          </div>
        </div>
      </section>

      {/* Activity Trend Stacked Chart */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
            Activity trend
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Wrong in red, correct in green. Harder questions look darker and sit below easier ones in each color.
          </p>
          <div className="flex flex-wrap items-center gap-5 mt-3">
            <div className="inline-flex items-center gap-1.5 text-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span className="font-display font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                {stats.correctCount ?? 0}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Correct</span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-sm">
              <XCircle className="h-4 w-4 text-rose-500" />
              <span className="font-display font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                {stats.incorrectCount ?? 0}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Wrong</span>
            </div>
          </div>
        </div>

        {activityTrend.length > 0 ? (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activityTrend} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94A3B8" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="wrongBoss" stackId="a" name="Wrong (Boss)" fill="#991b1b" />
                <Bar dataKey="wrongHard" stackId="a" name="Wrong (Hard)" fill="#dc2626" />
                <Bar dataKey="wrongMedium" stackId="a" name="Wrong (Medium)" fill="#ef4444" />
                <Bar dataKey="wrongEasy" stackId="a" name="Wrong (Easy)" fill="#fca5a5" />
                <Bar dataKey="correctBoss" stackId="a" name="Correct (Boss)" fill="#047857" />
                <Bar dataKey="correctHard" stackId="a" name="Correct (Hard)" fill="#059669" />
                <Bar dataKey="correctMedium" stackId="a" name="Correct (Medium)" fill="#10b981" />
                <Bar
                  dataKey="correctEasy"
                  stackId="a"
                  name="Correct (Easy)"
                  fill="#6ee7b7"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-44 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-center px-6">
            {profile
              ? 'Solve questions in the Question Bank, FLASH, or Full-Length Tests to plot your activity trend.'
              : 'Sign in with Google to view your daily correct and incorrect question trend.'}
          </div>
        )}
      </section>

      {/* Accuracy by Topic: Reading & Writing + Math */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <TopicAccuracyList
          title="Reading & Writing"
          topics={rwTopics}
          onOpenSubject={() => onNavigate('question-bank-rw')}
        />
        <TopicAccuracyList
          title="Math"
          topics={mathTopics}
          onOpenSubject={() => onNavigate('question-bank-math')}
        />
      </div>
    </div>
  );
}
