import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QuestionDiagram } from '../components/QuestionDiagram.tsx';
import { ExamScoreReport, type ExamResultsPayload } from '../components/ExamScoreReport.tsx';
import { ExamBreakScreen } from '../components/ExamBreakScreen.tsx';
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
  Pause,
  Maximize,
  ChevronDown,
  ChevronUp,
  XCircle,
} from 'lucide-react';
import { isUpgradeRequiredError, peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import { MathText } from '../components/MathText.tsx';
import { StepByStepExplanation } from '../components/StepByStepExplanation.tsx';
import { GraphingCalculatorPanel } from '../components/GraphingCalculatorPanel.tsx';
import { MathReferenceSheet, ReferenceSheetButton } from '../components/MathReferenceSheet.tsx';
import { QuestionToolsBar } from '../components/QuestionToolsBar.tsx';
import { QuestionNotesPanel } from '../components/QuestionNotesPanel.tsx';
import {
  AdminQuestionEditModal,
  type EditableAdminQuestion,
} from '../components/AdminQuestionEditModal.tsx';
import {
  invalidateDesmosGuideCache,
  primeDesmosGuideCache,
} from '../components/DesmosGuideModal.tsx';
import { hasDesmosGuide } from '../lib/desmosGuide.ts';
import {
  ExamStartWizardModal,
  type ExamStartConfig,
  type SelectableExamModule,
} from '../components/ExamStartWizardModal.tsx';
import { useQuestionAnnotations } from '../hooks/useQuestionAnnotations.ts';
import {
  exitExamFullscreen,
  fullscreenSupported,
  requestExamFullscreen,
  useExamFullscreenPause,
} from '../hooks/useExamFullscreen.ts';
import type { HighlightColor } from '../types/annotations.ts';
import { passageLayout } from '../lib/questionLayout.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';

import {
  DEFAULT_EXAM_CATEGORIES,
  DEFAULT_EXAM_CATEGORY,
  resolveExamCategory,
  sanitizeExamTags,
} from '../lib/examCategories.ts';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';

interface ExamSummary {
  id: number;
  slug: string;
  title: string;
  description: string;
  category?: string;
  tags?: string[];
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
  hasDesmosGuide?: boolean;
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


export function FullLengthTestsPage({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  const { apiFetch, profile, signInWithGoogle } = useAuth();
  const [examsList, setExamsList] = useState<ExamSummary[]>([]);
  const [examCategories, setExamCategories] = useState<string[]>([...DEFAULT_EXAM_CATEGORIES]);
  const [examTags, setExamTags] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'not_attempted' | 'in_progress' | 'completed'
  >('all');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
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
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [highlightMode, setHighlightMode] = useState(false);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor>('yellow');
  const [notesOpen, setNotesOpen] = useState(false);
  // Bluebook-style exam chrome
  const [timerHidden, setTimerHidden] = useState(false);
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [reviewPageOpen, setReviewPageOpen] = useState(false);
  const [eliminatorOn, setEliminatorOn] = useState(false);
  const [eliminatedByQ, setEliminatedByQ] = useState<Record<number, string[]>>({});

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
  // Section break between Reading & Writing and Math. Remembered in the browser so a reload
  // during the break brings the break screen back.
  const [examBreak, setExamBreak] = useState<{
    attemptId: number;
    endsAt: number;
    nextModuleTitle?: string;
  } | null>(null);
  const [resumingFromBreak, setResumingFromBreak] = useState(false);
  const [breakError, setBreakError] = useState<string | null>(null);
  const breakStorageKey = (attemptId: number) => `satly-exam-break-${attemptId}`;
  const startBreak = (attemptId: number, seconds: number, nextModuleTitle?: string) => {
    const endsAt = Date.now() + seconds * 1000;
    try {
      window.localStorage.setItem(breakStorageKey(attemptId), JSON.stringify({ endsAt, nextModuleTitle }));
    } catch {
      // storage unavailable; break still works for this page view
    }
    setBreakError(null);
    setExamBreak({ attemptId, endsAt, nextModuleTitle });
  };
  const readStoredBreak = (attemptId: number) => {
    try {
      const raw = window.localStorage.getItem(breakStorageKey(attemptId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { endsAt: number; nextModuleTitle?: string };
      return parsed.endsAt > Date.now() ? parsed : null;
    } catch {
      return null;
    }
  };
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
                    hasDesmosGuide: hasDesmosGuide(updated),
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
    invalidateDesmosGuideCache(updated.id);
    if (hasDesmosGuide(updated)) {
      const resolvedUrl = updated.desmosImageUrl ?? updated.desmosGuideMediaUrl ?? null;
      primeDesmosGuideCache(updated.id, {
        questionId: updated.id,
        code: updated.code,
        desmosImageUrl: resolvedUrl,
        desmosGuideMediaUrl: resolvedUrl,
        desmosGuideMediaType: updated.desmosGuideMediaType ?? null,
        desmosGuideText: updated.desmosGuideText ?? null,
      });
    }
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
                    hasDesmosGuide: hasDesmosGuide(updated),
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
    const cached = peekStaleGet<{
      exams: ExamSummary[];
      categories?: string[];
      tags?: string[];
    }>('/api/exams');
    if (cached && Array.isArray(cached.exams)) {
      setExamsList(cached.exams);
      if (Array.isArray(cached.categories)) {
        setExamCategories(cached.categories);
      }
      if (Array.isArray(cached.tags)) {
        setExamTags(cached.tags);
      }
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const res = await apiFetch<{
        exams: ExamSummary[];
        categories?: string[];
        tags?: string[];
      }>('/api/exams');
      setExamsList(Array.isArray(res?.exams) ? res.exams : []);
      if (Array.isArray(res?.categories)) {
        setExamCategories(res.categories);
      }
      if (Array.isArray(res?.tags)) {
        setExamTags(res.tags);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load the tests. Please try again.');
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
            onBreak: true;
            breakSeconds: number;
            nextModuleTitle?: string;
            attempt: ActiveModuleState['attempt'];
          }
        | {
            completed: false;
            onBreak?: undefined;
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
      } else if (res.onBreak) {
        startBreak(res.attempt.id, res.breakSeconds, res.nextModuleTitle);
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
      setError(err instanceof Error ? err.message : 'Couldn’t send this part. Check your internet and try again.');
    } finally {
      setSubmittingModule(false);
    }
  }, [activeTest, apiFetch, loadExams, submittingModule]);

  // Bluebook-style full screen: leaving it, switching tabs or minimizing pauses the module clock
  // (on the server too) and hides the questions until the student returns.
  const examLive = view === 'testing' && Boolean(activeTest) && !examBreak;
  const { paused: examPaused } = useExamFullscreenPause({
    active: examLive,
    onPause: () => {
      if (!activeTest) return;
      void apiFetch(`/api/exams/attempts/${activeTest.attempt.id}/pause`, { method: 'POST' }).catch(
        () => {}
      );
    },
    onResume: () => {
      if (!activeTest) return;
      questionShownAtRef.current = Date.now();
      apiFetch<{ remainingSec: number | null; elapsedSec: number }>(
        `/api/exams/attempts/${activeTest.attempt.id}/resume`,
        { method: 'POST' }
      )
        .then((res) => {
          if (!examLiveRef.current) return;
          if (activeTest.attempt.timerMode === 'untimed' || res.remainingSec === null) {
            setUntimedElapsedSec(res.elapsedSec);
          } else {
            setSecondsLeft(res.remainingSec);
          }
        })
        .catch(() => {});
    },
  });
  const examLiveRef = useRef(examLive);
  examLiveRef.current = examLive;

  useEffect(() => {
    if (view !== 'testing') exitExamFullscreen();
  }, [view]);

  // A new module starts on its first question, not on the review page.
  useEffect(() => {
    setReviewPageOpen(false);
    setNavigatorOpen(false);
    setDirectionsOpen(false);
  }, [activeTest?.module.id]);

  // Timer tick: counts down in timed mode (auto-submits at 0), counts up in untimed mode (pauses while admin edits or the exam is paused)
  useEffect(() => {
    if (view !== 'testing' || !activeTest || editingQuestionId !== null || examBreak || examPaused) return;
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
  }, [activeTest, editingQuestionId, examBreak, examPaused, secondsLeft, submitCurrentModule, view]);

  const startOrResumeExam = async (
    exam: ExamSummary,
    forceNew = false,
    wizardConfig?: ExamStartConfig
  ) => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    // Enter full screen now, while the click still counts as a user gesture.
    void requestExamFullscreen();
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
      // Came back (e.g. after a reload) during the section break: show the break again.
      const storedBreak =
        res.module?.section === 'math' && res.questions.every((q) => q.selectedChoice === null)
          ? readStoredBreak(res.attempt.id)
          : null;
      setExamBreak(
        storedBreak
          ? { attemptId: res.attempt.id, endsAt: storedBreak.endsAt, nextModuleTitle: storedBreak.nextModuleTitle }
          : null
      );
      setCurrentIdx(0);
      setSecondsLeft(res.remainingSec);
      setUntimedElapsedSec(res.elapsedSec ?? 0);
      setTransitionBanner(null);
      setView('testing');
    } catch (err) {
      setWizardExam(null);
      exitExamFullscreen();
      if (!isUpgradeRequiredError(err)) {
        setError(err instanceof Error ? err.message : 'Couldn’t start the test. Please try again.');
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

  // The server enforces each timed module's deadline. If it reports time is up (e.g. this tab was
  // in the background and its countdown fell behind), submit the module like the timer would at 0.
  const handleAnswerSaveError = (err: unknown) => {
    if ((err as { code?: string } | null)?.code === 'MODULE_TIME_EXPIRED') {
      setSecondsLeft(0);
      void submitCurrentModule();
    }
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
        }).catch(handleAnswerSaveError);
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
    } catch (err) {
      // Other errors are handled silently to avoid blocking student testing.
      handleAnswerSaveError(err);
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
    } catch (err) {
      handleAnswerSaveError(err);
    }
  };

  const viewAttemptResults = async (attemptId: number) => {
    try {
      const report = await apiFetch<ExamResultsPayload>(`/api/exams/attempts/${attemptId}/results`);
      setResults(report);
      setView('results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load your results. Please try again.');
    }
  };

  const endBreak = useCallback(async () => {
    if (!examBreak || resumingFromBreak || !activeTest) return;
    void requestExamFullscreen();
    setResumingFromBreak(true);
    setBreakError(null);
    try {
      const res = await apiFetch<{
        attempt: ActiveModuleState['attempt'];
        module: ActiveModuleState['module'];
        remainingSec: number | null;
        elapsedSec?: number;
        modulePosition?: number;
        totalModulesInRun?: number;
        questions: ExamQuestionItem[];
      }>(`/api/exams/attempts/${examBreak.attemptId}/end-break`, { method: 'POST' });
      try {
        window.localStorage.removeItem(breakStorageKey(examBreak.attemptId));
      } catch {
        // ignore
      }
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
      setTransitionBanner(`Starting ${res.module.title}.`);
      setExamBreak(null);
    } catch (err) {
      setBreakError(err instanceof Error ? err.message : 'Could not resume the test. Try again.');
    } finally {
      setResumingFromBreak(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTest, apiFetch, examBreak, resumingFromBreak]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (view === 'testing' && activeTest && examBreak) {
    return (
      <ExamBreakScreen
        endsAt={examBreak.endsAt}
        nextModuleTitle={examBreak.nextModuleTitle}
        resuming={resumingFromBreak}
        error={breakError}
        onResume={endBreak}
      />
    );
  }

  if (view === 'testing' && activeTest) {
    const q = activeTest.questions[currentIdx];
    const isMath = activeTest.module.section === 'math';
    const layout = passageLayout({ isMath, passageText: q?.passageText });
    const answeredCount = activeTest.questions.filter((item) => item.selectedChoice !== null).length;
    const currentAnnotation = q
      ? annotationsByQ[q.id] || { highlights: [], noteText: '' }
      : { highlights: [], noteText: '' };
    const isUntimed = activeTest.attempt.timerMode === 'untimed' || secondsLeft === null;
    // Like Bluebook: the timer can be hidden, but it comes back for the last 5 minutes.
    const finalMinutes = !isUntimed && (secondsLeft ?? 0) <= 300;
    const showTimer = !timerHidden || finalMinutes;
    const isLastQuestion = currentIdx + 1 >= activeTest.questions.length;
    const eliminated = q ? eliminatedByQ[q.id] ?? [] : [];
    const calcDocked = isMath && desmosOpen;
    const studentName = profile?.displayName?.trim() || 'Student';
    // SatlyPrep exam chrome: brand blue, squared-off buttons and a solid accent line,
    // so the exam works like the real test without copying its look.
    const navButton =
      'inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-brand-blue hover:bg-blue-700 text-white text-sm font-semibold shadow-sm';
    const accentRule = 'shrink-0 h-[3px] bg-gradient-to-r from-brand-blue via-brand-sky to-brand-violet';

    const toggleEliminated = (questionId: number, label: string) =>
      setEliminatedByQ((prev) => {
        const cur = prev[questionId] ?? [];
        return {
          ...prev,
          [questionId]: cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label],
        };
      });

    const goToQuestion = (idx: number) => {
      setCurrentIdx(idx);
      setReviewPageOpen(false);
      setNavigatorOpen(false);
    };

    const questionGrid = (
      <div className="flex flex-wrap gap-x-3 gap-y-5 pt-2">
        {activeTest.questions.map((item, idx) => {
          const isCurr = idx === currentIdx && !reviewPageOpen;
          const isAns = item.selectedChoice !== null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => goToQuestion(idx)}
              aria-label={`Question ${item.order}${isAns ? ', answered' : ', unanswered'}${
                item.isMarkedForReview ? ', marked for review' : ''
              }${isCurr ? ', current' : ''}`}
              className={`relative h-9 w-9 rounded-md flex items-center justify-center text-sm font-bold tabular-nums transition-colors ${
                isAns
                  ? 'bg-brand-blue text-white border border-brand-blue'
                  : 'border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-brand-blue'
              } ${isCurr ? 'ring-2 ring-offset-2 ring-brand-violet dark:ring-offset-slate-900' : ''}`}
            >
              {item.order}
              {item.isMarkedForReview && (
                <Flag className="absolute -top-1.5 -right-1.5 h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              )}
            </button>
          );
        })}
      </div>
    );

    const gridLegend = (
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-sm ring-2 ring-brand-violet" /> Current
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-sm bg-brand-blue" /> Answered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-sm border border-slate-300 dark:border-slate-600" /> Unanswered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Flag className="h-3.5 w-3.5 fill-amber-500 text-amber-500" /> Flagged
        </span>
      </div>
    );

    const notesPanel =
      notesOpen && !isMath && q ? (
        <QuestionNotesPanel
          noteText={currentAnnotation.noteText}
          onChangeNote={(val) => updateNoteText(q.id, val)}
          onBlurNote={() => flushSave(q.id)}
          onClose={() => setNotesOpen(false)}
          saveState={saveStateByQ[q.id] || 'idle'}
          signedIn={Boolean(profile)}
          questionCode={q.code}
        />
      ) : null;

    const questionPane = q && (
      <div className="space-y-5">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <span className="h-8 px-2.5 shrink-0 rounded-lg flex items-center justify-center bg-brand-mist text-brand-blue dark:bg-slate-800 dark:text-blue-300 text-sm font-bold tabular-nums">
            Q{q.order}
          </span>
          <button
            type="button"
            onClick={toggleReviewFlag}
            aria-pressed={q.isMarkedForReview}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-medium transition-colors ${
              q.isMarkedForReview
                ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Flag
              className={`h-4 w-4 ${q.isMarkedForReview ? 'fill-amber-500 text-amber-500' : 'text-slate-500 dark:text-slate-400'}`}
            />
            {q.isMarkedForReview ? 'Flagged' : 'Flag for review'}
          </button>
          <div className="ml-auto flex items-center gap-2">
            {profile?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setEditingQuestionId(q.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            )}
            {!isSprQuestionType(q.questionType) && (
              <button
                type="button"
                onClick={() => setEliminatorOn((v) => !v)}
                aria-pressed={eliminatorOn}
                title="Cross out answer choices"
                className={`px-1.5 py-0.5 rounded border text-[11px] font-bold line-through decoration-2 ${
                  eliminatorOn
                    ? 'border-brand-blue bg-brand-blue text-white'
                    : 'border-slate-500 text-slate-700 dark:text-slate-200'
                }`}
              >
                ABC
              </button>
            )}
          </div>
        </div>

        {layout === 'inline' && q.passageText && (
          <div className="text-[16px] leading-relaxed">
            <MathText text={q.passageText} />
          </div>
        )}

        {q.diagramUrl && layout !== 'split' && <QuestionDiagram url={q.diagramUrl} />}

        <div className="text-[16px] leading-relaxed">
          <MathText
            text={q.promptText}
            highlights={isMath ? [] : currentAnnotation.highlights.filter((h) => h.target === 'prompt')}
            highlightMode={highlightMode}
            activeColor={activeHighlightColor}
            onAddHighlight={
              isMath
                ? undefined
                : (start, end, color, txt) => addHighlight(q.id, 'prompt', start, end, color, txt)
            }
            onRecolorHighlight={(hId, color) => recolorHighlight(q.id, hId, color)}
            onRemoveHighlight={(hId) => removeHighlight(q.id, hId)}
          />
        </div>

        {isSprQuestionType(q.questionType) && (
          <div className="max-w-md">
            <SprAnswerInput
              key={q.id}
              value={q.selectedChoice ?? ''}
              showSubmit={false}
              onChange={handleSprInput}
            />
          </div>
        )}

        <div className="space-y-3">
          {(isSprQuestionType(q.questionType) ? [] : q.choices).map((c) => {
            const selected = q.selectedChoice === c.label;
            const crossed = eliminated.includes(c.label);
            return (
              <div key={c.label} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (crossed) toggleEliminated(q.id, c.label);
                    handleSelectAnswer(c.label);
                  }}
                  aria-pressed={selected}
                  className={`relative flex-1 text-left rounded-xl border-2 p-3 transition-colors ${
                    selected
                      ? 'border-brand-blue bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-brand-sky hover:bg-slate-50 dark:hover:bg-slate-900'
                  } ${crossed ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`h-7 w-7 rounded-md text-sm font-bold flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-brand-blue text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {c.label}
                    </span>
                    <div className="text-[15px]">
                      <MathText text={c.choiceText} />
                    </div>
                  </div>
                  {crossed && (
                    <>
                      <span className="pointer-events-none absolute left-1 right-1 top-1/2 h-0.5 bg-slate-800 dark:bg-slate-200" />
                      <span className="sr-only"> (crossed out)</span>
                    </>
                  )}
                </button>
                {eliminatorOn &&
                  (crossed ? (
                    <button
                      type="button"
                      onClick={() => toggleEliminated(q.id, c.label)}
                      aria-label={`Undo cross-out of choice ${c.label}`}
                      className="w-10 text-xs font-bold underline text-slate-800 dark:text-slate-100"
                    >
                      Undo
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleEliminated(q.id, c.label)}
                      aria-label={`Cross out choice ${c.label}`}
                      className="relative w-10 flex justify-center"
                    >
                      <span className="h-6 w-6 rounded-md border border-slate-500 dark:border-slate-400 text-[11px] font-bold flex items-center justify-center">
                        {c.label}
                      </span>
                      <span className="absolute top-1/2 left-1.5 right-1.5 h-px bg-slate-800 dark:bg-slate-200" />
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      </div>
    );

    const passagePane = q?.passageText && layout === 'split' ? (
      <div className="space-y-4">
        {notesPanel}
        {q.diagramUrl && <QuestionDiagram url={q.diagramUrl} />}
        <div className="text-[16px] leading-relaxed">
          <MathText
            text={q.passageText}
            highlights={isMath ? [] : currentAnnotation.highlights.filter((h) => h.target === 'passage')}
            highlightMode={highlightMode}
            activeColor={activeHighlightColor}
            onAddHighlight={
              isMath
                ? undefined
                : (start, end, color, txt) => addHighlight(q.id, 'passage', start, end, color, txt)
            }
            onRecolorHighlight={(hId, color) => recolorHighlight(q.id, hId, color)}
            onRemoveHighlight={(hId) => removeHighlight(q.id, hId)}
          />
        </div>
      </div>
    ) : null;

    return (
      <div className="fixed inset-0 z-[55] flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        {/* Top bar */}
        <header className="relative shrink-0 h-16 px-4 sm:px-8 flex items-center justify-between gap-4 bg-white dark:bg-slate-900 shadow-sm">
          <div className="min-w-0">
            <div className="text-[15px] font-semibold truncate">
              {activeTest.modulePosition && activeTest.totalModulesInRun
                ? `Module ${activeTest.modulePosition} of ${activeTest.totalModulesInRun}: `
                : ''}
              {activeTest.module.title}
            </div>
            <button
              type="button"
              onClick={() => setDirectionsOpen((o) => !o)}
              aria-expanded={directionsOpen}
              className="inline-flex items-center gap-0.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:underline"
            >
              Directions{' '}
              <ChevronDown className={`h-4 w-4 transition-transform ${directionsOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          <div className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center">
            {isUntimed ? (
              <div className="flex items-center gap-1.5 font-mono text-base font-semibold tabular-nums">
                <TimerOff className="h-4 w-4" /> {formatTimer(untimedElapsedSec)}
              </div>
            ) : showTimer ? (
              <div
                role="timer"
                className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-lg text-lg font-bold tabular-nums leading-tight ${
                  finalMinutes
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
                    : 'bg-brand-mist text-brand-navy dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                {formatTimer(secondsLeft ?? 0)}
              </div>
            ) : (
              <Clock className="h-6 w-6" aria-label="Timer hidden" />
            )}
            {!isUntimed && !finalMinutes && (
              <button
                type="button"
                onClick={() => setTimerHidden((h) => !h)}
                className="mt-0.5 px-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-brand-blue hover:underline"
              >
                {timerHidden ? 'Show' : 'Hide'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isMath ? (
              <>
                <button
                  type="button"
                  onClick={() => setDesmosOpen((o) => !o)}
                  aria-pressed={desmosOpen}
                  className={`flex flex-col items-center px-2 py-1 rounded-lg text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 ${
                    desmosOpen ? 'text-brand-blue bg-brand-mist dark:text-blue-300 dark:bg-slate-800' : ''
                  }`}
                >
                  <Calculator className="h-5 w-5" />
                  Calculator
                </button>
                <ReferenceSheetButton active={referenceOpen} onClick={() => setReferenceOpen((o) => !o)} />
              </>
            ) : (
              q && (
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
              )
            )}
          </div>
          <MathReferenceSheet isOpen={referenceOpen} onClose={() => setReferenceOpen(false)} />

          {directionsOpen && (
            <>
              <button
                type="button"
                aria-label="Close directions"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setDirectionsOpen(false)}
              />
              <div className="absolute left-4 sm:left-8 top-full mt-2 z-20 w-[min(36rem,calc(100vw-2rem))] rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-2xl p-5 space-y-3 text-sm leading-relaxed">
                {isMath ? (
                  <>
                    <p>
                      Multiple-choice questions have one correct answer. For questions without answer
                      choices, type your answer in the box; fractions, decimals and negative numbers are
                      all accepted.
                    </p>
                    <p>Use the calculator and reference sheet in the top bar whenever you need them.</p>
                  </>
                ) : (
                  <p>
                    Each question comes with a short passage, sometimes with a table or graph. Read the
                    passage and the question, then choose the one best answer from the four choices.
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDirectionsOpen(false)}
                    className="px-4 py-1.5 rounded-lg bg-brand-blue hover:bg-blue-700 text-white text-sm font-semibold"
                  >
                    Close
                  </button>
                </div>
              </div>
            </>
          )}
        </header>
        <div aria-hidden="true" className={accentRule} />

        {transitionBanner && (
          <div className="shrink-0 bg-blue-50 dark:bg-blue-950/40 px-4 py-2 text-center text-xs font-medium text-blue-800 dark:text-blue-200">
            {transitionBanner}
          </div>
        )}

        {/* Body */}
        <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          {isMath && (
            <GraphingCalculatorPanel
              isOpen={desmosOpen}
              onClose={() => setDesmosOpen(false)}
              className="w-full lg:w-[440px] xl:w-[490px] h-[440px] lg:h-full shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800"
            />
          )}

          {reviewPageOpen ? (
            <div className="flex-1 min-w-0 lg:overflow-y-auto px-4 py-10">
              <div className="mx-auto max-w-3xl space-y-6 text-center">
                <h2 className="text-3xl font-display font-bold">Check Your Work</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Click a question to go back to it. When you&apos;re ready to move on, click{' '}
                  <strong>Next</strong>.
                </p>
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-6 text-left space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div className="font-semibold">{activeTest.module.title} Questions</div>
                    {gridLegend}
                  </div>
                  {questionGrid}
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {answeredCount} of {activeTest.questions.length} answered
                  </div>
                </div>
              </div>
            </div>
          ) : q && passagePane ? (
            <div className="flex-1 min-w-0 flex flex-col md:flex-row">
              <section className="md:w-1/2 md:overflow-y-auto px-6 sm:px-10 py-8 md:border-r-4 border-slate-200 dark:border-slate-800">
                {passagePane}
              </section>
              <section className="md:w-1/2 md:overflow-y-auto px-6 sm:px-10 py-8">{questionPane}</section>
            </div>
          ) : (
            <div className="flex-1 min-w-0 lg:overflow-y-auto px-6 sm:px-10 py-8">
              <div className={`mx-auto ${calcDocked ? 'max-w-2xl' : 'max-w-3xl'} space-y-4`}>
                {notesPanel}
                {questionPane}
              </div>
            </div>
          )}
        </main>

        {/* Bottom bar */}
        <div aria-hidden="true" className={accentRule} />
        <footer className="relative shrink-0 h-16 px-4 sm:px-8 flex items-center justify-between gap-3 bg-brand-cloud dark:bg-slate-900">
          <div className="text-sm font-semibold truncate max-w-[30%]">{studentName}</div>

          {!reviewPageOpen && q && (
            <button
              type="button"
              onClick={() => setNavigatorOpen((o) => !o)}
              aria-expanded={navigatorOpen}
              className="absolute left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-brand-blue text-sm font-semibold tabular-nums whitespace-nowrap shadow-sm"
            >
              Question {q.order} of {activeTest.questions.length}
              <ChevronUp className={`h-4 w-4 transition-transform ${navigatorOpen ? '' : 'rotate-180'}`} />
            </button>
          )}

          <div className="flex items-center gap-2">
            {reviewPageOpen ? (
              <>
                <button type="button" onClick={() => setReviewPageOpen(false)} className={navButton}>
                  Back
                </button>
                <button type="button" onClick={() => setConfirmOpen(true)} className={navButton}>
                  Next
                </button>
              </>
            ) : (
              <>
                {currentIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className={navButton}
                  >
                    Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (isLastQuestion ? setReviewPageOpen(true) : setCurrentIdx((i) => i + 1))}
                  className={navButton}
                >
                  Next
                </button>
              </>
            )}
          </div>

          {navigatorOpen && !reviewPageOpen && (
            <>
              <button
                type="button"
                aria-label="Close question list"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setNavigatorOpen(false)}
              />
              <div
                role="dialog"
                aria-label="Question list"
                className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 z-20 w-[min(34rem,calc(100vw-2rem))] rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-2xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div className="font-semibold text-sm">{activeTest.module.title} Questions</div>
                  <button
                    type="button"
                    onClick={() => setNavigatorOpen(false)}
                    aria-label="Close"
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                </div>
                {gridLegend}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-4">{questionGrid}</div>
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNavigatorOpen(false);
                      setReviewPageOpen(true);
                    }}
                    className="px-4 py-1.5 rounded-lg border-2 border-brand-blue text-brand-blue dark:text-blue-300 dark:border-blue-400 text-sm font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    Go to Review Page
                  </button>
                </div>
              </div>
            </>
          )}
        </footer>

        {/* Submission Confirmation Modal */}
        {confirmOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="submit-module-title"
          >
            <EscapeToClose onClose={() => setConfirmOpen(false)} />
            <div className="modal-panel w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
                <h3 id="submit-module-title" className="text-lg font-display font-bold text-slate-900 dark:text-white">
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
        {examPaused && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="exam-paused-title"
            className="fixed inset-0 z-[100] bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6"
          >
            <div className="w-full max-w-md text-center space-y-4">
              <div className="mx-auto h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center">
                <Pause className="h-6 w-6 text-amber-600 dark:text-amber-400" />
              </div>
              <h2 id="exam-paused-title" className="text-xl font-display font-bold text-slate-900 dark:text-white">
                Test paused
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {fullscreenSupported()
                  ? 'You left full screen or switched away from the test. Your timer is stopped and the questions are hidden until you return to full screen.'
                  : 'You switched away from the test. Your timer is stopped and the questions are hidden until you come back.'}
              </p>
              <button
                type="button"
                autoFocus
                onClick={() => void requestExamFullscreen()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                <Maximize className="h-4 w-4" />
                {fullscreenSupported() ? 'Return to full screen' : 'Resume test'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view === 'results' && results) {
    return (
      <>
        <ExamScoreReport
          results={results}
          onBack={() => setView('library')}
          isAdmin={profile?.role === 'admin'}
          onEditQuestion={(id) => setEditingQuestionId(id)}
        />
        {editModalNode}
      </>
    );
  }

  // Library Homepage (3-column card grid matching reference layout + SATLY colors)
  const getExamAttemptStatus = (exam: ExamSummary): 'not_attempted' | 'in_progress' | 'completed' => {
    if (exam.activeAttemptId) return 'in_progress';
    if ((exam.completedAttempts || []).length > 0) return 'completed';
    return 'not_attempted';
  };

  const filteredExams = examsList.filter((exam) => {
    const status = getExamAttemptStatus(exam);
    if (statusFilter !== 'all' && status !== statusFilter) return false;
    if (categoryFilter) {
      const resolvedCat = resolveExamCategory(exam.category, examCategories);
      if (resolvedCat.toLowerCase() !== categoryFilter.toLowerCase()) return false;
    }
    if (tagFilter) {
      const tagsForExam = sanitizeExamTags(exam.tags, examTags);
      if (!tagsForExam.some((t) => t.toLowerCase() === tagFilter.toLowerCase())) return false;
    }
    return true;
  });

  const allCompletedAttempts = examsList
    .flatMap((exam) =>
      (exam.completedAttempts || []).map((att) => ({
        examTitle: exam.title,
        ...att,
      }))
    )
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());

  const statusTabs: Array<{
    id: 'all' | 'not_attempted' | 'in_progress' | 'completed';
    label: string;
  }> = [
    { id: 'all', label: 'All' },
    { id: 'not_attempted', label: 'Not Attempted' },
    { id: 'in_progress', label: 'Not finished' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileCheck2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Practice tests
          </h1>
        </div>
      </div>

      {/* Filter Bar: Status filters on left, Category filters on right. Hidden while there are
          no tests at all: filters with nothing to filter only look broken. */}
      {(loading || examsList.length > 0) && (
      <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter tests by status">
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-4 py-2 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {examCategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter tests by category">
            {examCategories.map((category) => {
              const active =
                categoryFilter !== null && categoryFilter.toLowerCase() === category.toLowerCase();
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategoryFilter(active ? null : category)}
                  className={`px-4 py-2 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {examTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter tests by tag">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Tags:
          </span>
          {examTags.map((tag) => {
            const active = tagFilter !== null && tagFilter.toLowerCase() === tag.toLowerCase();
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => setTagFilter(active ? null : tag)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}
      </>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
          Loading tests...
        </div>
      ) : examsList.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center space-y-1">
          <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
            Practice tests are coming soon
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            For now, try FLASH or practice questions.
          </p>
        </div>
      ) : filteredExams.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
            No tests match these filters
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Clear the filters to see all tests.
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setCategoryFilter(null);
              setTagFilter(null);
            }}
            className="inline-flex items-center justify-center px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            Show all tests
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {(() => {
            const groupedMap = new Map<string, ExamSummary[]>();
            for (const cat of examCategories) {
              groupedMap.set(cat.toLowerCase(), []);
            }
            const extraOrder: string[] = [];
            const extraMap = new Map<string, ExamSummary[]>();

            for (const exam of filteredExams) {
              const resolved = resolveExamCategory(exam.category, examCategories) || DEFAULT_EXAM_CATEGORY;
              const key = resolved.toLowerCase();
              const bucket = groupedMap.get(key);
              if (bucket) {
                bucket.push(exam);
              } else {
                if (!extraMap.has(key)) {
                  extraMap.set(key, []);
                  extraOrder.push(resolved);
                }
                extraMap.get(key)!.push(exam);
              }
            }

            const sections: Array<{ label: string; exams: ExamSummary[] }> = [];
            for (const cat of examCategories) {
              const list = groupedMap.get(cat.toLowerCase()) || [];
              if (list.length > 0) sections.push({ label: cat, exams: list });
            }
            for (const label of extraOrder) {
              const list = extraMap.get(label.toLowerCase()) || [];
              if (list.length > 0) sections.push({ label, exams: list });
            }

            return sections.map((section) => (
              <section key={section.label} className="space-y-4">
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white tracking-tight">
                    {section.label}
                  </h2>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    {section.exams.length} {section.exams.length === 1 ? 'test' : 'tests'}
                  </span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {section.exams.map((exam) => {
                    const sortedCompleted = [...(exam.completedAttempts || [])].sort(
                      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
                    );
                    const latestCompleted = sortedCompleted[0] || null;
                    const resolvedCategory = resolveExamCategory(exam.category, examCategories);
                    const assignedTags = sanitizeExamTags(exam.tags, examTags);
                    const showBadges =
                      assignedTags.length > 0 ||
                      Boolean(exam.activeAttemptId) ||
                      (exam.isPremium && !exam.activeAttemptId);
                    const lastScoreLabel = latestCompleted
                      ? latestCompleted.totalEstimatedScore !== null
                        ? String(latestCompleted.totalEstimatedScore)
                        : `${latestCompleted.correctCount ?? 0}/${
                            latestCompleted.totalQuestions ?? exam.totalQuestions
                          }`
                      : exam.activeAttemptId
                        ? 'In progress'
                        : 'Not taken';

                    return (
                      <article
                        key={exam.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700"
                      >
                        <div className="space-y-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white leading-snug">
                              {exam.title}
                            </h3>
                            <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              {resolvedCategory || DEFAULT_EXAM_CATEGORY}
                            </span>
                          </div>

                          {showBadges && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {assignedTags.map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                                >
                                  {tag}
                                </span>
                              ))}
                              {exam.activeAttemptId && (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/60 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                                  Not finished
                                </span>
                              )}
                              {exam.isPremium && !exam.activeAttemptId && (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Pro
                                </span>
                              )}
                            </div>
                          )}

                          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800/80 px-3.5 py-3">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Your last score
                            </div>
                            <div className="text-base font-display font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                              {lastScoreLabel}
                            </div>
                          </div>
                        </div>

                        <div className="mt-auto space-y-2 pt-1">
                          {latestCompleted && (
                            <button
                              type="button"
                              onClick={() => viewAttemptResults(latestCompleted.id)}
                              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors"
                            >
                              View results
                            </button>
                          )}

                          {exam.locked ? (
                            <button
                              type="button"
                              onClick={() => onNavigate('subscribe')}
                              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>Get Pro to open</span>
                            </button>
                          ) : exam.activeAttemptId ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setWizardExam(exam)}
                                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                              >
                                Restart
                              </button>
                              <button
                                type="button"
                                onClick={() => startOrResumeExam(exam, false)}
                                className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                              >
                                <span>Continue</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setWizardExam(exam)}
                              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <span>Start</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ));
          })()}
        </div>
      )}

      {/* Test Results Section */}
      <section className="space-y-4 pt-2">
        <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
          Test results
        </h2>

        {allCompletedAttempts.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {allCompletedAttempts.slice(0, 6).map((att) => {
              const totalQ = att.totalQuestions ?? 98;
              const correct = att.correctCount ?? 0;
              const incorrect = att.incorrectCount ?? 0;
              const omitted = att.omittedCount ?? Math.max(0, totalQ - correct - incorrect);
              const outcomes = att.outcomes || [];
              const isFullScore = att.totalEstimatedScore !== null;
              const dateLabel = new Date(att.completedAt).toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              });
              return (
                <article
                  key={att.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-5"
                >
                  <div>
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                      {att.examTitle}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isFullScore
                        ? 'Full test'
                        : `Module practice · ${att.selectedModuleCount ?? 1} module${
                            (att.selectedModuleCount ?? 1) === 1 ? '' : 's'
                          }`}{' '}
                      · {dateLabel}
                    </div>
                  </div>

                  {isFullScore ? (
                    <div className="space-y-5">
                      <div className="text-center">
                        <div className="text-xs text-slate-500 dark:text-slate-400">Your score</div>
                        <div className="text-5xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                          {att.totalEstimatedScore}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">400–1600</div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">Reading and Writing</div>
                          <div className="text-2xl font-display font-bold tabular-nums">
                            {att.rwEstimatedScore ?? '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">200–800</div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">Math</div>
                          <div className="text-2xl font-display font-bold tabular-nums">
                            {att.mathEstimatedScore ?? '—'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">200–800</div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="text-center">
                        <div className="text-xs text-slate-500 dark:text-slate-400">Right answers</div>
                        <div className="text-5xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                          {correct}/{totalQ}
                        </div>
                      </div>
                      <div className="flex items-center justify-center gap-3 text-xs font-medium tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">{correct} correct</span>
                        <span className="text-rose-600 dark:text-rose-400">{incorrect} incorrect</span>
                        <span className="text-slate-500 dark:text-slate-400">{omitted} omitted</span>
                      </div>
                      {outcomes.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-1.5" aria-hidden="true">
                          {outcomes.map((status, idx) => (
                            <span
                              key={idx}
                              className={`h-6 w-6 rounded-md ${
                                status === 'correct'
                                  ? 'bg-emerald-500'
                                  : status === 'incorrect'
                                  ? 'bg-rose-500'
                                  : 'border border-slate-300 dark:border-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => viewAttemptResults(att.id)}
                    className="w-full py-2.5 rounded-xl bg-sky-100/80 hover:bg-sky-200/80 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors"
                  >
                    Score details
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {examsList.length === 0
              ? 'Your test results will show up here.'
              : 'Finish a test above to see your score and every answer here.'}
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
