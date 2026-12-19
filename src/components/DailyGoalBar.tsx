import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Pencil, Target, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface DailyGoalBarProps {
  variant?: 'card' | 'compact';
  className?: string;
}

export function DailyGoalBar({ variant = 'card', className = '' }: DailyGoalBarProps) {
  const { profile, usage, isPremium, apiFetch, refreshAccount, openAuthModal } = useAuth();
  const [editing, setEditing] = useState(false);
  const [draftGoal, setDraftGoal] = useState<number>(profile?.dailyQuestionGoal ?? 15);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.dailyQuestionGoal) {
      setDraftGoal(profile.dailyQuestionGoal);
    }
  }, [profile?.dailyQuestionGoal]);

  useEffect(() => {
    if (variant === 'card' && profile?.id) {
      refreshAccount();
    }
  }, [variant, profile?.id, refreshAccount]);

  if (!profile) {
    if (variant === 'compact') return null;
    return (
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${className}`}
      >
        <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
          <Target className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            <span className="font-semibold text-slate-900 dark:text-white">Daily Goal</span>
            <span className="text-slate-500 dark:text-slate-400 mx-1.5" aria-hidden="true">
              ·
            </span>
            <span>Sign in to track your daily Question Bank progress.</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAuthModal('signin')}
          className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          Sign in
        </button>
      </div>
    );
  }

  const goal = Math.max(1, profile.dailyQuestionGoal || 15);
  const attempted = usage?.dailyQuestionAttempts ?? 0;
  const pct = Math.min(100, Math.round((attempted / goal) * 100));
  const reached = attempted >= goal;
  const remaining = Math.max(0, goal - attempted);
  const extraCount = Math.max(0, attempted - goal);

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const clamped = Math.min(200, Math.max(5, Math.round(Number(draftGoal) || 15)));
    setSaving(true);
    setSaveError(null);
    try {
      await apiFetch('/api/account/me', {
        method: 'PATCH',
        body: JSON.stringify({ dailyQuestionGoal: clamped }),
      });
      await refreshAccount();
      setDraftGoal(clamped);
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not update daily goal.');
    } finally {
      setSaving(false);
    }
  };

  if (variant === 'compact') {
    return (
      <div
        className={`flex items-center gap-3 px-5 sm:px-8 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-xs ${className}`}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {reached ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <Target className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          )}
          <span className="font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
            Daily Goal
          </span>
        </div>

        <div
          className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden min-w-[80px]"
          role="progressbar"
          aria-label="Daily Question Bank goal progress"
          aria-valuenow={Math.min(attempted, goal)}
          aria-valuemin={0}
          aria-valuemax={goal}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              reached ? 'bg-emerald-500' : 'bg-blue-600 dark:bg-blue-500'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0 tabular-nums whitespace-nowrap">
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            {attempted}/{goal}
          </span>
          <span className="text-slate-500 dark:text-slate-400" aria-hidden="true">
            ·
          </span>
          <span
            className={`font-medium ${
              reached
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {reached
              ? extraCount > 0
                ? `Goal complete (+${extraCount})`
                : 'Goal complete'
              : `${remaining} left (${pct}%)`}
          </span>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Daily Question Bank Goal"
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 space-y-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {reached ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <Target className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
          )}
          <span className="text-sm font-display font-bold text-slate-900 dark:text-white">
            Daily Goal
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
            {attempted} / {goal} questions today
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span
            className={`text-xs font-semibold tabular-nums ${
              reached
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {reached
              ? extraCount > 0
                ? `Goal reached (+${extraCount} extra)`
                : 'Goal reached'
              : `${remaining} to go (${pct}%)`}
          </span>
          {!isPremium && usage && (
            <>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Free daily limit: {usage.dailyQuestionAttempts}/{usage.dailyQuestionLimit}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {editing ? (
            <form onSubmit={handleSaveGoal} className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor="qb-daily-goal-input">
                Daily question goal
              </label>
              <input
                id="qb-daily-goal-input"
                type="number"
                min={5}
                max={200}
                value={draftGoal}
                onChange={(e) => setDraftGoal(Number(e.target.value))}
                className="w-20 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={saving}
                aria-label="Save daily goal"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setDraftGoal(goal);
                  setSaveError(null);
                }}
                aria-label="Cancel editing daily goal"
                className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftGoal(goal);
                setSaveError(null);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit goal</span>
            </button>
          )}
        </div>
      </div>

      <div
        className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        role="progressbar"
        aria-label="Daily Question Bank goal progress"
        aria-valuenow={Math.min(attempted, goal)}
        aria-valuemin={0}
        aria-valuemax={goal}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            reached ? 'bg-emerald-500' : 'bg-blue-600 dark:bg-blue-500'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {saveError && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{saveError}</p>
      )}
    </section>
  );
}
