import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { StudentGradeItem } from '../lib/watermarkImage.ts';
import { WatermarkedGradeImage } from '../components/WatermarkedGradeImage.tsx';
import { AdminStudentGradesPanel } from '../components/AdminStudentGradesPanel.tsx';

type ScoreFilter = 'all' | '1500plus' | '1400to1490';

function extractNumericTotal(item: StudentGradeItem): number | null {
  if (typeof item.rwScore === 'number' && typeof item.mathScore === 'number') {
    return item.rwScore + item.mathScore;
  }
  const match = /\b(1[0-6]\d{2}|[4-9]\d{2})\b/.exec(item.scoreText || '');
  if (match) {
    const val = Number(match[1]);
    if (val >= 400 && val <= 1600) return val;
  }
  return null;
}

export function OurStudentsGradesPage() {
  const { profile, securityStatus } = useAuth();
  const isVerifiedAdmin = Boolean(
    profile?.role === 'admin' &&
      !securityStatus.requiresTwoFactor &&
      !securityStatus.requiresAdminGate
  );

  const [grades, setGrades] = useState<StudentGradeItem[]>([]);
  const [hasVerifiedResults, setHasVerifiedResults] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ScoreFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const loadGrades = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/student-grades', { credentials: 'include' });
      const data = (await res.json()) as {
        grades?: StudentGradeItem[];
        hasVerifiedResults?: boolean;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load student grades.');
      }
      setGrades(data.grades || []);
      setHasVerifiedResults(Boolean(data.hasVerifiedResults));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load student grades.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGrades();
  }, [loadGrades]);

  const filteredGrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grades.filter((item) => {
      const total = extractNumericTotal(item);
      if (filter === '1500plus' && (total === null || total < 1500)) return false;
      if (filter === '1400to1490' && (total === null || total < 1400 || total >= 1500)) {
        return false;
      }
      if (!q) return true;
      return (
        item.studentName.toLowerCase().includes(q) ||
        item.scoreText.toLowerCase().includes(q) ||
        item.examSession.toLowerCase().includes(q) ||
        item.caption.toLowerCase().includes(q)
      );
    });
  }, [filter, grades, searchQuery]);

  const metrics = useMemo(() => {
    const numericTotals = grades
      .map(extractNumericTotal)
      .filter((v): v is number => v !== null);
    const highest = numericTotals.length > 0 ? Math.max(...numericTotals) : null;
    const avg =
      numericTotals.length > 0
        ? Math.round(numericTotals.reduce((acc, v) => acc + v, 0) / numericTotals.length)
        : null;
    return {
      totalCount: grades.length,
      highest,
      average: avg,
    };
  }, [grades]);

  const activeLightboxItem =
    lightboxIndex !== null && filteredGrades[lightboxIndex]
      ? filteredGrades[lightboxIndex]
      : null;

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null || filteredGrades.length === 0
            ? prev
            : (prev + 1) % filteredGrades.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null || filteredGrades.length === 0
            ? prev
            : (prev - 1 + filteredGrades.length) % filteredGrades.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredGrades.length, lightboxIndex]);

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <Award className="h-4 w-4 shrink-0" />
            <span>{hasVerifiedResults ? 'Verified Student Outcomes' : 'Student Results'}</span>
            <span aria-hidden="true">·</span>
            <span>Watermarked Score Archive</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            Student Results
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Digital SAT score reports shared by students, with personal details hidden and SatlyPrep
            watermarks applied. Results marked “Verified SatlyPrep student” were confirmed to come
            from students who prepared on SatlyPrep.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isVerifiedAdmin && (
            <button
              type="button"
              onClick={() => setShowAdminPanel((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showAdminPanel
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {showAdminPanel ? (
                <>
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  <span>Close Upload Manager</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Upload &amp; Manage Grades</span>
                </>
              )}
            </button>
          )}
        </div>
      </section>

      {/* Admin Upload & Management Drawer (Admin-only) */}
      {isVerifiedAdmin && showAdminPanel && (
        <AdminStudentGradesPanel onChanged={loadGrades} />
      )}

      {/* Real Computed Metrics Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Published Score Reports
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
            {metrics.totalCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Highest Reported Score
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
            {metrics.highest !== null ? `${metrics.highest} / 1600` : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Average Verified Score
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
            {metrics.average !== null ? `${metrics.average} / 1600` : '—'}
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start">
          {(
            [
              { id: 'all', label: 'All Results' },
              { id: '1500plus', label: '1500+' },
              { id: '1400to1490', label: '1400–1490' },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setFilter(tabItem.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === tabItem.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            aria-label="Search students or exam sessions"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student or exam session..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Gallery Grid */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Loading student grades gallery...</span>
        </div>
      ) : filteredGrades.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-10 text-center space-y-3">
          <Award className="h-8 w-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              {grades.length === 0
                ? 'No Student Grade Screenshots Published Yet'
                : 'No Results Match Your Current Filter'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {grades.length === 0
                ? 'Verified Digital SAT student score reports uploaded by administrators will appear here with protective multi-layer watermarks.'
                : 'Try clearing your search query or switching back to All Results.'}
            </p>
          </div>
          {isVerifiedAdmin && grades.length === 0 && !showAdminPanel && (
            <button
              type="button"
              onClick={() => setShowAdminPanel(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Upload className="h-4 w-4" />
              <span>Upload First Student Grade</span>
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredGrades.map((item, idx) => {
            const metaParts = [
              item.examSession || null,
              item.rwScore ? `${item.rwScore} R&W` : null,
              item.mathScore ? `${item.mathScore} Math` : null,
            ].filter(Boolean);

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="p-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800">
                  <WatermarkedGradeImage
                    src={item.imageUrl}
                    alt={`${item.studentName} SAT grade screenshot`}
                    watermarkText={item.watermarkStampText}
                    studentName={item.studentName}
                    examSession={item.examSession}
                    interactive
                    onClick={() => setLightboxIndex(idx)}
                    className="aspect-[4/3] w-full rounded-xl"
                  />
                </div>

                <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="text-base font-display font-bold text-slate-900 dark:text-white truncate">
                        {item.studentName}
                      </h2>
                      {item.scoreText && (
                        <span className="text-base font-display font-extrabold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                          {item.scoreText}
                        </span>
                      )}
                    </div>

                    {item.isVerifiedPlatformStudent && (
                      <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <Award className="h-3 w-3" /> Verified SatlyPrep student
                      </p>
                    )}

                    {metaParts.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {metaParts.join(' · ')}
                      </p>
                    )}

                    {item.caption && (
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                        {item.caption}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Multi-Watermarked</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      Inspect Report
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Fullscreen Lightbox Modal */}
      {activeLightboxItem && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${activeLightboxItem.studentName} grade report`}
            onClick={(e) => e.stopPropagation()}
            className="modal-panel w-full max-w-5xl rounded-2xl border border-slate-800 bg-slate-900 text-white shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800">
              <div className="min-w-0">
                <div className="flex items-baseline gap-3 flex-wrap">
                  <h2 className="text-base font-display font-bold text-white truncate">
                    {activeLightboxItem.studentName}
                  </h2>
                  {activeLightboxItem.scoreText && (
                    <span className="text-base font-display font-extrabold text-blue-400 tabular-nums">
                      {activeLightboxItem.scoreText}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {[
                    activeLightboxItem.examSession || null,
                    activeLightboxItem.rwScore ? `${activeLightboxItem.rwScore} R&W` : null,
                    activeLightboxItem.mathScore ? `${activeLightboxItem.mathScore} Math` : null,
                    'Protected by SatlyPrep Watermarks',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {filteredGrades.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxIndex(
                          (lightboxIndex - 1 + filteredGrades.length) % filteredGrades.length
                        )
                      }
                      aria-label="Previous student grade"
                      className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxIndex((lightboxIndex + 1) % filteredGrades.length)
                      }
                      aria-label="Next student grade"
                      className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Close grade viewer"
                  className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-950 p-4 flex items-center justify-center">
              <WatermarkedGradeImage
                src={activeLightboxItem.imageUrl}
                alt={`${activeLightboxItem.studentName} SAT score report`}
                watermarkText={activeLightboxItem.watermarkStampText}
                studentName={activeLightboxItem.studentName}
                examSession={activeLightboxItem.examSession}
                className="w-full max-h-[68vh] rounded-xl"
                imgClassName="w-full max-h-[68vh] object-contain mx-auto"
              />
            </div>

            {activeLightboxItem.caption && (
              <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-900 text-xs sm:text-sm text-slate-300">
                {activeLightboxItem.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
