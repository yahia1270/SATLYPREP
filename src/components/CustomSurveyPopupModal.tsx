import React, { useCallback, useEffect, useState } from 'react';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import {
  CheckCircle2,
  ClipboardList,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { StudentSurveyItemDTO } from '../lib/surveyTypes.ts';

export function CustomSurveyPopupModal() {
  const { profile, apiFetch } = useAuth();
  const [surveys, setSurveys] = useState<StudentSurveyItemDTO[]>([]);
  const [activeSurvey, setActiveSurvey] = useState<StudentSurveyItemDTO | null>(null);
  const [dismissedIds, setDismissedIds] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Record<string, string | string[] | number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadSurveys = useCallback(
    async (explicitSurveyId?: number) => {
      if (!profile) {
        setSurveys([]);
        setActiveSurvey(null);
        return;
      }
      try {
        const res = await apiFetch<{
          surveys: StudentSurveyItemDTO[];
          pendingPopupSurvey: StudentSurveyItemDTO | null;
        }>('/api/account/surveys');

        setSurveys(res.surveys);

        if (explicitSurveyId) {
          const target = res.surveys.find((s) => s.id === explicitSurveyId) || null;
          if (target) {
            setAnswers(target.myResponse?.answersJson ? { ...target.myResponse.answersJson } : {});
            setError(null);
            setSuccessMsg(null);
            setActiveSurvey(target);
          }
          return;
        }

        if (profile.onboardingCompleted && res.pendingPopupSurvey) {
          const pending = res.pendingPopupSurvey;
          if (!dismissedIds.includes(pending.id)) {
            setAnswers({});
            setError(null);
            setSuccessMsg(null);
            setActiveSurvey(pending);
          }
        }
      } catch (err) {
        console.error('Error loading custom surveys:', err);
      }
    },
    [apiFetch, dismissedIds, profile]
  );

  useEffect(() => {
    if (!profile || !profile.onboardingCompleted) return;
    loadSurveys();
  }, [loadSurveys, profile]);

  useEffect(() => {
    const onOpenCustom = (e: Event) => {
      const detail = (
        e as CustomEvent<{ surveyId?: number; survey?: StudentSurveyItemDTO }>
      ).detail;
      if (detail?.survey) {
        setAnswers(
          detail.survey.myResponse?.answersJson
            ? { ...detail.survey.myResponse.answersJson }
            : {}
        );
        setError(null);
        setSuccessMsg(null);
        setActiveSurvey(detail.survey);
        return;
      }
      if (detail?.surveyId) {
        const cached = surveys.find((s) => s.id === detail.surveyId);
        if (cached) {
          setAnswers(cached.myResponse?.answersJson ? { ...cached.myResponse.answersJson } : {});
          setError(null);
          setSuccessMsg(null);
          setActiveSurvey(cached);
        } else {
          loadSurveys(detail.surveyId);
        }
      }
    };
    const onRefresh = () => {
      loadSurveys();
    };
    window.addEventListener('satly:open-custom-survey', onOpenCustom);
    window.addEventListener('satly:surveys-updated', onRefresh);
    return () => {
      window.removeEventListener('satly:open-custom-survey', onOpenCustom);
      window.removeEventListener('satly:surveys-updated', onRefresh);
    };
  }, [loadSurveys, surveys]);

  if (!profile || !activeSurvey) {
    return null;
  }

  const setSingleValue = (questionId: number, value: string | number) => {
    setAnswers((prev) => ({ ...prev, [String(questionId)]: value }));
  };

  const toggleMultiChoice = (questionId: number, option: string) => {
    setAnswers((prev) => {
      const key = String(questionId);
      const current = Array.isArray(prev[key]) ? (prev[key] as string[]) : [];
      const exists = current.includes(option);
      const next = exists ? current.filter((v) => v !== option) : [...current, option];
      return { ...prev, [key]: next };
    });
  };

  const handleClose = () => {
    if (submitting) return;
    setDismissedIds((prev) => (prev.includes(activeSurvey.id) ? prev : [...prev, activeSurvey.id]));
    setActiveSurvey(null);
    setError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    for (const q of activeSurvey.questions) {
      if (!q.isRequired) continue;
      const val = answers[String(q.id)];
      if (q.questionType === 'multiple_choice') {
        if (!Array.isArray(val) || val.length === 0) {
          setError(`Please select at least one option for "${q.questionText}".`);
          return;
        }
      } else if (q.questionType === 'rating') {
        const n = Number(val);
        if (!Number.isFinite(n) || n < 1 || n > 5) {
          setError(`Please choose a rating (1–5) for "${q.questionText}".`);
          return;
        }
      } else if (q.questionType === 'number') {
        if (val === undefined || val === null || String(val).trim() === '' || !Number.isFinite(Number(val))) {
          setError(`Please enter a valid number for "${q.questionText}".`);
          return;
        }
      } else {
        if (typeof val !== 'string' || val.trim().length === 0) {
          setError(`Please answer "${q.questionText}".`);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      await apiFetch(`/api/account/surveys/${activeSurvey.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      setSuccessMsg('Thank you! Your survey response has been recorded.');
      window.dispatchEvent(new CustomEvent('satly:surveys-updated'));
      setTimeout(() => {
        setActiveSurvey(null);
        setSuccessMsg(null);
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit survey.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAlreadyAnswered = Boolean(activeSurvey.myResponse) && !activeSurvey.allowEdit;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) handleClose();
      }}
    >
      <EscapeToClose enabled={!submitting} onClose={handleClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-survey-modal-title"
        className="modal-panel w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="modal-sticky-header px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <ClipboardList className="h-3.5 w-3.5" />
              <span>
                SatlyPrep Survey · {activeSurvey.questions.length} question
                {activeSurvey.questions.length === 1 ? '' : 's'}
              </span>
            </div>
            <h2
              id="custom-survey-modal-title"
              className="text-xl font-display font-bold text-slate-900 dark:text-white mt-1 text-balance"
            >
              {activeSurvey.title}
            </h2>
            {activeSurvey.description && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {activeSurvey.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close survey popup"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-4">
            {activeSurvey.questions.map((q, idx) => {
              const rawVal = answers[String(q.id)];
              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <label id={`survey-question-${q.id}`} className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      {q.questionText}
                      {q.isRequired && <span className="text-rose-500 ml-1">*</span>}
                    </label>
                  </div>

                  {q.questionType === 'single_choice' && (
                    <div className="space-y-2 pt-1">
                      {q.optionsJson.map((opt) => {
                        const selected = rawVal === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={isAlreadyAnswered || submitting}
                            onClick={() => setSingleValue(q.id, opt)}
                            className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-sm flex items-center gap-2.5 transition-colors ${
                              selected
                                ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-100 font-medium'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'border-blue-600 bg-blue-600'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                            </span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.questionType === 'multiple_choice' && (
                    <div className="space-y-2 pt-1">
                      {q.optionsJson.map((opt) => {
                        const selectedArr = Array.isArray(rawVal) ? rawVal : [];
                        const checked = selectedArr.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={isAlreadyAnswered || submitting}
                            onClick={() => toggleMultiChoice(q.id, opt)}
                            className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-sm flex items-center gap-2.5 transition-colors ${
                              checked
                                ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-100 font-medium'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              readOnly
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 pointer-events-none"
                            />
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.questionType === 'rating' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const current = Number(rawVal) || 0;
                        const active = current === star;
                        return (
                          <button
                            key={star}
                            type="button"
                            disabled={isAlreadyAnswered || submitting}
                            onClick={() => setSingleValue(q.id, star)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-mono font-semibold tabular-nums transition-colors ${
                              active
                                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                current >= star ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                              }`}
                            />
                            <span>{star}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.questionType === 'number' && (
                    <input
                      aria-labelledby={`survey-question-${q.id}`}
                      type="number"
                      step="any"
                      disabled={isAlreadyAnswered || submitting}
                      value={rawVal !== undefined && rawVal !== null ? String(rawVal) : ''}
                      onChange={(e) => setSingleValue(q.id, e.target.value)}
                      placeholder="Enter a number..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                    />
                  )}

                  {q.questionType === 'short_text' && (
                    <input
                      aria-labelledby={`survey-question-${q.id}`}
                      type="text"
                      maxLength={300}
                      disabled={isAlreadyAnswered || submitting}
                      value={typeof rawVal === 'string' ? rawVal : ''}
                      onChange={(e) => setSingleValue(q.id, e.target.value)}
                      placeholder="Type your answer..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  )}

                  {q.questionType === 'long_text' && (
                    <textarea
                      aria-labelledby={`survey-question-${q.id}`}
                      rows={3}
                      maxLength={4000}
                      disabled={isAlreadyAnswered || submitting}
                      value={typeof rawVal === 'string' ? rawVal : ''}
                      onChange={(e) => setSingleValue(q.id, e.target.value)}
                      placeholder="Write your detailed response..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAlreadyAnswered
                ? 'You have already submitted this survey.'
                : 'Your answers help personalize SatlyPrep for you.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {isAlreadyAnswered ? 'Close' : 'Later'}
              </button>
              {!isAlreadyAnswered && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {submitting
                    ? 'Submitting...'
                    : activeSurvey.myResponse
                    ? 'Update Response'
                    : 'Submit Survey'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
