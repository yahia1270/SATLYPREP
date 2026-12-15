import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Flame,
  Layers,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { VocabProgressAnalyticsDTO } from '../../lib/vocab.ts';

export function VocabProgressTab() {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<VocabProgressAnalyticsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<VocabProgressAnalyticsDTO>('/api/vocab/progress');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vocabulary analytics.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 flex items-center justify-between gap-4">
        <p className="text-sm text-rose-700">{error}</p>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
          className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;
  const s = data.summary;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Words Studied</span>
            <Layers className="h-3.5 w-3.5 text-blue-600" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {s.totalStudied}/{s.totalWords}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Distinct words</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Words Mastered</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1.5">
            {s.wordsMastered}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Verified via quizzes</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Still Learning</span>
            <Sparkles className="h-3.5 w-3.5 text-sky-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {s.wordsLearning}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {s.wordsDue} due for review
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Quiz Accuracy</span>
            <Target className="h-3.5 w-3.5 text-blue-600" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {s.overallAccuracy !== null ? `${s.overallAccuracy}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {s.totalPracticeCorrect}/{s.totalPracticeAttempts} correct
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Learning Streak</span>
            <Flame className="h-3.5 w-3.5 text-orange-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1.5">
            {s.dailyStreak}d
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {s.totalFlashcardReviews} cards · {s.totalMatchingRounds} games
          </div>
        </div>
      </div>

      {/* Daily & Weekly Activity Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              <span>Daily Vocabulary Activity</span>
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Last 14 days</span>
          </div>

          {data.dailyActivity.some((d) => d.totalActions > 0) ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.dailyActivity}
                  margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#64748B' }}
                    tickFormatter={(v) => String(v).slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="practiceAttempts"
                    name="Quiz Answers"
                    stackId="a"
                    fill="#2563EB"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="flashcardReviews"
                    name="Flashcard Reviews"
                    stackId="a"
                    fill="#0EA5E9"
                  />
                  <Bar
                    dataKey="matchingRounds"
                    name="Matching Rounds"
                    stackId="a"
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-6 text-center">
              Complete Learn sessions, Practice quizzes, Flashcards, or Matching rounds to chart your daily activity.
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Weekly Activity Overview
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Last 8 weeks</span>
          </div>

          {data.weeklyActivity.some((w) => w.totalActions > 0) ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.weeklyActivity}
                  margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="totalActions"
                    name="Total Vocab Actions"
                    fill="#2563EB"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-6 text-center">
              Weekly totals build automatically across each week you study vocabulary.
            </div>
          )}
        </section>
      </div>

      {/* Mode Breakdown & Review History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-white mb-4">
            Accuracy by Question Mode
          </h3>
          <div className="space-y-3">
            {data.modeBreakdown.map((m) => (
              <div
                key={m.mode}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {m.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {m.correct}/{m.attempts} correct
                  </div>
                </div>
                <span className="text-sm font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {m.accuracyPct !== null ? `${m.accuracyPct}%` : '—'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Review &amp; Session History
            </h3>
          </div>
          {data.recentHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No vocabulary review history recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentHistory.map((item) => (
                <div
                  key={item.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {item.accuracyPct !== null && (
                      <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {item.accuracyPct}%
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
