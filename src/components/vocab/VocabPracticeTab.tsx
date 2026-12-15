import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  HelpCircle,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type {
  VocabCollectionDTO,
  VocabPracticeQuizMode,
  VocabQuestionDTO,
  VocabScope,
} from '../../lib/vocab.ts';

interface PracticeSessionPayload {
  session: {
    id: number;
    quizMode: VocabPracticeQuizMode;
    scope: VocabScope;
    totalQuestions: number;
    answeredCount: number;
    correctCount: number;
    status: 'in_progress' | 'completed';
  };
  questions: VocabQuestionDTO[];
}

const PRACTICE_MODES: Array<{
  id: VocabPracticeQuizMode;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'definition',
    title: 'A. Definition Quiz',
    subtitle: 'Given an SAT word, select its precise English definition.',
    icon: BookOpen,
  },
  {
    id: 'recognition',
    title: 'B. Word Recognition',
    subtitle: 'Given a definition, identify the matching SAT word.',
    icon: HelpCircle,
  },
  {
    id: 'sentence_completion',
    title: 'C. Sentence Completion',
    subtitle: 'Read an academic sentence with ______ and pick the missing word.',
    icon: FileText,
  },
  {
    id: 'synonym_antonym',
    title: 'D. Synonyms & Antonyms',
    subtitle: 'Match subtle shades of similar or opposite academic meaning.',
    icon: Sparkles,
  },
];

export function VocabPracticeTab({
  collections,
  onProgressUpdated,
}: {
  collections: VocabCollectionDTO[];
  onProgressUpdated: () => void;
}) {
  const { apiFetch } = useAuth();
  const [selectedMode, setSelectedMode] = useState<VocabPracticeQuizMode>('definition');
  const [scope, setScope] = useState<VocabScope>('all');
  const [collectionId, setCollectionId] = useState<number | ''>('');
  const [questionCount, setQuestionCount] = useState<number>(10);

  const [sessionData, setSessionData] = useState<PracticeSessionPayload | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questionStartedAt, setQuestionStartedAt] = useState<number>(Date.now());

  const startQuiz = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiFetch<PracticeSessionPayload>('/api/vocab/practice/start', {
        method: 'POST',
        body: JSON.stringify({
          mode: selectedMode,
          scope,
          collectionId: scope === 'collection' && collectionId ? Number(collectionId) : null,
          count: questionCount,
        }),
      });
      setSessionData(payload);
      setQuestionIndex(0);
      setSelectedChoice(null);
      setQuestionStartedAt(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Practice quiz.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAnswer = async (choiceLabel: 'A' | 'B' | 'C' | 'D') => {
    if (!sessionData || submitting) return;
    const currentQ = sessionData.questions[questionIndex];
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
        };
      }>(`/api/vocab/sessions/${sessionData.session.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: currentQ.id,
          selectedChoice: choiceLabel,
          timeSpentMs: Math.max(0, Date.now() - questionStartedAt),
        }),
      });

      setSessionData((prev) =>
        prev
          ? {
              ...prev,
              session: { ...prev.session, ...res.session },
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
            }
          : prev
      );
      onProgressUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grade answer.');
    } finally {
      setSubmitting(false);
    }
  };

  // Setup Screen
  if (!sessionData) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PRACTICE_MODES.map((mode) => {
            const Icon = mode.icon;
            const active = selectedMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSelectedMode(mode.id)}
                className={`text-left rounded-2xl border p-5 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 ring-1 ring-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-400'
                }`}
              >
                <div className="flex items-center gap-3 mb-2">
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                    {mode.title}
                  </h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{mode.subtitle}</p>
              </button>
            );
          })}
        </div>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="vocab-practice-word-scope" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Word Scope
              </label>
              <select
                id="vocab-practice-word-scope"
                value={scope}
                onChange={(e) => setScope(e.target.value as VocabScope)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="all">All Curated Words</option>
                <option value="due">Due for Review</option>
                <option value="learning">Currently Learning</option>
                <option value="saved">My Saved Words</option>
                {collections.length > 0 && (
                  <option value="collection">Specific Collection</option>
                )}
              </select>
            </div>

            {scope === 'collection' && collections.length > 0 && (
              <div>
                <label htmlFor="vocab-practice-personal-collection" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Personal Collection
                </label>
                <select
                  id="vocab-practice-personal-collection"
                  value={collectionId}
                  onChange={(e) =>
                    setCollectionId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Select a collection</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.wordCount})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="vocab-practice-questions-per-session" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Questions per Session
              </label>
              <select
                id="vocab-practice-questions-per-session"
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value={5}>5 Questions</option>
                <option value={10}>10 Questions</option>
                <option value={15}>15 Questions</option>
                <option value={20}>20 Questions</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={loading || (scope === 'collection' && !collectionId)}
              onClick={startQuiz}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
            >
              <span>{loading ? 'Preparing Quiz...' : 'Start Practice Quiz'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>
    );
  }

  const { session, questions } = sessionData;
  const currentQ = questions[questionIndex];

  if (session.status === 'completed' && questionIndex >= questions.length - 1 && currentQ?.attempt) {
    // Allow staying on last feedback OR viewing summary cleanly via toggle/button
  }

  const showSummary = session.status === 'completed' && questionIndex >= questions.length;

  if (showSummary) {
    const pct =
      session.totalQuestions > 0
        ? Math.round((session.correctCount / session.totalQuestions) * 100)
        : 0;
    return (
      <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5">
        <div className="h-12 w-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div>
          <h3 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Practice Quiz Complete
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Score:{' '}
            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
              {session.correctCount}/{session.totalQuestions} ({pct}%)
            </span>
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={startQuiz}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>New Randomized Round</span>
          </button>
          <button
            type="button"
            onClick={() => setSessionData(null)}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Change Mode
          </button>
        </div>
      </div>
    );
  }

  if (!currentQ) return null;

  return (
    <div className="max-w-3xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {PRACTICE_MODES.find((m) => m.id === session.quizMode)?.title ?? 'Practice'}
          </span>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            Question {questionIndex + 1} of {questions.length} · Correct: {session.correctCount}/
            {session.answeredCount}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSessionData(null)}
          className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
        >
          Exit Quiz
        </button>
      </div>

      {currentQ.passageText && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed">
          {currentQ.passageText}
        </div>
      )}

      <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white">
        {currentQ.promptText}
      </h3>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {currentQ.choices.map((choice) => {
          const attempt = currentQ.attempt;
          const isSelected = attempt
            ? attempt.selectedChoice === choice.label
            : selectedChoice === choice.label;
          const isRight = attempt?.correctChoice === choice.label;

          let cls =
            'border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-400 bg-white dark:bg-slate-900';
          if (attempt) {
            if (isRight) {
              cls =
                'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100';
            } else if (isSelected && !attempt.isCorrect) {
              cls =
                'border-red-500 bg-red-50/70 dark:bg-red-950/30 text-red-950 dark:text-red-100';
            } else {
              cls = 'border-slate-200 dark:border-slate-800 opacity-75';
            }
          }

          return (
            <button
              key={choice.label}
              type="button"
              disabled={Boolean(attempt) || submitting}
              onClick={() => handleSubmitAnswer(choice.label)}
              className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer disabled:cursor-default ${cls}`}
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
                {attempt && isRight && <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />}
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
          className={`rounded-xl border p-4 space-y-1.5 ${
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
                Incorrect · Answer: {currentQ.attempt.correctChoice}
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
          <span>
            {questionIndex < questions.length - 1 ? 'Next Question' : 'View Results'}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
