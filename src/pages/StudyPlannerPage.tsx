import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Circle, LogIn, Plus, Save, Trash2 } from 'lucide-react';
import { peekStaleGet, useAuth } from '../context/AuthContext.tsx';

/** Older plans were generated with "Math Rush" tasks; the feature is now called FLASH. */
function renameLegacyRush<T extends { title: string }>(tasks: T[]): T[] {
  return tasks.map((t) => ({ ...t, title: t.title.replace(/\bRush\b/g, 'FLASH') }));
}

interface StudyTask {
  id: string;
  title: string;
  subject: 'balanced' | 'math' | 'reading-writing';
  completed: boolean;
  dueDay: string;
}

interface StudyPlan {
  id?: number;
  title: string;
  targetDate: string | null;
  weeklyHours: number;
  focusSubject: 'balanced' | 'math' | 'reading-writing';
  tasksJson: StudyTask[];
}

export function StudyPlannerPage() {
  const { profile, apiFetch, signInWithGoogle } = useAuth();
  const [plan, setPlan] = useState<StudyPlan>({
    title: 'My Digital SAT Study Plan',
    targetDate: null,
    weeklyHours: 8,
    focusSubject: 'balanced',
    tasksJson: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskSubject, setNewTaskSubject] = useState<'balanced' | 'math' | 'reading-writing'>('balanced');
  const [newTaskDay, setNewTaskDay] = useState('Mon');

  useEffect(() => {
    if (!profile) {
      setLoading(false);
      return;
    }
    let active = true;
    const cachedPlan = peekStaleGet<{ plan: StudyPlan | null }>('/api/account/study-plan');
    if (cachedPlan?.plan) {
      setPlan({
        title: cachedPlan.plan.title,
        targetDate: cachedPlan.plan.targetDate,
        weeklyHours: cachedPlan.plan.weeklyHours,
        focusSubject: cachedPlan.plan.focusSubject,
        tasksJson: renameLegacyRush(cachedPlan.plan.tasksJson || []),
      });
    }
    setLoading(!cachedPlan);
    apiFetch<{ plan: StudyPlan | null }>('/api/account/study-plan')
      .then((res) => {
        if (active && res.plan) {
          setPlan({
            title: res.plan.title,
            targetDate: res.plan.targetDate,
            weeklyHours: res.plan.weeklyHours,
            focusSubject: res.plan.focusSubject,
            tasksJson: renameLegacyRush(res.plan.tasksJson || []),
          });
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Couldn’t load your study plan. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, profile]);

  const persistPlan = async (nextPlan: StudyPlan) => {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ plan: StudyPlan }>('/api/account/study-plan', {
        method: 'PUT',
        body: JSON.stringify({
          title: nextPlan.title,
          targetDate: nextPlan.targetDate,
          weeklyHours: nextPlan.weeklyHours,
          focusSubject: nextPlan.focusSubject,
          tasksJson: nextPlan.tasksJson,
        }),
      });
      setPlan({
        title: res.plan.title,
        targetDate: res.plan.targetDate,
        weeklyHours: res.plan.weeklyHours,
        focusSubject: res.plan.focusSubject,
        tasksJson: renameLegacyRush(res.plan.tasksJson || []),
      });
      setStatusMsg('Study plan saved');
      setTimeout(() => setStatusMsg(null), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save your study plan. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const task: StudyTask = {
      id: `task-${Date.now()}`,
      title: newTaskTitle.trim(),
      subject: newTaskSubject,
      completed: false,
      dueDay: newTaskDay,
    };
    const nextPlan = { ...plan, tasksJson: [...plan.tasksJson, task] };
    setNewTaskTitle('');
    setPlan(nextPlan);
    await persistPlan(nextPlan);
  };

  const toggleTask = async (id: string) => {
    const nextPlan = {
      ...plan,
      tasksJson: plan.tasksJson.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)),
    };
    setPlan(nextPlan);
    await persistPlan(nextPlan);
  };

  const deleteTask = async (id: string) => {
    const nextPlan = {
      ...plan,
      tasksJson: plan.tasksJson.filter((t) => t.id !== id),
    };
    setPlan(nextPlan);
    await persistPlan(nextPlan);
  };

  if (!profile) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-8">
        <Calendar className="h-10 w-10 text-blue-600 mx-auto mb-3" />
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Sign in to Manage Your Study plan

        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6">
          Organize weekly Digital SAT practice targets across Reading &amp; Writing and Math, synced to your account.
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

  const completedCount = plan.tasksJson.filter((t) => t.completed).length;

  return (
    <div className="space-y-7 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Weekly Schedule &amp; Goals
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white mt-1">
            Study plan

          </h1>
        </div>
        <div className="flex items-center gap-3">
          {statusMsg && <span className="text-xs font-semibold text-emerald-600">{statusMsg}</span>}
          <button
            onClick={() => persistPlan(plan)}
            disabled={saving || loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Plan Configuration */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="study-planner-plan-name" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Plan name
            </label>
            <input
              id="study-planner-plan-name"
              type="text"
              value={plan.title}
              onChange={(e) => setPlan({ ...plan, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label htmlFor="study-planner-your-sat-date" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Your SAT date
            </label>
            <input
              id="study-planner-your-sat-date"
              type="date"
              value={plan.targetDate || ''}
              onChange={(e) => setPlan({ ...plan, targetDate: e.target.value || null })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div>
            <label htmlFor="study-planner-hours-per-week" className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Hours per week
            </label>
            <input
              id="study-planner-hours-per-week"
              type="number"
              min={1}
              max={60}
              value={plan.weeklyHours}
              onChange={(e) => setPlan({ ...plan, weeklyHours: Number(e.target.value) || 1 })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">Main focus:</span>
            {(['balanced', 'reading-writing', 'math'] as const).map((focus) => (
              <button
                key={focus}
                type="button"
                onClick={() => setPlan({ ...plan, focusSubject: focus })}
                className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors ${
                  plan.focusSubject === focus
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {focus === 'balanced'
                  ? 'Balanced'
                  : focus === 'reading-writing'
                  ? 'Reading & Writing'
                  : 'Math'}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedCount}/{plan.tasksJson.length} tasks completed
          </span>
        </div>
      </section>

      {/* Task Checklist */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
          To-do list
        </h2>

        <form onSubmit={addTask} className="flex flex-wrap gap-2">
          <input
            aria-label="New study task"
            type="text"
            placeholder="Add a study task (e.g., 20 Craft & Structure questions)..."
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
          <select
            aria-label="Subject for the new task"
            value={newTaskSubject}
            onChange={(e) => setNewTaskSubject(e.target.value as StudyTask['subject'])}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          >
            <option value="balanced">Balanced</option>
            <option value="reading-writing">Reading &amp; Writing</option>
            <option value="math">Math</option>
          </select>
          <select
            aria-label="Day for the new task"
            value={newTaskDay}
            onChange={(e) => setNewTaskDay(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          >
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </button>
        </form>

        {loading ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading tasks...</p>
        ) : plan.tasksJson.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Nothing here yet. Add what you want to study this week.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {plan.tasksJson.map((task) => (
              <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                <button
                  onClick={() => toggleTask(task.id)}
                  className="flex items-center gap-3 text-left flex-1 min-w-0"
                >
                  {task.completed ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="h-5 w-5 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium line-clamp-2 break-words ${
                        task.completed
                          ? 'line-through text-slate-500 dark:text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {task.dueDay} ·{' '}
                      {task.subject === 'reading-writing'
                        ? 'Reading & Writing'
                        : task.subject === 'math'
                        ? 'Math'
                        : 'Balanced'}
                    </p>
                  </div>
                </button>
                <button
                  onClick={() => deleteTask(task.id)}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  aria-label="Delete task"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
