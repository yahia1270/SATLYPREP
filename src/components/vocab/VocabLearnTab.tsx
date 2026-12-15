import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ListChecks,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  VocabLanguageCode,
  VocabQuestionDTO,
  VocabWordDTO,
} from '../../lib/vocab.ts';
import { VocabTranslationDisplay } from './VocabTranslationDisplay.tsx';

interface LearnSessionResponse {
  session: {
    id: number;
    batchNumber: number;
    stage: 'study' | 'quiz' | 'completed';
    currentWordIndex: number;
    totalQuestions: number;
    answeredCount: number;
    correctCount: number;
    status: 'in_progress' | 'completed';
  };
  words: VocabWordDTO[];
  questions: VocabQuestionDTO[];
}

export function VocabLearnTab({
  preferredLanguage,
  totalBatches,
  onProgressUpdated,
}: {
  preferredLanguage: VocabLanguageCode;
  totalBatches: number;
  onProgressUpdated: () => void;
}) {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<LearnSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Quiz state
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [questionStartedAt, setQuestionStartedAt] = useState<number>(Date.now());

  const startOrResume = useCallback(
    async (opts?: { batchNumber?: number; forceNew?: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<LearnSessionResponse>('/api/vocab/learn/start', {
          method: 'POST',
          body: JSON.stringify(opts ?? {}),
        });
        setData(res);
        const firstUnanswered = res.questions.findIndex((q) => !q.attempt);
        setQuestionIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
        setSelectedChoice(null);
        setQuestionStartedAt(Date.now());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not start Learn session.');
      } finally {
        setLoading(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    void startOrResume();
  }, [startOrResume]);

  const handleToggleSave = async (word: VocabWordDTO) => {
    try {
      if (word.saved.isSaved) {
        await apiFetch(`/api/vocab/saved/${word.id}`, { method: 'DELETE' });
      } else {
        await apiFetch('/api/vocab/saved', {
          method: 'POST',
          body: JSON.stringify({ wordId: word.id }),
        });
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              words: prev.words.map((w) =>
                w.id === word.id
                  ? { ...w, saved: { ...w.saved, isSaved: !w.saved.isSaved } }
                  : w
              ),
            }
          : prev
      );
      onProgressUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update saved word.');
    }
  };

  const updateLearnProgress = async (nextIndex: number, nextStage?: 'study' | 'quiz') => {
    if (!data) return;
    setBusy(true);
    try {
      await apiFetch(`/api/vocab/learn/${data.session.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          currentWordIndex: nextIndex,
          ...(nextStage ? { stage: nextStage } : {}),
        }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              session: {
                ...prev.session,
                currentWordIndex: nextIndex,
                stage: nextStage ?? prev.session.stage,
              },
            }
          : prev
      );
      if (nextStage === 'quiz') {
        setQuestionStartedAt(Date.now());
        onProgressUpdated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save progress.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitQuizAnswer = async (choiceLabel: 'A' | 'B' | 'C' | 'D') => {
    if (!data || submitting) return;
    const currentQ = data.questions[questionIndex];
    if (!currentQ || currentQ.attempt) return;

    setSelectedChoice(choiceLabel);
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        selectedChoice: string;
        correctChoice: string;
        explanation: string;
        choiceExplanations: Record<string, string>;
        session: {
          answeredCount: number;
          correctCount: number;
          totalQuestions: number;
          status: 'in_progress' | 'completed';
          stage: 'study' | 'quiz' | 'completed';
        };
      }>(`/api/vocab/sessions/${data.session.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: currentQ.id,
          selectedChoice: choiceLabel,
          timeSpentMs: Math.max(0, Date.now() - questionStartedAt),
        }),
      });

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          session: {
            ...prev.session,
            ...res.session,
          },
          questions: prev.questions.map((q) =>
            q.id === currentQ.id
              ? {
                  ...q,
                  attempt: {
                    selectedChoice: res.selectedChoice,
                    isCorrect: res.isCorrect,
                    correctChoice: res.correctChoice,
                    explanation: res.explanation,
                    choiceExplanations: res.choiceExplanations,
                  },
                }
              : q
          ),
        };
      });
      onProgressUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit answer.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 animate-pulse space-y-4">
        <div className="h-6 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-44 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 flex items-center justify-between gap-4">
        <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
        <button
          type="button"
          onClick={() => startOrResume()}
          className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { session, words, questions } = data;
  const currentWord = words[session.currentWordIndex] ?? words[0];
  const currentQ = questions[questionIndex];

  return (
    <div className="space-y-6">
      {/* Batch Switcher Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
            10-Word Sessions:
          </span>
          {Array.from({ length: Math.max(1, totalBatches) }).map((_, i) => {
            const batchNum = i + 1;
            const active = session.batchNumber === batchNum;
            return (
              <button
                key={batchNum}
                type="button"
                onClick={() => startOrResume({ batchNumber: batchNum, forceNew: true })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                Batch {batchNum}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            className={`px-2.5 py-1 rounded-md ${
              session.stage === 'study'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            1. Word Study ({words.length})
          </span>
          <span className="text-slate-500 dark:text-slate-400">→</span>
          <span
            className={`px-2.5 py-1 rounded-md ${
              session.stage === 'quiz' || session.stage === 'completed'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            2. Context Quiz ({questions.length})
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Stage 1: Two-Zone Word Study Deck */}
      {session.stage === 'study' && currentWord && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Interactive Word Card (Left/Top Zone) */}
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">
                      Word {session.currentWordIndex + 1} of {words.length}
                    </span>
                    <span>·</span>
                    <span className="uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {currentWord.partOfSpeech}
                    </span>
                  </div>
                  <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-1">
                    {currentWord.word}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleSave(currentWord)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    currentWord.saved.isSaved
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {currentWord.saved.isSaved ? (
                    <>
                      <BookmarkCheck className="h-4 w-4 text-amber-500" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      <span>Save Word</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  English Definition
                </div>
                <p className="text-lg font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                  {currentWord.definitionEn}
                </p>
              </div>

              <VocabTranslationDisplay
                translations={currentWord.translations}
                preferredLanguage={preferredLanguage}
              />

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  SAT Example Sentence
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  “{currentWord.exampleSentence}”
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Synonyms
                  </div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-1">
                    {currentWord.synonyms.join(', ')}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">
                    Antonyms
                  </div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-1">
                    {currentWord.antonyms.join(', ')}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-400">
                    Word Root
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                    {currentWord.wordRoot}
                  </p>
                </div>
              </div>
            </div>

            {/* Study Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={session.currentWordIndex === 0 || busy}
                onClick={() => updateLearnProgress(session.currentWordIndex - 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>

              {session.currentWordIndex < words.length - 1 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateLearnProgress(session.currentWordIndex + 1)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Next Word</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateLearnProgress(session.currentWordIndex, 'quiz')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ListChecks className="h-4 w-4" />
                  <span>Start Context Check Quiz ({questions.length} Questions)</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Zone: 10-Word Deck Index */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white mb-3">
                Session Words ({words.length})
              </h3>
              <div className="space-y-1.5">
                {words.map((w, idx) => {
                  const isCurrent = idx === session.currentWordIndex;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      disabled={busy}
                      onClick={() => updateLearnProgress(idx)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="truncate">
                        <span className="font-mono text-slate-500 dark:text-slate-400 mr-2">{idx + 1}.</span>
                        {w.word}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize shrink-0">
                        {w.partOfSpeech}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => updateLearnProgress(session.currentWordIndex, 'quiz')}
              className="w-full py-2.5 px-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors cursor-pointer"
            >
              Skip Deck &amp; Take Context Quiz
            </button>
          </aside>
        </div>
      )}

      {/* Stage 2: Context & Usage MCQ Quiz */}
      {session.stage === 'quiz' && currentQ && (
        <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Context Check · Batch {session.batchNumber}
              </span>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                Question {questionIndex + 1} of {questions.length} · Score: {session.correctCount}/
                {session.answeredCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateLearnProgress(0, 'study')}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
            >
              Review Word Cards
            </button>
          </div>

          {currentQ.passageText && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {currentQ.passageText}
            </div>
          )}

          <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white">
            {currentQ.promptText}
          </h3>

          <div className="space-y-3">
            {currentQ.choices.map((choice) => {
              const attempt = currentQ.attempt;
              const isSelected = attempt
                ? attempt.selectedChoice === choice.label
                : selectedChoice === choice.label;
              const isRightChoice = attempt?.correctChoice === choice.label;

              let cardCls =
                'border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-400 bg-white dark:bg-slate-900';
              if (attempt) {
                if (isRightChoice) {
                  cardCls =
                    'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100';
                } else if (isSelected && !attempt.isCorrect) {
                  cardCls =
                    'border-red-500 bg-red-50/70 dark:bg-red-950/30 text-red-950 dark:text-red-100';
                } else {
                  cardCls = 'border-slate-200 dark:border-slate-800 opacity-75';
                }
              }

              return (
                <button
                  key={choice.label}
                  type="button"
                  disabled={Boolean(attempt) || submitting}
                  onClick={() => handleSubmitQuizAnswer(choice.label)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer disabled:cursor-default ${cardCls}`}
                >
                  <div className="flex items-start gap-3">
                    <span className="h-6 w-6 rounded-md border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs font-mono font-bold shrink-0">
                      {choice.label}
                    </span>
                    <div className="flex-1 space-y-1">
                      <div className="text-sm font-medium">{choice.choiceText}</div>
                      {attempt && attempt.choiceExplanations[choice.label] && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                          {attempt.choiceExplanations[choice.label]}
                        </div>
                      )}
                    </div>
                    {attempt && isRightChoice && (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                    )}
                    {attempt && isSelected && !attempt.isCorrect && (
                      <XCircle className="h-5 w-5 text-red-500 shrink-0" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {currentQ.attempt && (
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                currentQ.attempt.isCorrect
                  ? 'border-emerald-500/50 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-red-500/50 bg-red-50/70 dark:bg-red-950/30'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                {currentQ.attempt.isCorrect ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    Correct
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                    <XCircle className="h-4 w-4" />
                    Incorrect · Correct Answer: {currentQ.attempt.correctChoice}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {currentQ.attempt.explanation}
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={questionIndex === 0}
              onClick={() => setQuestionIndex((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>

            {questionIndex < questions.length - 1 ? (
              <button
                type="button"
                disabled={!currentQ.attempt}
                onClick={() => {
                  setQuestionIndex((i) => i + 1);
                  setSelectedChoice(null);
                  setQuestionStartedAt(Date.now());
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                <span>Next Question</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {currentQ.attempt ? 'Session finishing...' : 'Select an answer to finish'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Stage 3: Session Completed */}
      {session.stage === 'completed' && (
        <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5">
          <div className="h-12 w-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Batch {session.batchNumber} Complete
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              You studied {words.length} SAT words and scored{' '}
              <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                {session.correctCount}/{session.totalQuestions}
              </span>{' '}
              (
              {session.totalQuestions > 0
                ? Math.round((session.correctCount / session.totalQuestions) * 100)
                : 0}
              %) on the Context Check quiz.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                startOrResume({
                  batchNumber: session.batchNumber < totalBatches ? session.batchNumber + 1 : 1,
                  forceNew: true,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              <span>
                {session.batchNumber < totalBatches
                  ? `Start Batch ${session.batchNumber + 1}`
                  : 'Restart Batch 1'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                startOrResume({ batchNumber: session.batchNumber, forceNew: true })
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry Batch {session.batchNumber}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
