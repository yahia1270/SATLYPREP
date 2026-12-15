import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Pencil, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  MIN_ATTEMPTS_FOR_FLAGS,
  QUESTION_STATS_FLAG_LABELS,
  type QuestionStatsFlag,
  type QuestionStatsRow,
} from '../lib/questionStats.ts';

interface StatsResponse {
  totalQuestionsWithData: number;
  flaggedCounts: Record<QuestionStatsFlag, number>;
  rows: QuestionStatsRow[];
}

type FlagFilter = 'any' | QuestionStatsFlag | '';

const flagClass: Record<QuestionStatsFlag, string> = {
  possible_wrong_key: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  open_reports: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  harder_than_label: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300',
  easier_than_label: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
};

function accuracyClass(pct: number) {
  if (pct >= 70) return 'text-emerald-600 dark:text-emerald-400';
  if (pct >= 40) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

/**
 * Admin view of how students actually do on each question (first attempts only, admins
 * excluded), to catch wrong answer keys and mislabeled difficulty.
 */
export function AdminQuestionStatsPanel({ onEditQuestion }: { onEditQuestion: (questionId: number) => void }) {
  const { apiFetch } = useAuth();
  const [subject, setSubject] = useState<'' | 'math' | 'reading-writing'>('');
  const [flag, setFlag] = useState<FlagFilter>('any');
  const [minAttempts, setMinAttempts] = useState(MIN_ATTEMPTS_FOR_FLAGS);
  // Typed value; applied on blur or Enter so each keystroke doesn't run the stats query.
  const [minAttemptsText, setMinAttemptsText] = useState(String(MIN_ATTEMPTS_FOR_FLAGS));
  const requestSeq = useRef(0);
  const [sort, setSort] = useState<'priority' | 'accuracy' | 'attempts'>('priority');
  const [data, setData] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ minAttempts: String(minAttempts), sort, limit: '200' });
    if (subject) params.set('subject', subject);
    if (flag) params.set('flag', flag);
    try {
      const res = await apiFetch<StatsResponse>(`/api/admin/question-stats?${params.toString()}`);
      if (seq === requestSeq.current) setData(res);
    } catch (err) {
      if (seq === requestSeq.current) setError(err instanceof Error ? err.message : 'Failed to load question stats.');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [apiFetch, subject, flag, minAttempts, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectClass =
    'px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950';

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            Question Accuracy
          </h2>
          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
            Each student&apos;s first try only; admin accounts left out. Flags need at least {MIN_ATTEMPTS_FOR_FLAGS} students.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value as typeof subject)} className={selectClass}>
            <option value="">All subjects</option>
            <option value="math">Math</option>
            <option value="reading-writing">Reading &amp; Writing</option>
          </select>
          <select aria-label="Flag filter" value={flag} onChange={(e) => setFlag(e.target.value as FlagFilter)} className={selectClass}>
            <option value="any">Flagged only</option>
            <option value="">All questions</option>
            {(Object.keys(QUESTION_STATS_FLAG_LABELS) as QuestionStatsFlag[]).map((f) => (
              <option key={f} value={f}>
                {QUESTION_STATS_FLAG_LABELS[f]}
                {data ? ` (${data.flaggedCounts[f]})` : ''}
              </option>
            ))}
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={selectClass}>
            <option value="priority">Most urgent first</option>
            <option value="accuracy">Lowest accuracy first</option>
            <option value="attempts">Most answered first</option>
          </select>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">Min. students</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={minAttemptsText}
              onChange={(e) => setMinAttemptsText(e.target.value)}
              onBlur={() => setMinAttempts(Math.min(10000, Math.max(1, Math.floor(Number(minAttemptsText)) || 1)))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className={`${selectClass} w-20 font-mono`}
            />
          </label>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && <p className="text-rose-600 dark:text-rose-400">{error}</p>}

      {data && data.rows.length === 0 && !loading && (
        <p className="text-slate-500 dark:text-slate-400">No questions match these filters yet.</p>
      )}

      {data && data.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">Question</th>
                <th className="py-2 px-3 font-medium">Label</th>
                <th className="py-2 px-3 font-medium text-right">Students</th>
                <th className="py-2 px-3 font-medium text-right">Correct</th>
                <th className="py-2 px-3 font-medium">Picks</th>
                <th className="py-2 px-3 font-medium text-right">Avg time</th>
                <th className="py-2 px-3 font-medium">Flags</th>
                <th className="py-2 pl-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.rows.map((r) => (
                <tr key={r.questionId} className="align-top">
                  <td className="py-2 pr-3">
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">{r.code}</div>
                    <div className="text-slate-500 dark:text-slate-400">{r.topicName}</div>
                    {!r.choiceCounts && (
                      <div className="text-slate-500 dark:text-slate-400 font-mono">key: {r.correctAnswer}</div>
                    )}
                  </td>
                  <td className="py-2 px-3 capitalize">
                    {r.difficulty}
                    {r.suggestedDifficulty &&
                      r.suggestedDifficulty !== (r.difficulty === 'boss' ? 'hard' : r.difficulty) && (
                      <div className="text-slate-500 dark:text-slate-400 normal-case">data says {r.suggestedDifficulty}</div>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">{r.attempts}</td>
                  <td className={`py-2 px-3 text-right tabular-nums font-bold ${accuracyClass(r.accuracyPct)}`}>
                    {r.attempts > 0 ? `${r.accuracyPct}%` : '—'}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                    {r.choiceCounts
                      ? (['A', 'B', 'C', 'D'] as const)
                          .map((l) => `${l}${l === r.correctAnswer ? '✓' : ''}:${r.choiceCounts?.[l] ?? 0}`)
                          .join(' ')
                      : r.topWrongAnswer
                      ? `top wrong: ${r.topWrongAnswer} (${r.topWrongAnswerPct}%)`
                      : '—'}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">{r.avgTimeSec !== null ? `${Math.round(r.avgTimeSec)}s` : '—'}</td>
                  <td className="py-2 px-3">
                    <div className="flex flex-wrap gap-1">
                      {r.flags.map((f) => (
                        <span key={f} className={`rounded-full px-2 py-0.5 font-semibold ${flagClass[f]}`}>
                          {f === 'open_reports' ? `${r.openReports} report${r.openReports === 1 ? '' : 's'}` : QUESTION_STATS_FLAG_LABELS[f]}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-2 pl-3">
                    <button
                      type="button"
                      onClick={() => onEditQuestion(r.questionId)}
                      title={`Edit ${r.code}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
