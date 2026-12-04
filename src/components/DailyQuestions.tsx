import React, { useCallback, useEffect, useState } from 'react';
import { backdropClose, useEscapeToClose } from '../hooks/useEscapeToClose.ts';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  Clock,
  Flame,
  LogIn,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { MathText } from './MathText.tsx';
import { EngineQuestion, QuestionEngineModal, startRetrySession } from './QuestionEngineModal.tsx';
import { restoreActiveSession } from '../lib/engineSession.ts';

export interface DailyQuestionCardData {
  id: number;
  code: string;
  subjectSlug: 'reading-writing' | 'math';
  subjectName: string;
  domainName: string;
  topicName: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'boss';
  promptPreview: string;
  stats: {
    avgTimeSec: number | null;
    avgAccuracyPct: number | null;
  };
  userStatus: {
    attemptedToday: boolean;
    solvedToday: boolean;
    attemptedEver: boolean;
    solvedEver: boolean;
  };
}

export interface DailyQuestionsResponse {
  dateKey: string;
  shouldShowPopup: boolean;
  studyStreak: number;
  rw: DailyQuestionCardData | null;
  math: DailyQuestionCardData | null;
}

function formatAvgTime(sec: number | null): string {
  if (sec === null) return '—';
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

// Official Digital SAT pacing: R&W is 64 min for 54 questions, Math is 70 min for 44.
const SAT_PACE_SEC: Record<DailyQuestionCardData['subjectSlug'], number> = {
  'reading-writing': Math.round((64 * 60) / 54),
  math: Math.round((70 * 60) / 44),
};

function difficultyTextClass(diff: DailyQuestionCardData['difficulty']): string {
  if (diff === 'boss') return 'text-blue-600 dark:text-blue-400';
  if (diff === 'hard') return 'text-rose-600 dark:text-rose-400';
  if (diff === 'medium') return 'text-amber-600 dark:text-amber-400';
  return 'text-emerald-600 dark:text-emerald-400';
}

function DailySubjectMiniCard({
  item,
  onSolve,
  launching,
  signedIn,
}: {
  item: DailyQuestionCardData;
  onSolve: () => void;
  launching: boolean;
  signedIn: boolean;
}) {
  const isRw = item.subjectSlug === 'reading-writing';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between gap-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold ${
              isRw ? 'text-purple-700 dark:text-purple-300' : 'text-blue-700 dark:text-blue-300'
            }`}
          >
            {isRw ? <BookOpen className="h-3.5 w-3.5" /> : <Calculator className="h-3.5 w-3.5" />}
            <span>{item.subjectName}</span>
          </span>
          <span className={`text-[11px] font-semibold capitalize ${difficultyTextClass(item.difficulty)}`}>
            {item.difficulty}
          </span>
        </div>

        <div>
          <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
            {item.topicName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
            {item.code}
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
          <MathText text={item.promptPreview} />
        </p>
      </div>

      <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
        {item.stats.avgAccuracyPct !== null ? (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Clock className="h-3 w-3 text-purple-500" />
              <span>Student Avg Time</span>
            </div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {formatAvgTime(item.stats.avgTimeSec)}
            </div>
          </div>

          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Target className="h-3 w-3 text-emerald-500" />
              <span>Avg Accuracy</span>
            </div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {item.stats.avgAccuracyPct}%
            </div>
          </div>
        </div>
        ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2.5 py-2">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Clock className="h-3 w-3 text-purple-500" />
              <span>SAT Pace Target</span>
            </div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
              {formatAvgTime(SAT_PACE_SEC[item.subjectSlug])}
            </div>
          </div>

          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2.5 py-2 min-w-0">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
              <Target className="h-3 w-3 text-emerald-500" />
              <span>Skill Area</span>
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 truncate" title={item.domainName}>
              {item.domainName || item.topicName}
            </div>
          </div>
        </div>
        )}

        <div className="flex items-center justify-end gap-2 text-[11px]">
          {signedIn && item.userStatus.solvedToday ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Solved today</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={launching}
              onClick={onSolve}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 disabled:opacity-50"
            >
              <span>{item.userStatus.attemptedToday ? 'Retry' : 'Solve'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function DailyChallengePopup() {
  const { loading: authLoading, profile, apiFetch } = useAuth();
  const [daily, setDaily] = useState<DailyQuestionsResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<{
    sessionId: number;
    title?: string;
    questions: EngineQuestion[];
  } | null>(() => restoreActiveSession('daily-popup'));

  const markSeenLocal = useCallback(
    (dateKey: string) => {
      if (!profile) return;
      try {
        localStorage.setItem(`satly_daily_popup_seen:${profile.id}:${dateKey}`, '1');
      } catch {
        // Ignore storage errors
      }
    },
    [profile]
  );

  const loadDaily = useCallback(async () => {
    if (!profile) return;
    try {
      const res = await apiFetch<DailyQuestionsResponse>('/api/question-bank/daily');
      setDaily(res);
      let seenLocal = false;
      try {
        seenLocal =
          localStorage.getItem(`satly_daily_popup_seen:${profile.id}:${res.dateKey}`) === '1';
      } catch {
        seenLocal = false;
      }
      if (
        res.shouldShowPopup &&
        !seenLocal &&
        profile.onboardingCompleted
      ) {
        setOpen(true);
      }
    } catch (err) {
      console.error('Failed to check daily challenge:', err);
    }
  }, [apiFetch, profile]);

  useEffect(() => {
    if (authLoading || !profile) {
      if (!profile) {
        setOpen(false);
        setDaily(null);
      }
      return;
    }
    void loadDaily();
  }, [authLoading, loadDaily, profile?.id]);

  const dismissPopup = async () => {
    if (daily) {
      markSeenLocal(daily.dateKey);
    }
    setOpen(false);
    try {
      await apiFetch('/api/question-bank/daily/dismiss', { method: 'POST' });
    } catch {
      // Ignore best-effort dismiss error
    }
  };

  useEscapeToClose(Boolean(open && daily && daily.rw && daily.math), () => {
    void dismissPopup();
  });

  const startDaily = async (target: 'both' | 'reading-writing' | 'math') => {
    setLaunching(true);
    setError(null);
    if (daily) {
      markSeenLocal(daily.dateKey);
    }
    try {
      const res = await apiFetch<{
        session: { id: number };
        questions: EngineQuestion[];
      }>('/api/question-bank/daily/start', {
        method: 'POST',
        body: JSON.stringify({ target }),
      });
      setOpen(false);
      setActiveSession({
        sessionId: res.session.id,
        questions: res.questions,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start daily questions.');
    } finally {
      setLaunching(false);
    }
  };

  const handleEngineClose = () => {
    setActiveSession(null);
    window.dispatchEvent(new CustomEvent('satly:daily-updated'));
    loadDaily();
  };

  return (
    <>
      {open && daily && daily.rw && daily.math && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={backdropClose(() => void dismissPopup())}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="daily-challenge-title"
            className="modal-panel w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
          >
            <div className="modal-sticky-header bg-white dark:bg-slate-900 p-4 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Daily SAT Warm-Up · {daily.dateKey}</span>
                  {daily.studyStreak > 0 && (
                    <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400">
                      · <Flame className="h-3.5 w-3.5" /> {daily.studyStreak}-day streak
                    </span>
                  )}
                </div>
                <h2
                  id="daily-challenge-title"
                  className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white mt-1.5"
                >
                  {daily.studyStreak > 0
                    ? `Keep your ${daily.studyStreak}-day streak going!`
                    : 'Kick off today with 2 quick Question Bank picks'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Solve today’s random Reading & Writing and Math questions.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissPopup}
                aria-label="Close daily challenge popup"
                className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3.5">
                <DailySubjectMiniCard
                  item={daily.rw}
                  onSolve={() => startDaily('reading-writing')}
                  launching={launching}
                  signedIn
                />
                <DailySubjectMiniCard
                  item={daily.math}
                  onSolve={() => startDaily('math')}
                  launching={launching}
                  signedIn
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={dismissPopup}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Maybe Later
                </button>
                <button
                  type="button"
                  disabled={launching}
                  onClick={() => startDaily('both')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  <span>{launching ? 'Loading Questions...' : "Solve Today's 2 Questions"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSession && (
        <QuestionEngineModal
          key={activeSession.sessionId}
          persistScope="daily-popup"
          sessionId={activeSession.sessionId}
          title={activeSession.title || 'Daily Questions · RW & Math'}
          questions={activeSession.questions}
          onClose={handleEngineClose}
          onRetryIncorrect={async (ids) => {
            const next = await startRetrySession(apiFetch, ids);
            setActiveSession({ ...next, title: 'Daily Questions · Retry Missed' });
          }}
          onSessionUpdated={() => {
            window.dispatchEvent(new CustomEvent('satly:daily-updated'));
            loadDaily();
          }}
        />
      )}
    </>
  );
}

export function DailyQuestionsSection() {
  const { loading: authLoading, profile, apiFetch, signInWithGoogle } = useAuth();
  const [daily, setDaily] = useState<DailyQuestionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<{
    sessionId: number;
    title?: string;
    questions: EngineQuestion[];
  } | null>(() => restoreActiveSession('daily-page'));

  const loadDaily = useCallback(async () => {
    try {
      const res = await apiFetch<DailyQuestionsResponse>('/api/question-bank/daily');
      setDaily(res);
    } catch (err) {
      console.error('Error loading daily questions:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (authLoading) return;
    void loadDaily();
  }, [authLoading, loadDaily, profile?.id]);

  useEffect(() => {
    const onRefresh = () => {
      loadDaily();
    };
    window.addEventListener('satly:daily-updated', onRefresh);
    return () => window.removeEventListener('satly:daily-updated', onRefresh);
  }, [loadDaily]);

  const startDaily = async (target: 'both' | 'reading-writing' | 'math') => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    setLaunching(true);
    setError(null);
    try {
      const res = await apiFetch<{
        session: { id: number };
        questions: EngineQuestion[];
      }>('/api/question-bank/daily/start', {
        method: 'POST',
        body: JSON.stringify({ target }),
      });
      setActiveSession({
        sessionId: res.session.id,
        questions: res.questions,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start daily questions.');
    } finally {
      setLaunching(false);
    }
  };

  if (loading && !daily) {
    return (
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Loading today&apos;s Daily Questions...
        </div>
      </section>
    );
  }

  if (!daily || !daily.rw || !daily.math) return null;

  const bothSolved = Boolean(profile && daily.rw.userStatus.solvedToday && daily.math.userStatus.solvedToday);

  return (
    <>
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Daily Questions · Reading &amp; Writing + Math
              </h2>
              <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
                {daily.dateKey}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Two random Question Bank picks refreshed daily.
            </p>
          </div>

          {profile ? (
            <button
              type="button"
              disabled={launching}
              onClick={() => startDaily('both')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors shrink-0 disabled:opacity-50 ${
                bothSolved
                  ? 'border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {bothSolved ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Solved Both · Practice Again</span>
                </>
              ) : (
                <>
                  <span>{launching ? 'Starting...' : 'Solve Daily Pair'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in to Solve</span>
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <DailySubjectMiniCard
            item={daily.rw}
            onSolve={() => startDaily('reading-writing')}
            launching={launching}
            signedIn={Boolean(profile)}
          />
          <DailySubjectMiniCard
            item={daily.math}
            onSolve={() => startDaily('math')}
            launching={launching}
            signedIn={Boolean(profile)}
          />
        </div>
      </section>

      {activeSession && (
        <QuestionEngineModal
          key={activeSession.sessionId}
          persistScope="daily-page"
          sessionId={activeSession.sessionId}
          title={activeSession.title || 'Daily Questions · RW & Math'}
          questions={activeSession.questions}
          onClose={() => {
            setActiveSession(null);
            loadDaily();
          }}
          onRetryIncorrect={async (ids) => {
            const next = await startRetrySession(apiFetch, ids);
            setActiveSession({ ...next, title: 'Daily Questions · Retry Missed' });
          }}
          onSessionUpdated={() => {
            loadDaily();
          }}
        />
      )}
    </>
  );
}
