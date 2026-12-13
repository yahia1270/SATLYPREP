import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Clock, Flame, LogIn, RotateCcw, Target, TrendingUp } from 'lucide-react';
import { peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { SkillReportPanel } from '../components/SkillReportPanel.tsx';

interface AnalyticsPayload {
  analytics: {
    totalAttempted: number;
    uniqueCompleted: number;
    totalAvailable: number;
    completionPct: number;
    correctCount: number;
    incorrectCount: number;
    overallAccuracy: number | null;
    mathAccuracy: number | null;
    rwAccuracy: number | null;
    savedQuestions: number;
    rushSessionsCompleted: number;
    fullTestsCompleted: number;
    avgSolvingTimeSec: number | null;
    studyStreak: number;
    domainBreakdown: Array<{
      domainId: number;
      domainName: string;
      subjectId: number;
      totalQuestions: number;
      uniqueSolved: number;
      completionPct: number;
      attempts: number;
      accuracyPct: number | null;
    }>;
    topicBreakdown: Array<{
      topicId: number;
      topicName: string;
      domainId: number;
      subjectId: number;
      totalQuestions: number;
      uniqueSolved: number;
      completionPct: number;
      attempts: number;
      accuracyPct: number | null;
    }>;
    difficultyBreakdown: Array<{
      difficulty: 'easy' | 'medium' | 'hard' | 'boss';
      totalQuestions: number;
      attempts: number;
      correct: number;
      accuracyPct: number | null;
    }>;
    dailyHistory: Array<{
      date: string;
      attempts: number;
      correct: number;
      accuracyPct: number;
    }>;
  };
}

type SubjectTab = 'overall' | 'reading-writing' | 'math';

function accuracyColorClass(pct: number | null) {
  if (pct === null) return 'text-slate-400 dark:text-slate-500';
  if (pct >= 70) return 'text-emerald-600 dark:text-emerald-400';
  if (pct >= 50) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

export function ProgressPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const { profile, apiFetch, signInWithGoogle } = useAuth();
  const [tab, setTab] = useState<SubjectTab>('overall');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) {
      setLoading(false);
      return;
    }
    let active = true;
    setError(null);
    const query = tab === 'overall' ? '' : `?subject=${tab}`;
    // Show the last known numbers instantly, then refresh in the background.
    const cached = peekStaleGet<AnalyticsPayload>(`/api/account/analytics${query}`);
    if (cached) setData(cached);
    setLoading(!cached);
    apiFetch<AnalyticsPayload>(`/api/account/analytics${query}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, profile, tab]);

  if (!profile) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-8">
        <BarChart3 className="h-10 w-10 text-blue-600 mx-auto mb-3" />
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Sign in to View My Progress
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6">
          SatlyPrep tracks your unique Question Bank completion, attempt accuracy, FLASH speed, and adaptive Full-Length Test performance separately for Math and Reading &amp; Writing.
        </p>
        <button
          onClick={signInWithGoogle}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          <LogIn className="h-4 w-4" />
          <span>Sign in with Google</span>
        </button>
      </div>
    );
  }

  const a = data?.analytics;
  const domainChartData = (a?.domainBreakdown || []).map((d) => ({
    name: d.domainName.length > 22 ? `${d.domainName.slice(0, 20)}…` : d.domainName,
    accuracy: d.accuracyPct ?? 0,
    completion: d.completionPct,
    attempts: d.attempts,
  }));

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Analytics &amp; Skill Mastery
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white mt-1">
            My Progress
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Unique completion measures distinct questions solved; accuracy reflects submitted attempts only.
          </p>
        </div>

        <button
          onClick={() => onNavigate('saved')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Mistake Review</span>
        </button>
      </div>

      {/* Subject Scope Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            { id: 'overall', label: 'Overall Performance' },
            { id: 'reading-writing', label: 'Reading & Writing' },
            { id: 'math', label: 'Math' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              tab === item.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Unique Completed</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {loading ? '—' : `${a?.uniqueCompleted ?? 0}/${a?.totalAvailable ?? 0}`}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            {a ? `${a.completionPct}% of bank` : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Accuracy</span>
            <Target className="h-3.5 w-3.5 text-emerald-500" />
          </div>
          <div className={`text-2xl font-display font-bold tabular-nums mt-1.5 ${accuracyColorClass(a?.overallAccuracy ?? null)}`}>
            {a?.overallAccuracy !== null && a?.overallAccuracy !== undefined ? `${a.overallAccuracy}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            {a ? `${a.correctCount} correct · ${a.incorrectCount} wrong` : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">R&amp;W Accuracy</div>
          <div className={`text-2xl font-display font-bold tabular-nums mt-1.5 ${accuracyColorClass(a?.rwAccuracy ?? null)}`}>
            {a?.rwAccuracy !== null && a?.rwAccuracy !== undefined ? `${a.rwAccuracy}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Reading &amp; Writing</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Math Accuracy</div>
          <div className={`text-2xl font-display font-bold tabular-nums mt-1.5 ${accuracyColorClass(a?.mathAccuracy ?? null)}`}>
            {a?.mathAccuracy !== null && a?.mathAccuracy !== undefined ? `${a.mathAccuracy}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Math Section</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Avg Pace</span>
            <Clock className="h-3.5 w-3.5 text-purple-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {a?.avgSolvingTimeSec ? `${a.avgSolvingTimeSec}s` : '—'}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            {a?.totalAttempted ?? 0} total attempts
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Study Streak</span>
            <Flame className="h-3.5 w-3.5 text-orange-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {a?.studyStreak ?? 0}d
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            {a?.rushSessionsCompleted ?? 0} FLASH · {a?.fullTestsCompleted ?? 0} Tests
          </div>
        </div>
      </div>

      <SkillReportPanel subject={tab} />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Accuracy History */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              <span>Daily Accuracy Trend</span>
            </h2>
            <span className="text-xs text-slate-400">Last 14 active days</span>
          </div>

          {a && a.dailyHistory.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={a.dailyHistory} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="satlyAccGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v) => String(v).slice(5)}
                  />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="accuracyPct"
                    name="Accuracy %"
                    stroke="#2563EB"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#satlyAccGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-6 text-center">
              Submit answers in Question Bank, Rush, or Full-Length Tests to plot your daily accuracy history.
            </div>
          )}
        </section>

        {/* Domain Accuracy Chart */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Accuracy by SAT Domain
            </h2>
            <span className="text-xs text-slate-400">Digital SAT content domains</span>
          </div>

          {domainChartData.some((d) => d.attempts > 0) ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={domainChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} interval={0} angle={-15} textAnchor="end" height={48} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="accuracy" name="Accuracy %" fill="#60A5FA" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-6 text-center">
              Domain accuracy bars will appear after you submit questions across domains.
            </div>
          )}
        </section>
      </div>

      {/* Difficulty Breakdown + Domain Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white mb-4">
            Difficulty Breakdown
          </h2>
          <div className="space-y-3">
            {(a?.difficultyBreakdown || []).map((diff) => (
              <div
                key={diff.difficulty}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 flex items-center justify-between"
              >
                <div>
                  <div
                    className={`text-sm font-semibold capitalize ${
                      diff.difficulty === 'boss'
                        ? 'text-blue-600 dark:text-blue-400'
                        : diff.difficulty === 'hard'
                          ? 'text-rose-600 dark:text-rose-400'
                          : diff.difficulty === 'medium'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {diff.difficulty}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {diff.attempts} attempts · {diff.totalQuestions} available
                  </div>
                </div>
                <div className={`text-lg font-display font-bold tabular-nums ${accuracyColorClass(diff.accuracyPct)}`}>
                  {diff.accuracyPct !== null ? `${diff.accuracyPct}%` : '—'}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Domain Breakdown
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6 font-medium">Domain</th>
                  <th className="py-3 px-4 font-medium text-right">Unique Progress</th>
                  <th className="py-3 px-4 font-medium text-right">Attempts</th>
                  <th className="py-3 px-6 font-medium text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(a?.domainBreakdown || []).map((d) => (
                  <tr key={d.domainId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 px-6 font-medium text-slate-900 dark:text-slate-100">
                      {d.domainName}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {d.uniqueSolved}/{d.totalQuestions} ({d.completionPct}%)
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {d.attempts}
                    </td>
                    <td className={`py-3.5 px-6 text-right font-mono text-xs font-bold tabular-nums ${accuracyColorClass(d.accuracyPct)}`}>
                      {d.accuracyPct !== null ? `${d.accuracyPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Topic Breakdown Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Skill &amp; Topic Breakdown
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {a?.topicBreakdown.length ?? 0} topics
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6 font-medium">Topic</th>
                <th className="py-3 px-4 font-medium text-right">Unique Solved</th>
                <th className="py-3 px-4 font-medium text-right">Attempts</th>
                <th className="py-3 px-6 font-medium text-right">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {(a?.topicBreakdown || []).map((t) => (
                <tr key={t.topicId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-6 font-medium text-slate-800 dark:text-slate-200">
                    {t.topicName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {t.uniqueSolved}/{t.totalQuestions} ({t.completionPct}%)
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {t.attempts}
                  </td>
                  <td className={`py-3 px-6 text-right font-mono text-xs font-bold tabular-nums ${accuracyColorClass(t.accuracyPct)}`}>
                    {t.accuracyPct !== null ? `${t.accuracyPct}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
