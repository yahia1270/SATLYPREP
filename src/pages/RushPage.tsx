import React, { useCallback, useEffect, useRef, useState } from 'react';
import { QuestionDiagram } from '../components/QuestionDiagram.tsx';
import { SprAnswerInput } from '../components/SprAnswerInput.tsx';
import {
  formatAcceptedAnswers,
  isSprQuestionType,
  validateSprResponse,
} from '../lib/studentProducedResponse.ts';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  History,
  ListChecks,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  RotateCcw,
  Star,
  Timer,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { isUpgradeRequiredError, peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import { MathText } from '../components/MathText.tsx';
import { StepByStepExplanation } from '../components/StepByStepExplanation.tsx';
import {
  invalidateDesmosGuideCache,
  primeDesmosGuideCache,
} from '../components/DesmosGuideModal.tsx';
import { hasDesmosGuide } from '../lib/desmosGuide.ts';
import { GraphingCalculatorPanel } from '../components/GraphingCalculatorPanel.tsx';
import { MathReferenceSheet, ReferenceSheetButton } from '../components/MathReferenceSheet.tsx';
import { QuestionToolsBar } from '../components/QuestionToolsBar.tsx';
import { QuestionNotesPanel } from '../components/QuestionNotesPanel.tsx';
import {
  AdminQuestionEditModal,
  type EditableAdminQuestion,
} from '../components/AdminQuestionEditModal.tsx';
import { useQuestionAnnotations } from '../hooks/useQuestionAnnotations.ts';
import type { HighlightColor } from '../types/annotations.ts';
import rwIllustration from '../assets/images/rw_card_illustration_1794768269961.jpg';
import mathIllustration from '../assets/images/math_card_illustration_1794768270276.jpg';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';

interface RushOverview {
  settings: {
    enabled: boolean;
    allowedTimePresetsJson: number[];
    defaultQuestions: number;
    freeDailyLimit: number;
  };
  subjectCounts?: {
    readingWriting: number;
    math: number;
  };
  inProgressSessions?: Array<{
    id: number;
    subjectSlug: string;
    difficulty: string;
    questionCount: number;
    secondsPerQuestion: number;
    answeredCount: number;
    topicCount: number;
    startedAt: string;
  }>;
  recentSessions: Array<{
    id: number;
    subjectSlug: string;
    difficulty: string;
    questionCount: number;
    secondsPerQuestion: number;
    totalAttempted: number;
    correctCount: number;
    totalTimeMs: number;
    starsEarned?: number;
    maxStars?: number;
    avgStars?: number;
    completedAt: string;
  }>;
  bestAccuracyPct: number | null;
  avgSolvingTimeSec: number | null;
}

interface RushQuestion {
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
  targetTimeSec?: number;
  timeSource?: 'student_avg' | 'expected';
  choices: Array<{ label: 'A' | 'B' | 'C' | 'D'; choiceText: string }>;
}

interface RushResultPayload {
  session: {
    id: number;
    subjectSlug: string;
    difficulty: string;
    questionCount: number;
    secondsPerQuestion: number;
    totalTimeLimitSec: number;
  };
  metrics: {
    attempted: number;
    correct: number;
    incorrect: number;
    expired: number;
    accuracyPct: number;
    avgResponseTimeSec: number;
    fastestCorrectSec: number | null;
    slowestAnswerSec: number | null;
    overLimitCount: number;
    totalStarsEarned?: number;
    maxStarsPossible?: number;
    weakestTopics: Array<{
      topicName: string;
      total: number;
      correct: number;
      accuracyPct: number;
    }>;
  };
  review: Array<{
    order: number;
    questionId: number;
    code: string;
    subjectName: string;
    topicName: string;
    difficulty: string;
    passageText: string | null;
    promptText: string;
    hasDesmosGuide?: boolean;
    correctChoice: string;
    explanation: string;
    explanationSteps?: string[];
    totalExplanationSteps?: number;
    explanationStepsLocked?: boolean;
    selectedChoice: string | null;
    isCorrect: boolean;
    isExpired: boolean;
    timeSpentMs: number;
    starsEarned?: number;
    limitSec?: number;
    timeSource?: 'student_avg' | 'expected';
    choices: Array<{ label: string; choiceText: string; wrongExplanation?: string | null }>;
  }>;
}

interface SubjectMeta {
  domains: Array<{ id: number; name: string; topics: Array<{ id: number; name: string }> }>;
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  const months = Math.floor(days / 30);
  return `${months} ${months === 1 ? 'month' : 'months'} ago`;
}

function formatDurationShort(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s}s`;
}

interface RushPageProps {
  focusMode?: boolean;
  onFocusModeChange?: (enabled: boolean) => void;
  onActiveSessionChange?: (
    session: {
      sessionId: number;
      finish: () => Promise<void>;
      leaveToSetup: () => void;
    } | null
  ) => void;
}

export function RushPage({
  focusMode = false,
  onFocusModeChange,
  onActiveSessionChange,
}: RushPageProps) {
  const { apiFetch, profile, authError, signInWithGoogle, refreshAccount } = useAuth();
  const [overview, setOverview] = useState<RushOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Config state
  const [configOpen, setConfigOpen] = useState(false);
  const [subjectSlug, setSubjectSlug] = useState<'math' | 'reading-writing' | 'mixed'>('math');
  const [subjectMeta, setSubjectMeta] = useState<SubjectMeta | null>(null);
  const [difficultyCounts, setDifficultyCounts] = useState<Record<
    string,
    Record<string, number>
  > | null>(null);
  useEffect(() => {
    let active = true;
    apiFetch<{ counts: Record<string, Record<string, number>> }>(
      '/api/question-bank/difficulty-counts'
    )
      .then((r) => {
        if (active) setDifficultyCounts(r.counts);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiFetch]);
  const [domainId, setDomainId] = useState<number | 'all'>('all');
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);
  const [difficulty, setDifficulty] = useState<'mixed' | 'easy' | 'medium' | 'hard' | 'boss'>('mixed');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [useCustomCount, setUseCustomCount] = useState(false);
  const [feedbackMode, setFeedbackMode] = useState<'instant' | 'end'>('instant');

  // Active Rush runner state
  const [mode, setMode] = useState<'setup' | 'running' | 'results'>('setup');
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [rushQuestions, setRushQuestions] = useState<RushQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [sprValue, setSprValue] = useState('');
  useEffect(() => {
    setSprValue('');
  }, [currentIdx]);
  const [questionFeedback, setQuestionFeedback] = useState<{
    isCorrect: boolean;
    correctChoice: string;
    selectedChoice: string | null;
    starsEarned: number;
    exceededTime: boolean;
    explanation?: string;
    explanationSteps?: string[];
    totalExplanationSteps?: number;
    explanationStepsLocked?: boolean;
  } | null>(null);
  const [qElapsedSec, setQElapsedSec] = useState(0);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [earnedStarsTotal, setEarnedStarsTotal] = useState(0);
  const [results, setResults] = useState<RushResultPayload | null>(null);
  const [selectedReviewOrder, setSelectedReviewOrder] = useState<number | null>(null);
  const [hideReviewAnswer, setHideReviewAnswer] = useState(false);
  const [starting, setStarting] = useState(false);
  const [desmosOpen, setDesmosOpen] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [highlightMode, setHighlightMode] = useState(false);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor>('yellow');
  const [notesOpen, setNotesOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);

  const {
    annotationsByQ,
    saveStateByQ,
    addHighlight,
    recolorHighlight,
    removeHighlight,
    clearHighlights,
    updateNoteText,
    flushSave,
  } = useQuestionAnnotations(rushQuestions.map((item) => item.id));

  const qStartRef = useRef<number>(Date.now());
  const editPausedAtRef = useRef<number | null>(null);
  const submittingRef = useRef(false);

  const openAdminEdit = useCallback((qId: number) => {
    editPausedAtRef.current = Date.now();
    setEditingQuestionId(qId);
  }, []);

  const closeAdminEdit = useCallback(() => {
    if (editPausedAtRef.current !== null) {
      qStartRef.current += Date.now() - editPausedAtRef.current;
      editPausedAtRef.current = null;
    }
    setEditingQuestionId(null);
  }, []);

  const handleAdminQuestionSaved = useCallback(
    (updated: EditableAdminQuestion) => {
      setRushQuestions((prev) =>
        prev.map((q) =>
          q.id === updated.id
            ? {
                ...q,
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
            : q
        )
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
      const activeQ = rushQuestions[currentIdx];
      if (activeQ && activeQ.id === updated.id) {
        setQuestionFeedback((prev) =>
          prev
            ? {
                ...prev,
                correctChoice: updated.correctChoice,
                isCorrect: prev.selectedChoice === updated.correctChoice,
                explanation: updated.explanation,
                explanationSteps: undefined,
                totalExplanationSteps: undefined,
                explanationStepsLocked: false,
              }
            : null
        );
      }
      setResults((prev) =>
        prev
          ? {
              ...prev,
              review: prev.review.map((item) =>
                item.questionId === updated.id
                  ? {
                      ...item,
                      code: updated.code,
                      subjectName: updated.subjectName,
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
      closeAdminEdit();
    },
    [closeAdminEdit, currentIdx, rushQuestions]
  );

  const editModalNode =
    profile?.role === 'admin' && editingQuestionId !== null ? (
      <AdminQuestionEditModal
        questionId={editingQuestionId}
        onClose={closeAdminEdit}
        onSaved={handleAdminQuestionSaved}
      />
    ) : null;

  const loadOverview = useCallback(async () => {
    const cached = peekStaleGet<RushOverview>('/api/rush/overview');
    if (cached) setOverview(cached);
    try {
      const res = await apiFetch<RushOverview>('/api/rush/overview');
      setOverview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load FLASH. Please try again.');
    }
  }, [apiFetch]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, profile?.id]);

  useEffect(() => {
    setDomainId('all');
    setSelectedTopicIds([]);
    if (subjectSlug === 'mixed') {
      setSubjectMeta(null);
      return;
    }
    apiFetch<SubjectMeta>(`/api/question-bank/subject/${subjectSlug}`)
      .then(setSubjectMeta)
      .catch(() => setSubjectMeta(null));
  }, [apiFetch, subjectSlug]);

  const finishRush = useCallback(
    async (sessionId: number) => {
      try {
        const finishRes = await apiFetch<{ discarded?: boolean }>(
          `/api/rush/${sessionId}/finish`,
          { method: 'POST' }
        );
        if (finishRes.discarded) {
          setActiveSessionId(null);
          setRushQuestions([]);
          setQuestionFeedback(null);
          setSelectedChoice(null);
          setSelectedReviewOrder(null);
          setHideReviewAnswer(false);
          onFocusModeChange?.(false);
          setMode('setup');
          loadOverview();
          refreshAccount();
          return;
        }
        const full = await apiFetch<RushResultPayload>(`/api/rush/${sessionId}`);
        setResults(full);
        setSelectedReviewOrder(null);
        setHideReviewAnswer(false);
        setMode('results');
        loadOverview();
        refreshAccount();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Couldn’t finish this FLASH set. Please try again.');
        setMode('setup');
      }
    },
    [apiFetch, loadOverview, onFocusModeChange, refreshAccount]
  );

  const leaveToSetup = useCallback(() => {
    setMode('setup');
    setActiveSessionId(null);
    setRushQuestions([]);
    setQuestionFeedback(null);
    setSelectedChoice(null);
    onFocusModeChange?.(false);
    loadOverview();
  }, [loadOverview, onFocusModeChange]);

  useEffect(() => {
    if (mode === 'running' && activeSessionId !== null) {
      onActiveSessionChange?.({
        sessionId: activeSessionId,
        finish: () => finishRush(activeSessionId),
        leaveToSetup,
      });
    } else {
      onActiveSessionChange?.(null);
    }
  }, [mode, activeSessionId, finishRush, leaveToSetup, onActiveSessionChange]);

  useEffect(() => {
    return () => {
      onActiveSessionChange?.(null);
    };
  }, [onActiveSessionChange]);

  useEffect(() => {
    if (mode !== 'results' || selectedReviewOrder === null || !results || editingQuestionId !== null) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedReviewOrder(null);
      } else if (e.key === 'ArrowLeft') {
        const idx = results.review.findIndex((r) => r.order === selectedReviewOrder);
        if (idx > 0) setSelectedReviewOrder(results.review[idx - 1].order);
      } else if (e.key === 'ArrowRight') {
        const idx = results.review.findIndex((r) => r.order === selectedReviewOrder);
        if (idx >= 0 && idx < results.review.length - 1) {
          setSelectedReviewOrder(results.review[idx + 1].order);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingQuestionId, mode, selectedReviewOrder, results]);

  const advanceToNextQuestion = useCallback(async () => {
    if (!activeSessionId) return;
    if (currentIdx + 1 < rushQuestions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedChoice(null);
      setQuestionFeedback(null);
      setQElapsedSec(0);
      qStartRef.current = Date.now();
    } else {
      setQuestionFeedback(null);
      await finishRush(activeSessionId);
    }
  }, [activeSessionId, currentIdx, finishRush, rushQuestions.length]);

  const submitAnswerAndAdvance = useCallback(
    async (choice: 'A' | 'B' | 'C' | 'D' | null) => {
      if (!activeSessionId || submittingRef.current || questionFeedback) return;
      const q = rushQuestions[currentIdx];
      if (!q) return;

      submittingRef.current = true;
      const timeSpentMs = Math.max(200, Date.now() - qStartRef.current);
      const limitSec = q.targetTimeSec || 75;
      const exceeded = timeSpentMs > limitSec * 1000;

      try {
        const res = await apiFetch<{
          isCorrect: boolean;
          correctChoice: string;
          starsEarned?: number;
          exceededTime?: boolean;
          explanation?: string;
          explanationSteps?: string[];
          totalExplanationSteps?: number;
          explanationStepsLocked?: boolean;
        }>(`/api/rush/${activeSessionId}/answer`, {
          method: 'POST',
          body: JSON.stringify({
            questionId: q.id,
            questionOrder: q.order,
            selectedChoice: choice,
            isExpired: exceeded,
            timeSpentMs,
          }),
        });
        setEarnedStarsTotal((prev) => prev + (res.starsEarned || 0));

        if (feedbackMode === 'instant') {
          setQuestionFeedback({
            isCorrect: res.isCorrect,
            correctChoice: res.correctChoice,
            selectedChoice: choice,
            starsEarned: res.starsEarned || 0,
            exceededTime: Boolean(res.exceededTime),
            explanation: res.explanation,
            explanationSteps: res.explanationSteps,
            totalExplanationSteps: res.totalExplanationSteps,
            explanationStepsLocked: res.explanationStepsLocked,
          });
        } else {
          if (currentIdx + 1 < rushQuestions.length) {
            setCurrentIdx((i) => i + 1);
            setSelectedChoice(null);
            setQElapsedSec(0);
            qStartRef.current = Date.now();
          } else {
            await finishRush(activeSessionId);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Couldn’t send your answer. Please try again.');
      } finally {
        submittingRef.current = false;
      }
    },
    [
      activeSessionId,
      apiFetch,
      currentIdx,
      feedbackMode,
      finishRush,
      questionFeedback,
      rushQuestions,
    ]
  );

  // Elapsed timer tick in running mode (pauses while viewing feedback or admin editing, never auto-closes on overtime)
  useEffect(() => {
    if (mode !== 'running' || questionFeedback !== null || editingQuestionId !== null) return;
    const interval = setInterval(() => {
      setQElapsedSec((prev) => prev + 1);
      setSessionElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [editingQuestionId, mode, questionFeedback]);

  useEffect(() => {
    if (mode !== 'running' && focusMode) {
      onFocusModeChange?.(false);
    }
  }, [mode, focusMode, onFocusModeChange]);

  useEffect(() => {
    return () => {
      onFocusModeChange?.(false);
    };
  }, [onFocusModeChange]);

  const startRush = async (override?: {
    subjectSlug?: 'math' | 'reading-writing' | 'mixed';
    questionIds?: number[];
  }) => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    setStarting(true);
    setError(null);
    const chosenSubj = override?.subjectSlug || subjectSlug;
    try {
      const res = await apiFetch<{
        session: {
          id: number;
          secondsPerQuestion: number;
          totalTimeLimitSec: number;
        };
        questions: RushQuestion[];
      }>('/api/rush/start', {
        method: 'POST',
        body: JSON.stringify({
          subjectSlug: chosenSubj,
          domainId: domainId === 'all' ? null : domainId,
          topicIds: selectedTopicIds.length > 0 ? selectedTopicIds : undefined,
          difficulty,
          questionCount: override?.questionIds ? override.questionIds.length : questionCount,
          feedbackMode,
          questionIds: override?.questionIds,
        }),
      });
      setConfigOpen(false);
      setActiveSessionId(res.session.id);
      setRushQuestions(res.questions);
      setCurrentIdx(0);
      setSelectedChoice(null);
      setQuestionFeedback(null);
      setQElapsedSec(0);
      setSessionElapsedSec(0);
      setEarnedStarsTotal(0);
      qStartRef.current = Date.now();
      submittingRef.current = false;
      setMode('running');
    } catch (err) {
      setConfigOpen(false);
      if (!isUpgradeRequiredError(err)) {
        setError(err instanceof Error ? err.message : 'Couldn’t start FLASH. Please try again.');
      }
    } finally {
      setStarting(false);
    }
  };

  const resumeRushSession = async (sessionId: number) => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        session: {
          id: number;
          secondsPerQuestion: number;
          totalTimeLimitSec: number;
          configJson?: { customTotalTimeSec?: number | null };
        };
        feedbackMode?: 'instant' | 'end';
        questions: RushQuestion[];
        nextIndex: number;
        earnedStarsSoFar: number;
        elapsedSecSoFar: number;
      }>(`/api/rush/${sessionId}/resume`);

      setActiveSessionId(res.session.id);
      setRushQuestions(res.questions);
      setCurrentIdx(res.nextIndex);
      setSelectedChoice(null);
      setQuestionFeedback(null);
      setFeedbackMode(res.feedbackMode === 'end' ? 'end' : 'instant');
      setQElapsedSec(0);
      setSessionElapsedSec(res.elapsedSecSoFar);
      setEarnedStarsTotal(res.earnedStarsSoFar);
      qStartRef.current = Date.now();
      submittingRef.current = false;
      setMode('running');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t continue this FLASH set. Please try again.');
    } finally {
      setStarting(false);
    }
  };

  const openSavedResult = async (id: number) => {
    try {
      const full = await apiFetch<RushResultPayload>(`/api/rush/${id}`);
      setResults(full);
      setSelectedReviewOrder(null);
      setHideReviewAnswer(false);
      setMode('results');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load this FLASH set. Please try again.');
    }
  };

  const openConfigForSubject = (subj: 'reading-writing' | 'math' | 'mixed') => {
    setSubjectSlug(subj);
    setError(null);
    setConfigOpen(true);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (mode === 'running' && rushQuestions[currentIdx]) {
    const q = rushQuestions[currentIdx];
    const currentAnnotation = annotationsByQ[q.id] || { highlights: [], noteText: '' };
    const perQTarget = q.targetTimeSec || 75;
    const targetSourceLabel =
      q.timeSource === 'student_avg'
        ? 'Student avg'
        : 'Expected SAT time';
    const qRemaining = perQTarget - qElapsedSec;
    const isExceeded = qElapsedSec > perQTarget;
    const liveStars = isExceeded
      ? 0
      : qElapsedSec <= perQTarget / 3
      ? 3
      : qElapsedSec <= (perQTarget * 2) / 3
      ? 2
      : 1;
    const isUrgent = isExceeded || qRemaining <= 5;
    const progressPct = Math.min(100, (qElapsedSec / perQTarget) * 100);

    return (
      <div
        className={`rush-drill-container ${
          focusMode
            ? 'w-full max-w-none'
            : desmosOpen && q.subjectName === 'Math'
            ? 'max-w-7xl mx-auto'
            : 'max-w-4xl mx-auto'
        } space-y-5`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-sm font-display font-bold text-amber-600 dark:text-amber-400">
              <Zap className="h-4 w-4" /> FLASH
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Question {currentIdx + 1} / {rushQuestions.length}
            </span>
            {!focusMode && (
              <span className="text-xs font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums hidden sm:inline">
                · {earnedStarsTotal} ★ earned
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onFocusModeChange?.(!focusMode)}
              aria-pressed={focusMode}
              title={
                focusMode
                  ? 'Exit Focus Mode (show sidebar)'
                  : 'Enter Focus Mode (hide sidebar and expand full width)'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                focusMode
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {focusMode ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              <span>{focusMode ? 'Exit Focus' : 'Focus Mode'}</span>
            </button>

            {q.subjectName === 'Math' && (
              <button
                onClick={() => setDesmosOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  desmosOpen
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Calculator className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Calculator</span>
              </button>
            )}
            {q.subjectName === 'Math' && (
              <ReferenceSheetButton active={referenceOpen} onClick={() => setReferenceOpen((o) => !o)} />
            )}
            <MathReferenceSheet isOpen={referenceOpen} onClose={() => setReferenceOpen(false)} />

            {!focusMode ? (
              <>
                {/* Live 3-Star Tier Indicator */}
                <div
                  title={
                    isExceeded
                      ? 'Time’s up. No stars for this one, but you can still answer it.'
                      : `${liveStars} star${liveStars === 1 ? '' : 's'} available at current speed`
                  }
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60"
                >
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      className={`h-4 w-4 transition-colors ${
                        n <= liveStars
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-300 dark:text-slate-700'
                      }`}
                    />
                  ))}
                </div>

                <div
                  className={`flex items-center gap-1.5 font-mono text-base sm:text-lg font-bold tabular-nums px-3 py-1 rounded-lg ${
                    isUrgent
                      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                      : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                  }`}
                >
                  <Timer className="h-4 w-4" />
                  <span>
                    {isExceeded
                      ? `+${formatTimer(qElapsedSec - perQTarget)}`
                      : formatTimer(Math.max(0, qRemaining))}
                  </span>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums hidden sm:inline">
                  Session: {formatTimer(sessionElapsedSec)}
                </span>
              </>
            ) : (
              isExceeded && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 text-xs font-semibold">
                  Time’s up
                </span>
              )
            )}
            <button
              onClick={() => activeSessionId && finishRush(activeSessionId)}
              className="text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400"
            >
              Stop now
            </button>
          </div>
        </div>

        {/* 3-Third Star Timer Bar */}
        {!focusMode && (
          <div className="space-y-1.5">
            <div className="relative h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  isExceeded
                    ? 'bg-rose-500'
                    : liveStars === 3
                    ? 'bg-emerald-500'
                    : liveStars === 2
                    ? 'bg-amber-500'
                    : 'bg-orange-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
              <div className="absolute inset-y-0 left-1/3 w-0.5 bg-white/80 dark:bg-slate-900/80" />
              <div className="absolute inset-y-0 left-2/3 w-0.5 bg-white/80 dark:bg-slate-900/80" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {isExceeded
                  ? `Time’s up (${perQTarget}s). No stars left, but keep going to answer it.`
                  : `Answer now for ${liveStars} ★ · Goal: ${perQTarget}s (${targetSourceLabel})`}
              </span>
              <span>
                ★★★ ≤{Math.floor(perQTarget / 3)}s · ★★ ≤{Math.floor((perQTarget * 2) / 3)}s · ★ ≤{perQTarget}s
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-5 items-stretch">
          {q.subjectName === 'Math' && (
            <GraphingCalculatorPanel
              isOpen={desmosOpen}
              onClose={() => setDesmosOpen(false)}
              className="w-full lg:w-[460px] xl:w-[500px] h-[420px] lg:h-[560px] shrink-0 rounded-2xl border border-slate-200 dark:border-slate-800"
            />
          )}

          <div className="flex-1 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {q.subjectName} · {q.topicName} ·{' '}
                <span
                  className={`capitalize font-semibold ${
                    q.difficulty === 'boss'
                      ? 'text-blue-600 dark:text-blue-400'
                      : q.difficulty === 'hard'
                        ? 'text-rose-600 dark:text-rose-400'
                        : q.difficulty === 'medium'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {q.difficulty}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {q.subjectName !== 'Math' && (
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
                )}
                {profile?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => openAdminEdit(q.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>

            {notesOpen && q.subjectName !== 'Math' && (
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

            {q.passageText && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 text-[15px] leading-relaxed">
                <MathText
                  text={q.passageText}
                  highlights={q.subjectName === 'Math' ? [] : currentAnnotation.highlights.filter((h) => h.target === 'passage')}
                  highlightMode={highlightMode}
                  activeColor={activeHighlightColor}
                  onAddHighlight={q.subjectName === 'Math' ? undefined : (start, end, color, txt) =>
                    addHighlight(q.id, 'passage', start, end, color, txt)
                  }
                  onRecolorHighlight={(hId, color) => recolorHighlight(q.id, hId, color)}
                  onRemoveHighlight={(hId) => removeHighlight(q.id, hId)}
                />
              </div>
            )}

            {q.diagramUrl && <QuestionDiagram url={q.diagramUrl} />}

            <div className="text-base font-medium leading-relaxed text-slate-900 dark:text-slate-100">
              <MathText
                text={q.promptText}
                highlights={q.subjectName === 'Math' ? [] : currentAnnotation.highlights.filter((h) => h.target === 'prompt')}
                highlightMode={highlightMode}
                activeColor={activeHighlightColor}
                onAddHighlight={q.subjectName === 'Math' ? undefined : (start, end, color, txt) =>
                  addHighlight(q.id, 'prompt', start, end, color, txt)
                }
                onRecolorHighlight={(hId, color) => recolorHighlight(q.id, hId, color)}
                onRemoveHighlight={(hId) => removeHighlight(q.id, hId)}
              />
            </div>

            {isSprQuestionType(q.questionType) && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                {questionFeedback ? (
                  <div className="text-sm space-y-1">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      Your answer:{' '}
                      <span className="font-mono">{questionFeedback.selectedChoice || '—'}</span>
                    </div>
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Correct answer: {formatAcceptedAnswers(questionFeedback.correctChoice)}
                    </div>
                  </div>
                ) : (
                  <SprAnswerInput
                    value={sprValue}
                    showSubmit={false}
                    onChange={(v) => {
                      setSprValue(v);
                      setSelectedChoice(
                        validateSprResponse(v).ok ? (v.trim() as unknown as 'A') : null
                      );
                    }}
                    onSubmit={() => selectedChoice && submitAnswerAndAdvance(selectedChoice)}
                  />
                )}
              </div>
            )}

            <div className="grid gap-2.5">
              {(isSprQuestionType(q.questionType) ? [] : q.choices).map((c) => {
                const selected = selectedChoice === c.label;
                const isRevealed = questionFeedback !== null;
                const isRightChoice = isRevealed && questionFeedback.correctChoice === c.label;
                const isWrongSelected =
                  isRevealed &&
                  questionFeedback.selectedChoice === c.label &&
                  !questionFeedback.isCorrect;

                let btnStyle = 'border-slate-200 dark:border-slate-800 hover:border-blue-400';
                let badgeStyle = 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300';

                if (isRevealed) {
                  if (isRightChoice) {
                    btnStyle =
                      'border-emerald-500 bg-emerald-50/80 dark:border-emerald-500 dark:bg-emerald-950/40';
                    badgeStyle = 'bg-emerald-600 border-emerald-600 text-white';
                  } else if (isWrongSelected) {
                    btnStyle =
                      'border-rose-500 bg-rose-50/80 dark:border-rose-500 dark:bg-rose-950/40';
                    badgeStyle = 'bg-rose-600 border-rose-600 text-white';
                  } else {
                    btnStyle = 'border-slate-200 dark:border-slate-800 opacity-70';
                  }
                } else if (selected) {
                  btnStyle =
                    'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40';
                  badgeStyle = 'bg-blue-600 border-blue-600 text-white';
                }

                return (
                  <button
                    key={c.label}
                    disabled={isRevealed}
                    onClick={() => setSelectedChoice(c.label)}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors ${btnStyle}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span
                          className={`h-6 w-6 rounded-md font-mono text-xs font-bold flex items-center justify-center shrink-0 border ${badgeStyle}`}
                        >
                          {c.label}
                        </span>
                        <div className="text-sm pt-0.5">
                          <MathText text={c.choiceText} />
                        </div>
                      </div>
                      {isRightChoice && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                      )}
                      {isWrongSelected && (
                        <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-1" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {questionFeedback && (
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  questionFeedback.isCorrect
                    ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                    : 'border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className={`inline-flex items-center gap-2 text-sm font-display font-bold ${
                      questionFeedback.isCorrect
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {questionFeedback.isCorrect ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          True — Correct!{' '}
                          {focusMode
                            ? questionFeedback.exceededTime
                              ? '(Time’s up)'
                              : ''
                            : questionFeedback.exceededTime
                            ? '(Over time limit · 0 ★)'
                            : `(+${questionFeedback.starsEarned} ★)`}
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4" />
                        <span>
                          False — Incorrect (Correct Answer: {questionFeedback.correctChoice})
                          {focusMode && questionFeedback.exceededTime ? ' · Time’s up' : ''}
                        </span>
                      </>
                    )}
                  </div>
                  {!focusMode && (
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= questionFeedback.starsEarned
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-300 dark:text-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
                {questionFeedback.explanation && (
                  <div className="pt-1">
                    <StepByStepExplanation
                      questionId={q.id}
                      questionCode={q.code}
                      hasDesmosGuide={q.hasDesmosGuide}
                      explanation={questionFeedback.explanation}
                      explanationSteps={questionFeedback.explanationSteps}
                      totalExplanationSteps={questionFeedback.totalExplanationSteps}
                      explanationStepsLocked={questionFeedback.explanationStepsLocked}
                      resetKey={`rush-${activeSessionId}-${q.id}`}
                      compact
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2">
              {questionFeedback ? (
                <button
                  onClick={advanceToNextQuestion}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
                >
                  <span>
                    {currentIdx + 1 < rushQuestions.length ? 'Next' : 'See results'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  disabled={!selectedChoice}
                  onClick={() => submitAnswerAndAdvance(selectedChoice)}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-sm font-semibold transition-colors"
                >
                  {feedbackMode === 'instant'
                    ? 'Check Answer'
                    : currentIdx + 1 < rushQuestions.length
                    ? 'Check & next'
                    : 'Check & finish'}
                </button>
              )}
            </div>
          </div>
        </div>
        {editModalNode}
      </div>
    );
  }

  if (mode === 'results' && results) {
    const wrongIds = results.review.filter((r) => !r.isCorrect).map((r) => r.questionId);
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              onClick={() => setMode('setup')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to FLASH</span>
            </button>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              Your FLASH results
            </h1>
          </div>

          {wrongIds.length > 0 && (
            <button
              onClick={() => startRush({ questionIds: wrongIds })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry Incorrect ({wrongIds.length})</span>
            </button>
          )}
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Stars</div>
            <div className="flex items-center gap-1.5 text-2xl font-display font-bold tabular-nums mt-1 text-amber-500">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
              <span>
                {results.metrics.totalStarsEarned ?? 0}/{results.metrics.maxStarsPossible ?? results.session.questionCount * 3}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {results.metrics.overLimitCount} over time limit (0 ★)
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Accuracy</div>
            <div className="text-2xl font-display font-bold tabular-nums mt-1">
              {results.metrics.accuracyPct}%
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {results.metrics.correct} correct · {results.metrics.incorrect} wrong
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Time per question</div>
            <div className="text-2xl font-display font-bold tabular-nums mt-1">
              {results.metrics.avgResponseTimeSec}s
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Attempted: {results.metrics.attempted}/{results.session.questionCount}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Fastest / slowest</div>
            <div className="text-lg font-display font-bold tabular-nums mt-1.5">
              {results.metrics.fastestCorrectSec !== null
                ? `${results.metrics.fastestCorrectSec}s`
                : '—'}{' '}
              / {results.metrics.slowestAnswerSec !== null ? `${results.metrics.slowestAnswerSec}s` : '—'}
            </div>
          </div>
        </div>

        {/* Weakest Topics */}
        {results.metrics.weakestTopics.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-display font-bold mb-3">Topics to work on</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {results.metrics.weakestTopics.map((wt) => (
                <div
                  key={wt.topicName}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between text-xs"
                >
                  <span className="font-medium truncate pr-2">{wt.topicName}</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                    {wt.correct}/{wt.total} ({wt.accuracyPct}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Question-by-Question Review Grid + Expandable Solution Inspector */}
        {(() => {
          const selectedIdx =
            selectedReviewOrder !== null
              ? results.review.findIndex((r) => r.order === selectedReviewOrder)
              : -1;
          const selectedItem = selectedIdx >= 0 ? results.review[selectedIdx] : null;

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ListChecks className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>Your answers</span>
                </h2>
                {results.review.length > 0 && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Click any question card to inspect answers &amp; explanation
                  </span>
                )}
              </div>

              {results.review.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  You didn’t answer any questions in this set.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {results.review.map((item) => {
                    const stars = item.starsEarned ?? 0;
                    const isSelected = selectedReviewOrder === item.order;
                    const secSpent =
                      item.timeSpentMs > 0 ? Math.max(1, Math.round(item.timeSpentMs / 1000)) : 0;
                    const diffClass =
                      item.difficulty === 'boss'
                        ? 'text-blue-600 dark:text-blue-400'
                        : item.difficulty === 'hard'
                        ? 'text-rose-600 dark:text-rose-400'
                        : item.difficulty === 'medium'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400';

                    return (
                      <button
                        key={item.questionId}
                        type="button"
                        onClick={() => setSelectedReviewOrder(item.order)}
                        aria-pressed={isSelected}
                        className={`text-left rounded-xl border p-4 transition-all cursor-pointer bg-white dark:bg-slate-900 ${
                          isSelected
                            ? 'border-blue-600 ring-2 ring-blue-500/20 dark:border-blue-500'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {item.isCorrect ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            )}
                            <span className="text-sm font-display font-bold text-slate-900 dark:text-white truncate">
                              Question {item.order}
                            </span>
                          </div>

                          {stars > 0 && (
                            <div className="flex items-center gap-0.5 shrink-0" aria-label={`${stars} stars`}>
                              {Array.from({ length: stars }).map((_, idx) => (
                                <Star
                                  key={idx}
                                  className="h-3.5 w-3.5 text-amber-400 fill-amber-400"
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                          <span className="font-mono">{secSpent}s</span>
                          <span aria-hidden="true">·</span>
                          <span className={`capitalize font-medium ${diffClass}`}>
                            {item.difficulty}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.subjectName}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedItem && (
                <div
                  className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
                  onClick={() => setSelectedReviewOrder(null)}
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Question ${selectedItem.order} review`}
                >
                  <div
                    className="modal-panel w-full max-w-2xl flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4 bg-white dark:bg-slate-900 shrink-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-base font-display font-bold text-slate-900 dark:text-white">
                          Question {selectedItem.order}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {selectedItem.subjectName} · {selectedItem.topicName}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {(selectedItem.timeSpentMs / 1000).toFixed(1)}s
                          {selectedItem.limitSec
                            ? ` / ${selectedItem.limitSec}s (${
                                selectedItem.timeSource === 'student_avg'
                                  ? 'Student avg'
                                  : 'Expected time'
                              })`
                            : ''}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          {[1, 2, 3].map((n) => (
                            <Star
                              key={n}
                              className={`h-3.5 w-3.5 ${
                                n <= (selectedItem.starsEarned ?? 0)
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-slate-300 dark:text-slate-700'
                              }`}
                            />
                          ))}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {!hideReviewAnswer && (
                          selectedItem.isCorrect ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-4 w-4" />
                              Correct ({selectedItem.correctChoice})
                              {selectedItem.isExpired ? ' · Over time (0 ★)' : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                              <XCircle className="h-4 w-4" />
                              Chose {selectedItem.selectedChoice || '—'} (Ans {selectedItem.correctChoice})
                            </span>
                          )
                        )}
                        {profile?.role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => openAdminEdit(selectedItem.questionId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 font-semibold whitespace-nowrap shrink-0 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setHideReviewAnswer((v) => !v)}
                          aria-pressed={hideReviewAnswer}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold whitespace-nowrap transition-colors ${
                            hideReviewAnswer
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {hideReviewAnswer ? (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              <span>Show Answer</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              <span>Hide Answer</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={selectedIdx <= 0}
                          onClick={() =>
                            selectedIdx > 0 &&
                            setSelectedReviewOrder(results.review[selectedIdx - 1].order)
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 font-semibold whitespace-nowrap"
                        >
                          Prev
                        </button>
                        <button
                          type="button"
                          disabled={selectedIdx >= results.review.length - 1}
                          onClick={() =>
                            selectedIdx < results.review.length - 1 &&
                            setSelectedReviewOrder(results.review[selectedIdx + 1].order)
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 font-semibold whitespace-nowrap"
                        >
                          Next
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedReviewOrder(null)}
                          aria-label="Close question review"
                          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
                      {selectedItem.passageText && (
                        <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/40 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 leading-relaxed">
                          <MathText text={selectedItem.passageText} />
                        </div>
                      )}

                      <div className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
                        <MathText text={selectedItem.promptText} />
                      </div>

                      {selectedItem.choices && selectedItem.choices.length > 0 && (
                        <div className="grid gap-2">
                          {selectedItem.choices.map((c) => {
                            const isRight = !hideReviewAnswer && c.label === selectedItem.correctChoice;
                            const isPickedWrong =
                              !hideReviewAnswer &&
                              c.label === selectedItem.selectedChoice &&
                              !selectedItem.isCorrect;
                            return (
                              <div
                                key={c.label}
                                className={`rounded-xl border p-3 text-xs sm:text-sm flex items-start gap-3 ${
                                  isRight
                                    ? 'border-emerald-500 bg-emerald-50/70 dark:border-emerald-500/80 dark:bg-emerald-950/30'
                                    : isPickedWrong
                                    ? 'border-rose-500 bg-rose-50/70 dark:border-rose-500/80 dark:bg-rose-950/30'
                                    : 'border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                <span
                                  className={`h-6 w-6 rounded-md font-mono text-xs font-bold flex items-center justify-center shrink-0 border ${
                                    isRight
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : isPickedWrong
                                      ? 'bg-rose-600 border-rose-600 text-white'
                                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {c.label}
                                </span>
                                <div className="pt-0.5 flex-1">
                                  <MathText text={c.choiceText} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {hideReviewAnswer ? (
                        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-3">
                          <span>The answer is hidden.</span>
                          <button
                            type="button"
                            onClick={() => setHideReviewAnswer(false)}
                            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                          >
                            Show Answer
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 p-4">
                          <StepByStepExplanation
                            questionId={selectedItem.questionId}
                            questionCode={selectedItem.code}
                            hasDesmosGuide={selectedItem.hasDesmosGuide}
                            explanation={selectedItem.explanation}
                            explanationSteps={selectedItem.explanationSteps}
                            totalExplanationSteps={selectedItem.totalExplanationSteps}
                            explanationStepsLocked={selectedItem.explanationStepsLocked}
                            resetKey={`rush-review-${results.session.id}-${selectedItem.questionId}`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
        {editModalNode}
      </div>
    );
  }

  // Setup & Homepage View (matching Screenshot 2 structure + SATLY colors)
  const domainTopics =
    domainId === 'all'
      ? subjectMeta?.domains.flatMap((d) => d.topics) || []
      : subjectMeta?.domains.find((d) => d.id === domainId)?.topics || [];

  const rwCount = overview?.subjectCounts?.readingWriting ?? 0;
  const mathCount = overview?.subjectCounts?.math ?? 0;
  const inProgress = overview?.inProgressSessions || [];
  const recent = overview?.recentSessions || [];

  return (
    <div className="space-y-7 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Zap className="h-5 w-5 text-slate-500 dark:text-slate-400" />
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            FLASH
          </h1>
        </div>

        <button
          onClick={() => openConfigForSubject('mixed')}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <Zap className="h-3.5 w-3.5 text-amber-500" />
          <span>Mixed FLASH</span>
        </button>
      </div>

      {/* Info Callout Banner */}
      <div className="rounded-2xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 px-5 py-4 flex items-start gap-3.5">
        <div className="h-8 w-8 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
          <Zap className="h-4 w-4" />
        </div>
        <div>
          <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
            What is FLASH?
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            FLASH is timed practice to help you get faster. Pick a subject and how many questions. Beat the timer to earn up to 3 stars per question. If time runs out, you just keep going.
          </p>
        </div>
      </div>

      {(error || authError) && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error || authError}
        </div>
      )}

      {/* Two Subject Cards (Reading & Writing + Math) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-fuchsia-600 via-purple-600 to-indigo-700 text-white p-6 flex items-center justify-between gap-4 shadow-xs">
          <div className="flex-1 min-w-0 z-10 space-y-5">
            <div>
              <h2 className="text-lg font-display font-bold">Reading &amp; Writing</h2>
              <p className="text-xs text-purple-100/90 mt-0.5 tabular-nums">
                {rwCount} questions
              </p>
            </div>
            <button
              onClick={() => openConfigForSubject('reading-writing')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-purple-700 hover:bg-purple-50 text-xs font-semibold transition-colors"
            >
              <span>Start</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="w-28 sm:w-36 h-24 rounded-xl overflow-hidden bg-white/15 border border-white/20 shrink-0">
            <img
              src={rwIllustration}
              alt="Reading and Writing FLASH"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-sky-500 via-cyan-600 to-blue-700 text-white p-6 flex items-center justify-between gap-4 shadow-xs">
          <div className="flex-1 min-w-0 z-10 space-y-5">
            <div>
              <h2 className="text-lg font-display font-bold">Math</h2>
              <p className="text-xs text-sky-100/90 mt-0.5 tabular-nums">
                {mathCount} questions
              </p>
            </div>
            <button
              onClick={() => openConfigForSubject('math')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-blue-700 hover:bg-sky-50 text-xs font-semibold transition-colors"
            >
              <span>Start</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="w-28 sm:w-36 h-24 rounded-xl overflow-hidden bg-white/15 border border-white/20 shrink-0">
            <img
              src={mathIllustration}
              alt="Math FLASH"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* In Progress Section */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Clock className="h-4 w-4" />
          <h2 className="text-sm font-display font-semibold">Not finished</h2>
        </div>

        {inProgress.length > 0 ? (
          <div className="space-y-2.5">
            {inProgress.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Continue
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      · In progress · {formatRelativeTime(s.startedAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    <span>
                      {s.answeredCount}/{s.questionCount} answered
                    </span>
                    <span>·</span>
                    <span className="capitalize">
                      {s.subjectSlug.replace('-', ' & ')}
                      {s.topicCount > 0 ? ` (${s.topicCount} skills)` : ''} · ~{s.secondsPerQuestion}s avg target/Q
                    </span>
                  </div>
                </div>
                <button
                  disabled={starting}
                  onClick={() => resumeRushSession(s.id)}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 shrink-0 transition-colors"
                >
                  <span>Resume</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
            No unfinished sessions right now. Choose Reading &amp; Writing or Math above to start!
          </div>
        )}
      </section>

      {/* Recent Sessions Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <History className="h-4 w-4" />
            <h2 className="text-sm font-display font-semibold">Past sets</h2>
          </div>
          {overview?.bestAccuracyPct !== null && overview?.bestAccuracyPct !== undefined && (
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Best accuracy: {overview.bestAccuracyPct}%</span>
              {overview.avgSolvingTimeSec && (
                <span>Avg pace: {overview.avgSolvingTimeSec}s</span>
              )}
            </div>
          )}
        </div>

        {recent.length > 0 ? (
          <div className="space-y-2.5">
            {recent.map((s) => {
              const acc =
                s.totalAttempted > 0
                  ? Math.round((s.correctCount / s.totalAttempted) * 100)
                  : 0;
              return (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                        {s.questionCount} {s.questionCount === 1 ? 'question' : 'questions'}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        · {s.subjectSlug.replace('-', ' & ')} · {formatRelativeTime(s.completedAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Timer className="h-3.5 w-3.5 text-sky-500" />
                        {formatDurationShort(s.totalTimeMs)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5 text-purple-500" />
                        {s.correctCount}/{s.questionCount} ({acc}%)
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {s.starsEarned ?? 0}/{s.maxStars ?? s.questionCount * 3} ({s.avgStars ?? 0} avg)
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => openSavedResult(s.id)}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 shrink-0 transition-colors"
                  >
                    <span>Review</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Finish a FLASH set to see your speed and stars here.
          </div>
        )}
      </section>

      {/* FLASH Setup Configuration Modal */}
      {configOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="flash-setup-title"
        >
          <EscapeToClose onClose={() => setConfigOpen(false)} />
          <div className="modal-panel w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-amber-500" />
                <h2 id="flash-setup-title" className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Set up FLASH
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                aria-label="Close FLASH setup"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rush-subject" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Subject
                </label>
                <select
                  id="rush-subject"
                  value={subjectSlug}
                  onChange={(e) => setSubjectSlug(e.target.value as typeof subjectSlug)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="reading-writing">Reading &amp; Writing</option>
                  <option value="math">Math</option>
                  <option value="mixed">Mixed (Math + Reading &amp; Writing)</option>
                </select>
              </div>

              <div>
                <label htmlFor="rush-difficulty" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Difficulty
                </label>
                <select
                  id="rush-difficulty"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="mixed">Mixed</option>
                  {(['easy', 'medium', 'hard', 'boss'] as const)
                    .filter(
                      (d) =>
                        difficulty === d ||
                        !difficultyCounts ||
                        (difficultyCounts[subjectSlug]?.[d] ?? 0) > 0
                    )
                    .map((d) => (
                      <option key={d} value={d}>
                        {d.charAt(0).toUpperCase() + d.slice(1)}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {subjectMeta && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rush-area" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Area
                  </label>
                  <select
                    id="rush-area"
                    value={domainId}
                    onChange={(e) => {
                      setDomainId(e.target.value === 'all' ? 'all' : Number(e.target.value));
                      setSelectedTopicIds([]);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="all">All areas</option>
                    {subjectMeta.domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rush-topics" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Topics ({selectedTopicIds.length === 0 ? 'All' : `${selectedTopicIds.length} selected`})
                  </label>
                  <select
                    id="rush-topics"
                    value={selectedTopicIds[0] || 'all'}
                    onChange={(e) =>
                      setSelectedTopicIds(e.target.value === 'all' ? [] : [Number(e.target.value)])
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="all">All topics</option>
                    {domainTopics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                How many questions
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {[10, 20, 30].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setUseCustomCount(false);
                      setQuestionCount(n);
                    }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold border tabular-nums transition-colors ${
                      !useCustomCount && questionCount === n
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {n} Questions
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setUseCustomCount(true)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    useCustomCount
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Custom
                </button>
              </div>
              {useCustomCount && (
                <div className="mt-2.5 flex items-center gap-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Custom question count (1–50):</span>
                  <input
                    aria-label="Custom question count, 1 to 50"
                    type="number"
                    min={1}
                    max={50}
                    value={questionCount}
                    onChange={(e) =>
                      setQuestionCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                    }
                    className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                When to see answers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setFeedbackMode('instant')}
                  className={`text-left rounded-xl border p-3 transition-colors ${
                    feedbackMode === 'instant'
                      ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    <span>After each question</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    See right away if you got it right.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setFeedbackMode('end')}
                  className={`text-left rounded-xl border p-3 transition-colors ${
                    feedbackMode === 'end'
                      ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    <span>At the end</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Keep going and check all answers when you finish.
                  </p>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5">
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  Automatic Pace Target (3-Star Timer)
                </span>
                Each question is automatically timed using the <span className="font-semibold">real average student solving time</span>. If a question does not have student attempt data yet, it uses the <span className="font-semibold">expected Digital SAT time</span> for its subject and difficulty.
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                disabled={starting}
                onClick={() => startRush()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-sm font-semibold transition-colors"
              >
                <Play className="h-4 w-4" />
                <span>{starting ? 'Starting...' : 'Start FLASH'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
