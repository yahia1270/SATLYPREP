import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  Check,
  Flame,
  Gamepad2,
  Layers,
  Search,
  Target,
} from 'lucide-react';
import {
  type VocabDashboardDTO,
  type VocabSubTab,
} from '../../lib/vocab.ts';

export interface VocabNavigateOptions {
  flashcardScope?: 'due' | 'all' | 'saved';
  search?: string;
}

interface VocabDashboardTabProps {
  data: VocabDashboardDTO | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: VocabSubTab, opts?: VocabNavigateOptions) => void;
  onUpdateDailyGoal: (goal: number) => Promise<void>;
}

type NextStep = {
  title: string;
  hint: string;
  cta: string;
  onClick: () => void;
  secondary?: { label: string; onClick: () => void };
};

/**
 * Vocabulary home. One clear "next step", one progress bar, and a short row of
 * study modes. Everything else lives one click away in the sub-tabs.
 */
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
  const [searchInput, setSearchInput] = useState('');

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

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigateTab('my-words', { search: searchInput.trim() });
  };

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-44 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="h-28 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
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

  const totalWords = stats?.totalWords ?? 0;
  const learned = stats?.wordsLearned ?? 0;
  const learning = stats?.wordsLearning ?? 0;
  const due = stats?.wordsDueForReview ?? 0;
  const streak = stats?.dailyStreak ?? 0;
  const saved = stats?.savedWordsCount ?? 0;
  const goal = stats?.dailyGoal ?? 10;
  const today = stats?.todayActivityCount ?? 0;
  const goalPct = Math.max(0, Math.min(100, stats?.dailyGoalProgressPct ?? 0));
  const learnedPct = totalWords > 0 ? Math.min(100, (learned / totalWords) * 100) : 0;
  const learningPct = totalWords > 0 ? Math.min(100 - learnedPct, (learning / totalWords) * 100) : 0;
  const batch = data?.nextLearnBatchNumber ?? 1;
  const totalBatches = data?.totalLearnBatches ?? 1;
  const goalMet = today >= goal;

  // One next step: due reviews first (spaced repetition only works when
  // reviews happen on time), then an unfinished batch, then a new batch.
  const next: NextStep =
    due > 0
      ? {
          title: `Review ${due} ${due === 1 ? 'word' : 'words'} due today`,
          hint: 'A quick flashcard review keeps the words you studied from slipping.',
          cta: 'Start review',
          onClick: () => onNavigateTab('flashcards', { flashcardScope: 'due' }),
          secondary: {
            label: data?.activeLearnSessionId ? `Or finish batch ${batch}` : 'Or learn 10 new words',
            onClick: () => onNavigateTab('learn'),
          },
        }
      : data?.activeLearnSessionId
        ? {
            title: `Finish batch ${batch}`,
            hint: `Pick up where you left off. Batch ${batch} of ${totalBatches}.`,
            cta: 'Resume',
            onClick: () => onNavigateTab('learn'),
          }
        : {
            title: learned + learning === 0 ? 'Learn your first 10 words' : 'Learn your next 10 words',
            hint: `Batch ${batch} of ${totalBatches}. Each batch takes a few minutes.`,
            cta: `Start batch ${batch}`,
            onClick: () => onNavigateTab('learn'),
          };

  const modes: Array<{
    tab: VocabSubTab;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    opts?: VocabNavigateOptions;
  }> = [
    {
      tab: 'flashcards',
      label: 'Flashcards',
      hint: 'Flip through words',
      icon: Layers,
      badge: due > 0 ? `${due} due` : undefined,
      opts: { flashcardScope: due > 0 ? 'due' : 'all' },
    },
    { tab: 'practice', label: 'Quiz', hint: 'Test yourself', icon: Target },
    { tab: 'matching', label: 'Matching', hint: 'Quick word game', icon: Gamepad2 },
    {
      tab: 'my-words',
      label: 'My words',
      hint: 'Saved & collections',
      icon: Bookmark,
      badge: saved > 0 ? `${saved} saved` : undefined,
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. The one thing to do next */}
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

        {/* Today's goal, kept small */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-sm">
            <span className="text-slate-700 dark:text-slate-200">
              <span className="font-semibold">Today:</span>{' '}
              <span className="font-mono tabular-nums">
                {today} / {goal}
              </span>{' '}
              <span className="text-slate-500 dark:text-slate-400">
                {goalMet ? 'goal reached' : 'study actions'}
              </span>
              {goalMet && (
                <Check className="inline h-4 w-4 ml-1 text-emerald-600 dark:text-emerald-400" />
              )}
            </span>

            {!editingGoal ? (
              <button
                type="button"
                onClick={() => {
                  setGoalInput(String(goal));
                  setEditingGoal(true);
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Change goal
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
          <div
            className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-label="Today's goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={goalPct}
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                goalMet ? 'bg-emerald-500' : 'bg-[#2563EB]'
              }`}
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 2. Overall progress in one bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
            <span className="tabular-nums">{learned}</span>
            <span className="text-slate-500 dark:text-slate-400 font-normal"> of </span>
            <span className="tabular-nums">{totalWords}</span>
            <span className="text-slate-500 dark:text-slate-400 font-normal text-sm"> words learned</span>
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('progress')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Full progress</span>
          </button>
        </div>

        <div
          className="mt-3 h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex"
          role="progressbar"
          aria-label="Words learned"
          aria-valuemin={0}
          aria-valuemax={totalWords}
          aria-valuenow={learned}
        >
          <div className="h-full bg-emerald-500" style={{ width: `${learnedPct}%` }} />
          <div className="h-full bg-blue-300 dark:bg-blue-700" style={{ width: `${learningPct}%` }} />
        </div>

        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Learned <b className="tabular-nums text-slate-900 dark:text-white">{learned}</b>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-blue-300 dark:bg-blue-700" />
            Learning <b className="tabular-nums text-slate-900 dark:text-white">{learning}</b>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 text-orange-500" />
            Streak <b className="tabular-nums text-slate-900 dark:text-white">{streak}d</b>
          </span>
          {stats?.overallAccuracy !== null && stats?.overallAccuracy !== undefined && (
            <span>
              Accuracy{' '}
              <b className="tabular-nums text-slate-900 dark:text-white">{stats.overallAccuracy}%</b>
            </span>
          )}
        </div>
      </section>

      {/* 3. Other ways to study */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400">
          Other ways to study
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {modes.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.tab}
                type="button"
                onClick={() => onNavigateTab(m.tab, m.opts)}
                className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  {m.badge && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-mono tabular-nums">
                      {m.badge}
                    </span>
                  )}
                </div>
                <div className="mt-3 text-sm font-display font-bold text-slate-900 dark:text-white">
                  {m.label}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{m.hint}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Look up any word */}
      <form onSubmit={handleSearch} className="relative" role="search">
        <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={`Look up any of the ${totalWords} words`}
          aria-label="Look up a word"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-24 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          className="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
        >
          Search
        </button>
      </form>
    </div>
  );
}
