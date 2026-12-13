import React, { useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Layers,
  Pencil,
  RotateCw,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  type VocabDashboardDTO,
  type VocabSubTab,
} from '../../lib/vocab.ts';

interface VocabDashboardTabProps {
  data: VocabDashboardDTO | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: VocabSubTab, opts?: { flashcardScope?: 'due' | 'all' }) => void;
  onUpdateDailyGoal: (goal: number) => Promise<void>;
}

export function VocabDashboardTab({
  data,
  loading,
  error,
  onRetry,
  onNavigateTab,
  onUpdateDailyGoal,
}: VocabDashboardTabProps) {
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(data?.settings.dailyGoal ?? 10));
  const [savingGoal, setSavingGoal] = useState(false);

  const stats = data?.stats;

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.max(1, Math.min(100, Math.round(Number(goalInput) || 10)));
    setSavingGoal(true);
    try {
      await onUpdateDailyGoal(parsed);
      setEditingGoal(false);
    } finally {
      setSavingGoal(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-40 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 flex items-center justify-between gap-4">
        <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Primary Action Hero + Daily Goal */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              SAT Academic Vocabulary
            </p>
            <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white">
              {data?.activeLearnSessionId
                ? `Resume Learn Session · Batch ${data.nextLearnBatchNumber}`
                : `Start Batch ${data?.nextLearnBatchNumber ?? 1} of ${data?.totalLearnBatches ?? 1} (10 Words)`}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Master high-frequency Digital SAT words through structured 10-word decks, multilingual definitions, spaced-repetition flashcards, and context quizzes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('learn')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <span>Continue Learning</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('practice')}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer"
            >
              <span>Practice Quiz</span>
            </button>
          </div>
        </div>

        {/* Daily Learning Goal Progress */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Learning Goal
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {stats?.todayActivityCount ?? 0} / {stats?.dailyGoal ?? 10} actions today (
                {stats?.dailyGoalProgressPct ?? 0}%)
              </span>
            </div>

            {!editingGoal ? (
              <button
                type="button"
                onClick={() => {
                  setGoalInput(String(stats?.dailyGoal ?? 10));
                  setEditingGoal(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <Pencil className="h-3 w-3" />
                <span>Adjust goal</span>
              </button>
            ) : (
              <form onSubmit={handleSaveGoal} className="inline-flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  aria-label="Daily vocabulary goal"
                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={savingGoal}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  <Check className="h-3 w-3" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingGoal(false)}
                  className="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400"
                >
                  Cancel
                </button>
              </form>
            )}
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
              style={{ width: `${stats?.dailyGoalProgressPct ?? 0}%` }}
            />
          </div>
        </div>
      </section>

      {/* 6 Core Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Words</span>
            <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
            {stats?.totalWords ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Curated SAT Bank</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Words Learned</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1.5">
            {stats?.wordsLearned ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Mastered via quizzes</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Currently Learning</span>
            <RotateCw className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
            {stats?.wordsLearning ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">In active rotation</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Due for Review</span>
            <Clock className="h-3.5 w-3.5 text-amber-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1.5">
            {stats?.wordsDueForReview ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Scheduled SRS</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Daily Streak</span>
            <Flame className="h-3.5 w-3.5 text-orange-500" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
            {stats?.dailyStreak ?? 0}d
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Consecutive days</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Overall Accuracy</span>
            <TrendingUp className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
            {stats?.overallAccuracy !== null && stats?.overallAccuracy !== undefined
              ? `${stats.overallAccuracy}%`
              : '—'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Graded questions</div>
        </div>
      </div>

      {/* Today's Review + Quick Study Modes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Today&apos;s Review
              </h3>
              <span className="text-xs font-mono font-semibold tabular-nums px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                {stats?.wordsDueForReview ?? 0} words due
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              {(stats?.wordsDueForReview ?? 0) > 0
                ? `You have ${stats?.wordsDueForReview} vocabulary ${
                    stats?.wordsDueForReview === 1 ? 'word' : 'words'
                  } scheduled for revision today. Review flashcards or run a targeted quiz to strengthen retention.`
                : 'No scheduled reviews are overdue right now. Practice any flashcard deck or start your next 10-word Learn session.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                onNavigateTab('flashcards', {
                  flashcardScope: (stats?.wordsDueForReview ?? 0) > 0 ? 'due' : 'all',
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Layers className="h-4 w-4" />
              <span>
                {(stats?.wordsDueForReview ?? 0) > 0
                  ? `Review ${stats?.wordsDueForReview} Due Flashcards`
                  : 'Open Flashcards'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('practice')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Practice Due Words</span>
            </button>
          </div>
        </section>

        <section className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onNavigateTab('matching')}
            className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-3">
              <Gamepad2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
            </div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Matching Game
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pair 5–10 words with their definitions or synonyms against the clock.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('my-words')}
            className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-3">
              <Bookmark className="h-5 w-5 text-amber-500" />
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {stats?.savedWordsCount ?? 0} saved
              </span>
            </div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              My Words &amp; Collections
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Browse curated SAT words, manage bookmarks, and organize personal collections.
            </p>
          </button>
        </section>
      </div>
    </div>
  );
}
