import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QuestionDiagram } from '../components/QuestionDiagram.tsx';
import { SprAnswerInput } from '../components/SprAnswerInput.tsx';
import { isSprQuestionType, validateSprResponse } from '../lib/studentProducedResponse.ts';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Clock,
  FileCheck2,
  Flag,
  Lock,
  Pencil,
  TimerOff,
  XCircle,
} from 'lucide-react';
import { isUpgradeRequiredError, useAuth } from '../context/AuthContext.tsx';
import { MathText } from '../components/MathText.tsx';
import { StepByStepExplanation } from '../components/StepByStepExplanation.tsx';
import { DesmosCalculatorPanel } from '../components/DesmosCalculatorPanel.tsx';
import { QuestionToolsBar } from '../components/QuestionToolsBar.tsx';
import { QuestionNotesPanel } from '../components/QuestionNotesPanel.tsx';
import {
  AdminQuestionEditModal,
  type EditableAdminQuestion,
} from '../components/AdminQuestionEditModal.tsx';
import {
  ExamStartWizardModal,
  type ExamStartConfig,
  type SelectableExamModule,
} from '../components/ExamStartWizardModal.tsx';
import { useQuestionAnnotations } from '../hooks/useQuestionAnnotations.ts';
import type { HighlightColor } from '../types/annotations.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';

interface ExamSummary {
  id: number;
  slug: string;
  title: string;
  description: string;
  estimatedDifficulty: string;
  totalQuestions: number;
  totalDurationMinutes: number;
  isPremium: boolean;
  locked: boolean;
  activeAttemptId: number | null;
  selectableModules?: SelectableExamModule[];
  completedAttempts: Array<{
    id: number;
    timerMode?: string;
    selectedModuleCount?: number;
    totalEstimatedScore: number | null;
    rwEstimatedScore: number | null;
    mathEstimatedScore: number | null;
    completedAt: string;
    totalQuestions?: number;
    correctCount?: number;
    incorrectCount?: number;
    omittedCount?: number;
    outcomes?: Array<'correct' | 'incorrect' | 'omitted'>;
  }>;
}

interface ExamQuestionItem {
  id: number;
  code: string;
  order: number;
  subjectName: string;
  domainName: string;
  topicName: string;
  difficulty: string;
  passageText: string | null;
  promptText: string;
  diagramUrl: string | null;
  questionType?: string;
  selectedChoice: 'A' | 'B' | 'C' | 'D' | null;
  isMarkedForReview: boolean;
  choices: Array<{ label: 'A' | 'B' | 'C' | 'D'; choiceText: string }>;
}

interface ActiveModuleState {
  exam: ExamSummary;
  attempt: {
    id: number;
    timerMode?: 'timed' | 'untimed';
    currentSection: string;
    currentModuleNumber: number;
    rwModule2Variant: string | null;
    mathModule2Variant: string | null;
  };
  module: {
    id: number;
    section: string;
    moduleNumber: number;
    variant: string;
    title: string;
    durationMinutes: number;
    questionCount: number;
  };
  remainingSec: number | null;
  elapsedSec?: number;
  modulePosition?: number;
  totalModulesInRun?: number;
  questions: ExamQuestionItem[];
}

interface ExamResultsPayload {
  exam: { id: number; title: string };
  attempt: {
    id: number;
    timerMode?: string;
    totalEstimatedScore: number | null;
    rwEstimatedScore: number | null;
    mathEstimatedScore: number | null;
    rwModule2Variant: string | null;
    mathModule2Variant: string | null;
  };
  scoreDisclaimer: string;
  summary: {
    totalQuestions: number;
    totalCorrect: number;
    totalIncorrect: number;
    totalUnanswered: number;
    timeUsedSec: number;
    markedForReviewCount: number;
  };
  sections: {
    readingWriting: {
      estimatedScore: number | null;
      module2Route: string | null;
      total: number;
      correct: number;
      accuracyPct: number;
      domains: Array<{ domainName: string; total: number; correct: number; accuracyPct: number }>;
    };
    math: {
      estimatedScore: number | null;
      module2Route: string | null;
      total: number;
      correct: number;
      accuracyPct: number;
      domains: Array<{ domainName: string; total: number; correct: number; accuracyPct: number }>;
    };
  };
  difficultyBreakdown: Array<{ difficulty: string; total: number; correct: number; accuracyPct: number }>;
  weakestTopics: Array<{ topicName: string; total: number; correct: number; accuracyPct: number }>;
  strongestTopics: Array<{ topicName: string; total: number; correct: number; accuracyPct: number }>;
  items: Array<{
    moduleTitle: string;
    section: string;
    moduleNumber: number;
    questionOrder: number;
    questionId: number;
    code: string;
    subjectName: string;
    domainName: string;
    topicName: string;
    difficulty: string;
    passageText: string | null;
    promptText: string;
    correctChoice: string;
    explanation: string;
    explanationSteps?: string[];
    totalExplanationSteps?: number;
    explanationStepsLocked?: boolean;
    selectedChoice: string | null;
    isCorrect: boolean;
    isMarkedForReview: boolean;
    timeSpentMs: number;
    choices: Array<{ label: string; choiceText: string; wrongExplanation?: string | null }>;
  }>;
}

export function FullLengthTestsPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const { apiFetch, profile, signInWithGoogle } = useAuth();
  const [examsList, setExamsList] = useState<ExamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [view, setView] = useState<'library' | 'testing' | 'results'>('library');
  const [wizardExam, setWizardExam] = useState<ExamSummary | null>(null);
  const [startingExam, setStartingExam] = useState(false);
  const [activeTest, setActiveTest] = useState<ActiveModuleState | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(0);
  const [untimedElapsedSec, setUntimedElapsedSec] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [transitionBanner, setTransitionBanner] = useState<string | null>(null);
  const [submittingModule, setSubmittingModule] = useState(false);
  const [desmosOpen, setDesmosOpen] = useState(false);
  const [highlightMode, setHighlightMode] = useState(false);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor>('yellow');
  const [notesOpen, setNotesOpen] = useState(false);

  const {
    annotationsByQ,
    saveStateByQ,
    addHighlight,
    recolorHighlight,
    removeHighlight,
    clearHighlights,
    updateNoteText,
    flushSave,
  } = useQuestionAnnotations(activeTest?.questions.map((item) => item.id) ?? []);

  const [results, setResults] = useState<ExamResultsPayload | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'incorrect' | 'flagged'>('all');
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);

  const handleAdminQuestionSaved = useCallback((updated: EditableAdminQuestion) => {
    setActiveTest((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((item) =>
              item.id === updated.id
                ? {
                    ...item,
                    code: updated.code,
                    subjectName: updated.subjectName,
                    domainName: updated.domainName,
                    topicName: updated.topicName,
                    difficulty: updated.difficulty,
                    passageText: updated.passageText,
                    promptText: updated.promptText,
                    diagramUrl: updated.diagramUrl,
                    choices: updated.choices.map((c) => ({
                      label: c.label,
                      choiceText: c.choiceText,
                    })),
                  }
                : item
            ),
          }
        : null
    );
    setResults((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((item) =>
              item.questionId === updated.id
                ? {
                    ...item,
                    code: updated.code,
                    subjectName: updated.subjectName,
                    domainName: updated.domainName,
                    topicName: updated.topicName,
                    difficulty: updated.difficulty,
                    passageText: updated.passageText,
                    promptText: updated.promptText,
                    correctChoice: updated.correctChoice,
                    explanation: updated.explanation,
                    explanationSteps: undefined,
                    totalExplanationSteps: undefined,
                    explanationStepsLocked: false,
                    isCorrect: item.selectedChoice
                      ? item.selectedChoice === updated.correctChoice
                      : false,
                    choices: updated.choices.map((c) => ({
                      label: c.label,
                      choiceText: c.choiceText,
                      wrongExplanation: c.wrongExplanation,
                    })),
                  }
                : item
            ),
          }
        : null
    );
    setEditingQuestionId(null);
  }, []);

  const editModalNode =
    profile?.role === 'admin' && editingQuestionId !== null ? (
      <AdminQuestionEditModal
        questionId={editingQuestionId}
        onClose={() => setEditingQuestionId(null)}
        onSaved={handleAdminQuestionSaved}
      />
    ) : null;

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ exams: ExamSummary[] }>('/api/exams');
      setExamsList(res.exams);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load practice tests');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadExams();
  }, [loadExams, profile?.id]);

  const submitCurrentModule = useCallback(async () => {
    if (!activeTest || submittingModule) return;
    setSubmittingModule(true);
    setConfirmOpen(false);
    try {
      const res = await apiFetch<
        | { completed: true; attempt: { id: number } }
        | {
            completed: false;
            routingNotice: string;
            attempt: ActiveModuleState['attempt'];
            module: ActiveModuleState['module'];
            remainingSec: number | null;
            elapsedSec?: number;
            modulePosition?: number;
            totalModulesInRun?: number;
            questions: ExamQuestionItem[];
          }
      >(`/api/exams/attempts/${activeTest.attempt.id}/submit-module`, {
        method: 'POST',
      });

      if (res.completed) {
        const report = await apiFetch<ExamResultsPayload>(
          `/api/exams/attempts/${res.attempt.id}/results`
        );
        setResults(report);
        setActiveTest(null);
        setView('results');
        loadExams();
      } else {
        setTransitionBanner(res.routingNotice);
        setActiveTest({
          exam: activeTest.exam,
          attempt: res.attempt,
          module: res.module,
          remainingSec: res.remainingSec,
          elapsedSec: res.elapsedSec ?? 0,
          modulePosition: res.modulePosition,
          totalModulesInRun: res.totalModulesInRun,
          questions: res.questions,
        });
        setCurrentIdx(0);
        setSecondsLeft(res.remainingSec);
        setUntimedElapsedSec(res.elapsedSec ?? 0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit module');
    } finally {
      setSubmittingModule(false);
    }
  }, [activeTest, apiFetch, loadExams, submittingModule]);

  // Timer tick: counts down in timed mode (auto-submits at 0), counts up in untimed mode (pauses while admin edits)
  useEffect(() => {
    if (view !== 'testing' || !activeTest || editingQuestionId !== null) return;
    const isUntimed = activeTest.attempt.timerMode === 'untimed' || secondsLeft === null;
    const interval = setInterval(() => {
      if (isUntimed) {
        setUntimedElapsedSec((prev) => prev + 1);
      } else {
        setSecondsLeft((prev) => {
          if (prev === null) return null;
          if (prev <= 1) {
            submitCurrentModule();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTest, editingQuestionId, secondsLeft, submitCurrentModule, view]);

  const startOrResumeExam = async (
    exam: ExamSummary,
    forceNew = false,
    wizardConfig?: ExamStartConfig
  ) => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    setStartingExam(true);
    setError(null);
    try {
      const res = await apiFetch<ActiveModuleState>(`/api/exams/${exam.id}/start`, {
        method: 'POST',
        body: JSON.stringify({
          forceNew,
          ...(wizardConfig
            ? {
                practiceMode: wizardConfig.practiceMode,
                selectedModuleIds: wizardConfig.selectedModuleIds,
                timerMode: wizardConfig.timerMode,
              }
            : {}),
        }),
      });
      setWizardExam(null);
      setActiveTest(res);
      setCurrentIdx(0);
      setSecondsLeft(res.remainingSec);
      setUntimedElapsedSec(res.elapsedSec ?? 0);
      setTransitionBanner(null);
      setView('testing');
    } catch (err) {
      setWizardExam(null);
      if (!isUpgradeRequiredError(err)) {
        setError(err instanceof Error ? err.message : 'Unable to start practice test');
      }
    } finally {
      setStartingExam(false);
    }
  };

  // Time on the current question since it was shown (or since its last save). The server caps
  // this against its own clock, so it only needs to be a best-effort measurement.
  const questionShownAtRef = useRef(Date.now());
  useEffect(() => {
    questionShownAtRef.current = Date.now();
  }, [currentIdx, activeTest?.module.id]);
  const takeElapsedMs = () => {
    const now = Date.now();
    const elapsed = Math.max(0, now - questionShownAtRef.current);
    questionShownAtRef.current = now;
    return elapsed;
  };

  const sprSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSprInput = (raw: string) => {
    if (!activeTest) return;
    const q = activeTest.questions[currentIdx];
    if (!q) return;
    const value = raw.trim();
    setActiveTest((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((item) =>
              item.id === q.id
                ? { ...item, selectedChoice: (value || null) as unknown as 'A' | null }
                : item
            ),
          }
        : null
    );
    if (sprSaveTimerRef.current) clearTimeout(sprSaveTimerRef.current);
    if (!value || validateSprResponse(value).ok) {
      const attemptId = activeTest.attempt.id;
      const moduleId = activeTest.module.id;
      sprSaveTimerRef.current = setTimeout(() => {
        void apiFetch(`/api/exams/attempts/${attemptId}/answer`, {
          method: 'POST',
          body: JSON.stringify({
            moduleId,
            questionId: q.id,
            selectedChoice: value || null,
            timeSpentMs: takeElapsedMs(),
          }),
        }).catch(() => {});
      }, 600);
    }
  };

  const handleSelectAnswer = async (choice: 'A' | 'B' | 'C' | 'D') => {
    if (!activeTest) return;
    const q = activeTest.questions[currentIdx];
    if (!q) return;

    setActiveTest((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((item) =>
              item.id === q.id ? { ...item, selectedChoice: choice } : item
            ),
          }
        : null
    );

    try {
      await apiFetch(`/api/exams/attempts/${activeTest.attempt.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          moduleId: activeTest.module.id,
          questionId: q.id,
          selectedChoice: choice,
          timeSpentMs: takeElapsedMs(),
        }),
      });
    } catch {
      // handled silently to avoid blocking student testing
    }
  };

  const toggleReviewFlag = async () => {
    if (!activeTest) return;
    const q = activeTest.questions[currentIdx];
    if (!q) return;
    const nextVal = !q.isMarkedForReview;

    setActiveTest((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((item) =>
              item.id === q.id ? { ...item, isMarkedForReview: nextVal } : item
            ),
          }
        : null
    );

    try {
      await apiFetch(`/api/exams/attempts/${activeTest.attempt.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          moduleId: activeTest.module.id,
          questionId: q.id,
          isMarkedForReview: nextVal,
        }),
      });
    } catch {
      // ignore
    }
  };

  const viewAttemptResults = async (attemptId: number) => {
    try {
      const report = await apiFetch<ExamResultsPayload>(`/api/exams/attempts/${attemptId}/results`);
      setResults(report);
      setView('results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load exam report');
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (view === 'testing' && activeTest) {
    const q = activeTest.questions[currentIdx];
    const answeredCount = activeTest.questions.filter((item) => item.selectedChoice !== null).length;
    const currentAnnotation = q
      ? annotationsByQ[q.id] || { highlights: [], noteText: '' }
      : { highlights: [], noteText: '' };
    const isUntimed = activeTest.attempt.timerMode === 'untimed' || secondsLeft === null;

    return (
      <div className="space-y-4">
        {/* Top Simulator Bar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {activeTest.exam.title}
              {activeTest.modulePosition && activeTest.totalModulesInRun
                ? ` · Module ${activeTest.modulePosition} of ${activeTest.totalModulesInRun}`
                : ''}
            </div>
            <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
              {activeTest.module.title}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums hidden sm:block">
              {answeredCount}/{activeTest.questions.length} answered
            </div>
            {activeTest.module.section === 'math' && (
              <button
                onClick={() => setDesmosOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  desmosOpen
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Calculator className="h-3.5 w-3.5" />
                <span>Desmos</span>
              </button>
            )}
            {isUntimed ? (
              <div className="flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <TimerOff className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span>Untimed · {formatTimer(untimedElapsedSec)}</span>
              </div>
            ) : (
              <div
                className={`flex items-center gap-1.5 font-mono text-base font-bold tabular-nums px-3 py-1.5 rounded-lg ${
                  (secondsLeft ?? 0) <= 120
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                    : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                }`}
              >
                <Clock className="h-4 w-4" />
                <span>{formatTimer(secondsLeft ?? 0)}</span>
              </div>
            )}
            <button
              onClick={() => setConfirmOpen(true)}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              Submit Module
            </button>
          </div>
        </div>

        {transitionBanner && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40 px-4 py-2.5 text-xs font-medium text-blue-800 dark:text-blue-200">
            {transitionBanner}
          </div>
        )}

        {/* Split Testing Area: Docked Left Desmos + Right Question Workspace & Navigator */}
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {activeTest.module.section === 'math' && (
            <DesmosCalculatorPanel
              isOpen={desmosOpen}
              onClose={() => setDesmosOpen(false)}
              className="w-full lg:w-[440px] xl:w-[490px] h-[440px] lg:h-[calc(100vh-11rem)] shrink-0 lg:sticky lg:top-4 rounded-2xl border border-slate-200 dark:border-slate-800"
            />
          )}

          <div
            className={`flex-1 min-w-0 w-full grid grid-cols-1 ${
              desmosOpen && activeTest.module.section === 'math'
                ? 'xl:grid-cols-12'
                : 'lg:grid-cols-12'
            } gap-5 items-start`}
          >
            <div
              className={`${
                desmosOpen && activeTest.module.section === 'math'
                  ? 'xl:col-span-9'
                  : 'lg:col-span-9'
              } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5`}
            >
            {q && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 tabular-nums">
                      Question {q.order} of {activeTest.questions.length}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {q.domainName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <QuestionToolsBar
                      highlightMode={highlightMode}
                      onToggleHighlightMode={() => setHighlightMode((h) => !h)}
                      activeColor={activeHighlightColor}
                      onSelectColor={setActiveHighlightColor}
                      highlightCount={currentAnnotation.highlights.length}
                      onClearHighlights={() => clearHighlights(q.id)}
                      notesOpen={notesOpen}
                      onToggleNotes={() => setNotesOpen((n) => !n)}
                      hasNote={currentAnnotation.noteText.trim().length > 0}
                      compact
                    />
                    <button
                      onClick={toggleReviewFlag}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        q.isMarkedForReview
                          ? 'border-amber-400 bg-amber-50 text-amber-700 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Flag className={`h-3.5 w-3.5 ${q.isMarkedForReview ? 'fill-current' : ''}`} />
                      <span>{q.isMarkedForReview ? 'Marked for Review' : 'Mark for Review'}</span>
                    </button>
                    {profile?.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => setEditingQuestionId(q.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>

                {notesOpen && (
                  <QuestionNotesPanel
                    noteText={currentAnnotation.noteText}
                    onChangeNote={(val) => updateNoteText(q.id, val)}
                    onBlurNote={() => flushSave(q.id)}
                    onClose={() => setNotesOpen(false)}
                    saveState={saveStateByQ[q.id] || 'idle'}
                    signedIn={Boolean(profile)}
                    questionCode={q.code}
                  />
                )}

                <div className={`grid gap-6 ${q.passageText ? 'md:grid-cols-2' : ''}`}>
                  {q.passageText && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 text-[15px] leading-relaxed">
                      <MathText
                        text={q.passageText}
                        highlights={currentAnnotation.highlights.filter((h) => h.target === 'passage')}
                        highlightMode={highlightMode}
                        activeColor={activeHighlightColor}
                        onAddHighlight={(start, end, color, txt) =>
                          addHighlight(q.id, 'passage', start, end, color, txt)
                        }
                        onRecolorHighlight={(hId, color) => recolorHighlight(q.id, hId, color)}
                        onRemoveHighlight={(hId) => removeHighlight(q.id, hId)}
                      />
                    </div>
                  )}

                  <div className="space-y-4">
                    {q.diagramUrl && <QuestionDiagram url={q.diagramUrl} />}
                    <div className="text-base font-medium leading-relaxed">
                      <MathText
                        text={q.promptText}
                        highlights={currentAnnotation.highlights.filter((h) => h.target === 'prompt')}
                        highlightMode={highlightMode}
                        activeColor={activeHighlightColor}
                        onAddHighlight={(start, end, color, txt) =>
                          addHighlight(q.id, 'prompt', start, end, color, txt)
                        }
                        onRecolorHighlight={(hId, color) => recolorHighlight(q.id, hId, color)}
                        onRemoveHighlight={(hId) => removeHighlight(q.id, hId)}
                      />
                    </div>

                    {isSprQuestionType(q.questionType) && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                        <SprAnswerInput
                          key={q.id}
                          value={q.selectedChoice ?? ''}
                          showSubmit={false}
                          onChange={handleSprInput}
                        />
                      </div>
                    )}

                    <div className="space-y-2.5">
                      {(isSprQuestionType(q.questionType) ? [] : q.choices).map((c) => {
                        const selected = q.selectedChoice === c.label;
                        return (
                          <button
                            key={c.label}
                            onClick={() => handleSelectAnswer(c.label)}
                            className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
                              selected
                                ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                                : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <span
                                className={`h-6 w-6 rounded-md font-mono text-xs font-bold flex items-center justify-center shrink-0 border ${
                                  selected
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {c.label}
                              </span>
                              <div className="text-sm pt-0.5">
                                <MathText text={c.choiceText} />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Previous
                  </button>
                  {currentIdx + 1 < activeTest.questions.length ? (
                    <button
                      onClick={() => setCurrentIdx((i) => i + 1)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      Next <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setConfirmOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                    >
                      Review &amp; Submit Module
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Question Palette Navigator */}
          <div
            className={`${
              desmosOpen && activeTest.module.section === 'math'
                ? 'xl:col-span-3'
                : 'lg:col-span-3'
            } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4`}
          >
            <div className="text-xs font-display font-bold text-slate-900 dark:text-white">
              Question Navigator
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-7 lg:grid-cols-5 gap-1.5">
              {activeTest.questions.map((item, idx) => {
                const isCurr = idx === currentIdx;
                const isAns = item.selectedChoice !== null;
                return (
                  <button
                    key={item.id}
                    onClick={() => setCurrentIdx(idx)}
                    className={`relative h-8 rounded-md font-mono text-xs font-semibold border transition-colors tabular-nums ${
                      isCurr
                        ? 'border-slate-900 dark:border-white ring-2 ring-blue-500/40'
                        : isAns
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.order}
                    {item.isMarkedForReview && (
                      <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>Blue = Answered · Amber dot = Marked for Review</div>
            </div>
          </div>
        </div>
        </div>

        {/* Submission Confirmation Modal */}
        {confirmOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="modal-panel w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Submit {activeTest.module.title}?
                </h3>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                You have answered {answeredCount} of {activeTest.questions.length} questions in this module. Once submitted, you cannot return to this module.
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Return to Module
                </button>
                <button
                  disabled={submittingModule}
                  onClick={submitCurrentModule}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {submittingModule ? 'Submitting...' : 'Confirm & Continue'}
                </button>
              </div>
            </div>
          </div>
        )}
        {editModalNode}
      </div>
    );
  }

  if (view === 'results' && results) {
    const filteredItems = results.items.filter((i) => {
      if (reviewFilter === 'incorrect') return !i.isCorrect;
      if (reviewFilter === 'flagged') return i.isMarkedForReview;
      return true;
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              onClick={() => setView('library')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Practice Tests
            </button>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              {results.exam.title} — Score Report
            </h1>
          </div>
        </div>

        {/* Disclaimer */}
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
          {results.scoreDisclaimer}
        </div>

        {/* Overall & Section Scores */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              SatlyPrep Practice Estimate (Total)
            </div>
            <div className="text-4xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-2">
              {results.attempt.totalEstimatedScore ?? '—'}
              <span className="text-base font-normal text-slate-400"> / 1600</span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-3 tabular-nums">
              {results.summary.totalCorrect} correct · {results.summary.totalIncorrect} incorrect ·{' '}
              {results.summary.totalUnanswered} unanswered ·{' '}
              {Math.round(results.summary.timeUsedSec / 60)} min used
              {results.attempt.timerMode === 'untimed' ? ' · Untimed' : ''}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="text-xs font-semibold text-purple-600 dark:text-purple-400">
              Reading &amp; Writing Estimate
            </div>
            <div className="text-3xl font-display font-bold tabular-nums mt-2">
              {results.sections.readingWriting.estimatedScore ?? '—'}
              <span className="text-sm font-normal text-slate-400"> / 800</span>
            </div>
            <div className="text-xs text-slate-500 mt-2 tabular-nums">
              {results.sections.readingWriting.total > 0 ? (
                <>
                  {results.sections.readingWriting.correct}/{results.sections.readingWriting.total}{' '}
                  correct ({results.sections.readingWriting.accuracyPct}%)
                  {results.sections.readingWriting.module2Route ? (
                    <>
                      {' · Module 2: '}
                      <span className="capitalize">{results.sections.readingWriting.module2Route}</span>
                    </>
                  ) : null}
                </>
              ) : (
                'Not included in this run'
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              Math Estimate
            </div>
            <div className="text-3xl font-display font-bold tabular-nums mt-2">
              {results.sections.math.estimatedScore ?? '—'}
              <span className="text-sm font-normal text-slate-400"> / 800</span>
            </div>
            <div className="text-xs text-slate-500 mt-2 tabular-nums">
              {results.sections.math.total > 0 ? (
                <>
                  {results.sections.math.correct}/{results.sections.math.total} correct (
                  {results.sections.math.accuracyPct}%)
                  {results.sections.math.module2Route ? (
                    <>
                      {' · Module 2: '}
                      <span className="capitalize">{results.sections.math.module2Route}</span>
                    </>
                  ) : null}
                </>
              ) : (
                'Not included in this run'
              )}
            </div>
          </div>
        </div>

        {/* Domain & Difficulty Analytics */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-display font-bold">Domain Performance</h2>
            <div className="space-y-3">
              {[...results.sections.readingWriting.domains, ...results.sections.math.domains].map(
                (d) => (
                  <div key={d.domainName} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{d.domainName}</span>
                      <span className="font-mono tabular-nums">
                        {d.correct}/{d.total} ({d.accuracyPct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${d.accuracyPct}%` }}
                      />
                    </div>
                  </div>
                )
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-display font-bold">Difficulty &amp; Topic Insights</h2>
            <div
              className={`grid gap-3 ${
                results.difficultyBreakdown.length >= 4
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : 'grid-cols-3'
              }`}
            >
              {results.difficultyBreakdown.map((dbItem) => (
                <div
                  key={dbItem.difficulty}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center"
                >
                  <div
                    className={`text-xs capitalize font-semibold ${
                      dbItem.difficulty === 'boss'
                        ? 'text-blue-600 dark:text-blue-400'
                        : dbItem.difficulty === 'hard'
                          ? 'text-rose-600 dark:text-rose-400'
                          : dbItem.difficulty === 'medium'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {dbItem.difficulty}
                  </div>
                  <div className="text-lg font-display font-bold tabular-nums mt-1">
                    {dbItem.accuracyPct}%
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {dbItem.correct}/{dbItem.total}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
              <div>
                <div className="font-semibold text-rose-600 dark:text-rose-400 mb-1.5">
                  Weakest Topics
                </div>
                {results.weakestTopics.map((t) => (
                  <div key={t.topicName} className="flex justify-between py-0.5 tabular-nums">
                    <span className="truncate pr-2">{t.topicName}</span>
                    <span>{t.accuracyPct}%</span>
                  </div>
                ))}
              </div>
              <div>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1.5">
                  Strongest Topics
                </div>
                {results.strongestTopics.map((t) => (
                  <div key={t.topicName} className="flex justify-between py-0.5 tabular-nums">
                    <span className="truncate pr-2">{t.topicName}</span>
                    <span>{t.accuracyPct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Question Review */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-display font-bold">Full Exam Question Review</h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
              {(
                [
                  { id: 'all', label: `All (${results.items.length})` },
                  {
                    id: 'incorrect',
                    label: `Incorrect (${results.items.filter((i) => !i.isCorrect).length})`,
                  },
                  {
                    id: 'flagged',
                    label: `Marked (${results.summary.markedForReviewCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setReviewFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                    reviewFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredItems.map((item, idx) => (
            <div
              key={`${item.moduleTitle}-${item.questionId}-${idx}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  {item.moduleTitle} · Q{item.questionOrder} · {item.topicName}
                </span>
                <div className="flex items-center gap-3">
                  {item.isMarkedForReview && (
                    <span className="text-amber-600 dark:text-amber-400 font-medium">
                      Marked for Review
                    </span>
                  )}
                  {item.isCorrect ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" /> Correct ({item.correctChoice})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                      <XCircle className="h-4 w-4" /> Chose {item.selectedChoice || 'None'} (Ans{' '}
                      {item.correctChoice})
                    </span>
                  )}
                  {profile?.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => setEditingQuestionId(item.questionId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>
              </div>
              {item.passageText && (
                <div className="text-xs bg-slate-50 dark:bg-slate-950/40 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                  <MathText text={item.passageText} />
                </div>
              )}
              <div className="text-sm font-medium">
                <MathText text={item.promptText} />
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 p-3.5">
                <StepByStepExplanation
                  questionId={item.questionId}
                  explanation={item.explanation}
                  explanationSteps={item.explanationSteps}
                  totalExplanationSteps={item.totalExplanationSteps}
                  explanationStepsLocked={item.explanationStepsLocked}
                  resetKey={`exam-${results.attempt.id}-${item.section}-${item.moduleNumber}-${item.questionId}`}
                  compact
                />
              </div>
            </div>
          ))}
        </div>
        {editModalNode}
      </div>
    );
  }

  // Library Homepage (matching reference structure + SATLY colors)
  const featuredExam = examsList[0] || null;
  const remainingExams = examsList.slice(1);
  const allCompletedAttempts = examsList
    .flatMap((exam) =>
      exam.completedAttempts.map((att) => ({
        examTitle: exam.title,
        ...att,
      }))
    )
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());

  const renderExamAction = (exam: ExamSummary) => {
    if (exam.locked) {
      return (
        <button
          onClick={() => onNavigate('subscribe')}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Unlock</span>
        </button>
      );
    }
    if (exam.activeAttemptId) {
      return (
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setWizardExam(exam)}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white px-2 py-1"
          >
            Restart
          </button>
          <button
            onClick={() => startOrResumeExam(exam, false)}
            className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            <span>Resume</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }
    return (
      <button
        onClick={() => setWizardExam(exam)}
        className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shrink-0"
      >
        <span>Start</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    );
  };

  return (
    <div className="space-y-7 max-w-5xl mx-auto">
      <div className="flex items-center gap-2.5">
        <FileCheck2 className="h-5 w-5 text-slate-500 dark:text-slate-400" />
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Full-length predicted tests
        </h1>
      </div>

      {/* Info Callout Banner */}
      <div className="rounded-2xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 px-5 py-4 flex items-start gap-3.5">
        <div className="h-8 w-8 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
          <FileCheck2 className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
            About SatlyPrep&apos;s full-length tests
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            Full 98-question, 134-minute adaptive simulations modeled on the Digital SAT format: four modules across Reading &amp; Writing and Math, with Module 2 difficulty routed by your Module 1 performance.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
          Loading practice tests...
        </div>
      ) : (
        <div className="space-y-4">
          {examsList.length === 0 && !error && (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-1">
              <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Full-length tests are coming soon
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                In the meantime, build your baseline with FLASH or the Question Bank.
              </p>
            </div>
          )}
          {featuredExam && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-display font-bold text-slate-900 dark:text-white truncate">
                  {featuredExam.title}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  <span className="text-purple-600 dark:text-purple-400 font-medium">
                    Adaptive SAT
                  </span>
                  <span>·</span>
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    {featuredExam.estimatedDifficulty}
                  </span>
                  <span>·</span>
                  <span>
                    {featuredExam.totalQuestions} Qs · {featuredExam.totalDurationMinutes} min
                  </span>
                  {featuredExam.isPremium && <span>· Premium</span>}
                </div>
              </div>
              {renderExamAction(featuredExam)}
            </div>
          )}

          {remainingExams.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {remainingExams.map((exam) => (
                <div
                  key={exam.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {exam.title}
                    </span>
                    <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                      {exam.estimatedDifficulty}
                    </span>
                    <span className="text-xs text-slate-400 tabular-nums hidden sm:inline">
                      {exam.totalQuestions} Qs · {exam.totalDurationMinutes} min
                      {exam.isPremium ? ' · Premium' : ''}
                    </span>
                  </div>
                  {renderExamAction(exam)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Test Results Section */}
      <section className="space-y-4 pt-2">
        <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
          Test results
        </h2>

        {allCompletedAttempts.length > 0 ? (
          <div className="space-y-5">
            {allCompletedAttempts.slice(0, 3).map((att) => {
              const totalQ = att.totalQuestions ?? 98;
              const correct = att.correctCount ?? 0;
              const incorrect = att.incorrectCount ?? 0;
              const omitted = att.omittedCount ?? Math.max(0, totalQ - correct - incorrect);
              const outcomes = att.outcomes || [];
              const dateLabel = new Date(att.completedAt).toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              });
              return (
                <div key={att.id} className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Card 1: Questions Correct + Grid */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-5">
                    <div>
                      <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
                        {att.examTitle}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Full Test Breakdown · {dateLabel}
                      </div>
                    </div>

                    <div className="text-center space-y-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Questions Correct
                      </div>
                      <div className="text-4xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                        {correct}/{totalQ}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-center gap-3 text-xs font-medium tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {correct} correct
                        </span>
                        <span className="text-rose-600 dark:text-rose-400">
                          {incorrect} incorrect
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {omitted} omitted
                        </span>
                      </div>

                      {outcomes.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-1">
                          {outcomes.map((status, idx) => (
                            <span
                              key={idx}
                              className={`h-4 w-4 rounded-[3px] ${
                                status === 'correct'
                                  ? 'bg-emerald-500'
                                  : status === 'incorrect'
                                  ? 'bg-rose-500'
                                  : 'border border-slate-200 dark:border-slate-700 bg-transparent'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => viewAttemptResults(att.id)}
                      className="w-full py-2.5 rounded-xl bg-sky-100/80 hover:bg-sky-200/80 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors"
                    >
                      Score Details
                    </button>
                  </div>

                  {/* Card 2: Estimated SAT Score */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-5">
                    <div>
                      <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
                        {att.examTitle}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Estimated Score · {dateLabel}
                      </div>
                    </div>

                    <div className="text-center py-6 space-y-2">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Total Score
                      </div>
                      <div className="text-4xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                        {att.totalEstimatedScore ?? '—'}
                        <span className="text-lg font-normal text-slate-400">/1600</span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-1">
                        R&amp;W {att.rwEstimatedScore ?? '—'}/800 · Math{' '}
                        {att.mathEstimatedScore ?? '—'}/800
                      </div>
                    </div>

                    <button
                      onClick={() => viewAttemptResults(att.id)}
                      className="w-full py-2.5 rounded-xl bg-sky-100/80 hover:bg-sky-200/80 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors"
                    >
                      Score Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {examsList.length === 0
              ? 'Your full-length test score reports will appear here once tests are available.'
              : 'Complete a full-length test above to view your question breakdown and estimated score report here.'}
          </div>
        )}
      </section>

      {wizardExam && (
        <ExamStartWizardModal
          examTitle={wizardExam.title}
          selectableModules={wizardExam.selectableModules || []}
          starting={startingExam}
          onClose={() => setWizardExam(null)}
          onStart={(config) => startOrResumeExam(wizardExam, true, config)}
        />
      )}
    </div>
  );
}
