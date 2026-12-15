import React, { useEffect, useState } from 'react';
import { AlertTriangle, Gauge, Timer } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { SkillPacing, SkillReport, SkillReportRow } from '../lib/skillPacing.ts';

const pacingLabel: Record<SkillPacing, string> = {
  slow: 'Too slow',
  rushing: 'Rushing',
  on_pace: 'On pace',
  not_enough_data: 'Not enough timed answers',
};

const pacingClass: Record<SkillPacing, string> = {
  slow: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  rushing: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  on_pace: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  not_enough_data: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

function formatSeconds(sec: number | null): string {
  if (sec === null) return '—';
  const s = Math.round(sec);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

function WeakAreaCard({ row }: { row: SkillReportRow }) {
  return (
    <li className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white">{row.skill}</div>
          {row.skill !== row.topicName && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.topicName}</div>
          )}
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${pacingClass[row.pacing]}`}
        >
          {pacingLabel[row.pacing]}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600 dark:text-slate-300">
        <span>
          {row.correct}/{row.attempts} correct ({row.accuracyPct}%)
        </span>
        <span>
          {formatSeconds(row.avgTimeSec)} avg · target {formatSeconds(row.expectedTimeSec)}
        </span>
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-400">{row.advice}</p>
    </li>
  );
}

/** Weak-area and pacing advice built from the student's own answers (GET /api/account/skill-report). */
export function SkillReportPanel({ subject }: { subject: 'overall' | 'math' | 'reading-writing' }) {
  const { apiFetch } = useAuth();
  const [report, setReport] = useState<SkillReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const query = subject === 'overall' ? '' : `?subject=${subject}`;
    apiFetch<{ report: SkillReport }>(`/api/account/skill-report${query}`)
      .then((res) => {
        if (active) setReport(res.report);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load skill report');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, subject]);

  const pacing = report?.pacing;

  return (
    <section
      aria-labelledby="skill-report-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2
          id="skill-report-heading"
          className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          Weak Areas &amp; Pacing
        </h2>
        {report && (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Based on your last {report.totalAttempts} answers
          </span>
        )}
      </div>

      {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {loading && !report && <p className="text-sm text-slate-500 dark:text-slate-400">Loading…</p>}

      {report && report.totalAttempts === 0 && (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Answer some practice questions and we will show which skills need work and whether your pace fits the SAT.
        </p>
      )}

      {report && report.totalAttempts > 0 && pacing && (
        <>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-4 flex gap-3">
            <Gauge className="h-5 w-5 shrink-0 text-blue-600 mt-0.5" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>Overall pace</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${pacingClass[pacing.status]}`}>
                  {pacingLabel[pacing.status]}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{pacing.advice}</p>
              {pacing.slowSkills.length > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1">
                  <Timer className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>Slowest skills: {pacing.slowSkills.slice(0, 3).join(', ')}</span>
                </p>
              )}
            </div>
          </div>

          {report.weakAreas.length > 0 ? (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.weakAreas.map((row) => (
                <WeakAreaCard key={`${row.subjectSlug}:${row.skill}`} row={row} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No weak skills right now. Skills show up here once you have answered at least 3 questions on them.
            </p>
          )}
        </>
      )}
    </section>
  );
}
