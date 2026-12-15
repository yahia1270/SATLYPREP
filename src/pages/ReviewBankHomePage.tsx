import React, { useEffect, useState } from 'react';
import { ArrowRight, ClipboardCheck, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { navLinkClick } from '../lib/navLink.ts';
import rwIllustration from '../assets/images/rw_card_illustration_1794768269961.jpg';
import mathIllustration from '../assets/images/math_card_illustration_1794768270276.jpg';

interface SubjectCounts {
  totalQuestions: number;
  uniqueSolved: number;
  completionPct: number;
}

interface ReviewBankHomePageProps {
  onNavigate: (route: NavRoute) => void;
}

const EMPTY: SubjectCounts = { totalQuestions: 0, uniqueSolved: 0, completionPct: 0 };

/**
 * Admin-only twin of the Question Bank home page. Every count and practice session here is
 * scoped to questions that are still Waiting for Approval, so admins can review them by solving.
 */
export function ReviewBankHomePage({ onNavigate }: ReviewBankHomePageProps) {
  const { apiFetch, profile } = useAuth();
  const [rw, setRw] = useState<SubjectCounts>(EMPTY);
  const [math, setMath] = useState<SubjectCounts>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = (slug: 'reading-writing' | 'math') =>
      apiFetch<SubjectCounts>(
        `/api/question-bank/subject/${slug}?approvalStatus=waiting_for_approval`
      );
    setLoading(true);
    Promise.all([load('reading-writing'), load('math')])
      .then(([rwRes, mathRes]) => {
        if (cancelled) return;
        setRw(rwRes);
        setMath(mathRes);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load Review Bank.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, profile?.id]);

  const exportAllWaiting = async () => {
    setExporting(true);
    setError(null);
    try {
      const res = await apiFetch<{ csv: string; count: number; filename: string }>(
        '/api/admin/questions/export?approvalStatus=waiting_for_approval'
      );
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'satlyprep_waiting_approval_questions.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export questions CSV.');
    } finally {
      setExporting(false);
    }
  };

  const total = rw.totalQuestions + math.totalQuestions;

  const cards = [
    {
      key: 'rw',
      title: 'Reading & Writing',
      counts: rw,
      route: 'review-bank-rw' as const,
      gradient: 'from-fuchsia-600 via-purple-600 to-indigo-700',
      subText: 'text-violet-100/95',
      linkText: 'text-violet-700 hover:bg-violet-50',
      img: rwIllustration,
      alt: 'Reading and Writing study illustration',
    },
    {
      key: 'math',
      title: 'Math',
      counts: math,
      route: 'review-bank-math' as const,
      gradient: 'from-sky-500 via-cyan-600 to-blue-700',
      subText: 'text-sky-100/95',
      linkText: 'text-blue-700 hover:bg-sky-50',
      img: mathIllustration,
      alt: 'Mathematics study illustration',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <ClipboardCheck className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              Review Bank
            </h1>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              · {loading ? '—' : total} waiting for approval
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Solve pending questions exactly as students will see them, then approve them from the
            Admin Dashboard.
          </p>
        </div>
        <button
          type="button"
          disabled={exporting || loading || total === 0}
          onClick={exportAllWaiting}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          <span>{exporting ? 'Exporting...' : `Export All Waiting CSV (${total})`}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {cards.map((c) => (
          <div
            key={c.key}
            className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${c.gradient} text-white p-6 flex items-center justify-between gap-5 shadow-xs`}
          >
            <div className="flex-1 min-w-0 z-10 space-y-4">
              <div>
                <h2 className="text-xl font-display font-bold">{c.title}</h2>
                <div className={`flex items-center justify-between text-xs ${c.subText} mt-2 tabular-nums`}>
                  <span>
                    {loading
                      ? '—'
                      : `${c.counts.uniqueSolved} of ${c.counts.totalQuestions} pending solved`}
                  </span>
                  <span className="font-semibold">{loading ? '—' : `${c.counts.completionPct}%`}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/25 overflow-hidden mt-2">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-300"
                    style={{ width: `${c.counts.completionPct}%` }}
                  />
                </div>
              </div>

              <a
                href={`#${c.route}`}
                onClick={(e) => navLinkClick(e, () => onNavigate(c.route))}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white ${c.linkText} text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600`}
              >
                <span>Open</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="w-32 sm:w-40 h-28 rounded-xl overflow-hidden bg-white/15 border border-white/20 shrink-0">
              <img
                src={c.img}
                alt={c.alt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
