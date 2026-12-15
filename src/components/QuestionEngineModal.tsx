import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  QUESTION_REPORT_DETAILS_MAX,
  QUESTION_REPORT_REASONS,
  type QuestionReportReason,
} from '../lib/questionReports.ts';
import { clearEngineSession, loadEngineSession, saveEngineSession } from '../lib/engineSession.ts';
import { QuestionDiagram } from './QuestionDiagram.tsx';
import { SprAnswerInput } from './SprAnswerInput.tsx';
import {
  formatAcceptedAnswers,
  isSprQuestionType,
  validateSprResponse,
} from '../lib/studentProducedResponse.ts';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  Lightbulb,
  Pencil,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { hasDesmosGuide } from '../lib/desmosGuide.ts';
import { isUpgradeRequiredError, useAuth } from '../context/AuthContext.tsx';
import { MathText } from './MathText.tsx';
import { StepByStepExplanation } from './StepByStepExplanation.tsx';
import {
  DesmosGuideModal,
  invalidateDesmosGuideCache,
  primeDesmosGuideCache,
} from './DesmosGuideModal.tsx';
import { AdminQuestionEditModal, type EditableAdminQuestion } from './AdminQuestionEditModal.tsx';
import { GraphingCalculatorPanel } from './GraphingCalculatorPanel.tsx';
import { MathReferenceSheet, ReferenceSheetButton } from './MathReferenceSheet.tsx';
import { DailyGoalBar } from './DailyGoalBar.tsx';
import { QuestionToolsBar } from './QuestionToolsBar.tsx';
import { QuestionNotesPanel } from './QuestionNotesPanel.tsx';
import {
  QuestionNavigatorPanel,
  type QuestionNavItem,
  type QuestionNavStatus,
  type QuestionOrderMode,
} from './QuestionNavigatorPanel.tsx';
import { useQuestionAnnotations } from '../hooks/useQuestionAnnotations.ts';
import type { HighlightColor } from '../types/annotations.ts';
import { passageLayout } from '../lib/questionLayout.ts';

type ChoiceLabel = 'A' | 'B' | 'C' | 'D';

export interface EngineChoice {
  label: ChoiceLabel;
  choiceText: string;
  wrongExplanation?: string | null;
}

export interface EngineQuestion {
  id: number;
  code: string;
  subjectId: number;
  subjectName: string;
  domainName: string;
  topicName: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'boss';
  passageText: string | null;
  promptText: string;
  diagramUrl: string | null;
  hasDesmosGuide?: boolean;
  desmosImageUrl?: string | null;
  desmosGuideText?: string | null;
  desmosGuideMediaUrl?: string | null;
  desmosGuideMediaType?: 'image' | 'video' | null;
  questionType?: string;
  isBookmarked: boolean;
  previousStatus?: 'correct' | 'solved_hint' | 'missed' | null;
  communityStats?: {
    avgTimeSec: number | null;
    avgAccuracyPct: number | null;
  };
  choices: EngineChoice[];
}

interface QuestionProgress {
  wrongHints: Partial<Record<ChoiceLabel, string>>;
  firstTryChoice: ChoiceLabel | null;
  firstTryCorrect: boolean | null;
  solved: boolean;
  revealed: boolean;
  correctChoice?: string;
  explanation?: string;
  explanationSteps?: string[];
  totalExplanationSteps?: number;
  explanationStepsLocked?: boolean;
}

interface SubmitResponse {
  questionId: number;
  selectedChoice: ChoiceLabel;
  isCorrect: boolean;
  hint: string | null;
  correctChoice?: string;
  explanation?: string;
  explanationSteps?: string[];
  totalExplanationSteps?: number;
  explanationStepsLocked?: boolean;
  choices?: EngineChoice[];
}

interface RevealResponse {
  questionId: number;
  correctChoice: string;
  explanation: string;
  explanationSteps?: string[];
  totalExplanationSteps?: number;
  explanationStepsLocked?: boolean;
  choices: EngineChoice[];
}

/**
 * Starts a practice session containing exactly the given questions (e.g. the
 * ones just missed). Uses "custom" mode with every filter neutral, so the
 * page's current filters or "last attempt" state can't drop the ids.
 */
export async function startRetrySession(
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>,
  questionIds: number[],
): Promise<{ sessionId: number; questions: EngineQuestion[] }> {
  const ids = questionIds.slice(0, 50);
  const res = await apiFetch<{ session: { id: number }; questions: EngineQuestion[] }>(
    '/api/question-bank/practice/start',
    {
      method: 'POST',
      body: JSON.stringify({
        mode: 'custom',
        questionIds: ids,
        quantity: ids.length,
        difficulty: 'all',
        completion: 'all',
        questionType: 'all',
        order: 'sequential',
      }),
    },
  );
  return { sessionId: res.session.id, questions: res.questions };
}

interface QuestionEngineModalProps {
  sessionId: number;
  title: string;
  questions: EngineQuestion[];
  onClose: () => void;
  /** Starts a new session with the given question ids. Throw (or reject) to show an error. */
  onRetryIncorrect: (questionIds: number[]) => void | Promise<void>;
  onSessionUpdated: () => void;
  /** When set, the session + current position survive a page refresh. */
  persistScope?: string;
}

export function QuestionEngineModal({
  sessionId,
  title,
  questions: initialQuestions,
  onClose: onCloseProp,
  onRetryIncorrect,
  onSessionUpdated,
  persistScope,
}: QuestionEngineModalProps) {
  const { apiFetch, refreshAccount, profile } = useAuth();
  const restored = useMemo(() => {
    if (!persistScope) return null;
    const p = loadEngineSession(persistScope);
    return p && p.sessionId === sessionId ? p : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onClose = useCallback(() => {
    clearEngineSession();
    onCloseProp();
  }, [onCloseProp]);
  const [questions, setQuestions] = useState<EngineQuestion[]>(
    (restored?.questions as EngineQuestion[]) ?? initialQuestions
  );
  const [currentIdx, setCurrentIdx] = useState(
    restored ? Math.min(restored.currentIdx, Math.max(restored.questions.length - 1, 0)) : 0
  );
  const [selectedChoice, setSelectedChoice] = useState<ChoiceLabel | null>(null);
  const [sprValue, setSprValue] = useState('');
  const [progressByQ, setProgressByQ] = useState<Record<number, QuestionProgress>>(
    () => (restored?.progressByQ as Record<number, QuestionProgress>) ?? {}
  );
  const [checking, setChecking] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summaryMode, setSummaryMode] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<QuestionReportReason | ''>('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSaved, setReportSaved] = useState(false);
  const reportCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [desmosOpen, setDesmosOpen] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [desmosGuideOpen, setDesmosGuideOpen] = useState(false);
  const [highlightMode, setHighlightMode] = useState(false);
  const [activeHighlightColor, setActiveHighlightColor] = useState<HighlightColor>('yellow');
  const [notesOpen, setNotesOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [navAnchor, setNavAnchor] = useState<'top' | 'bottom'>('top');
  const [orderMode, setOrderMode] = useState<QuestionOrderMode>(
    (restored?.orderMode as QuestionOrderMode) ?? 'original'
  );
  const [groupAnswered, setGroupAnswered] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);

  const handleAdminQuestionSaved = useCallback((updated: EditableAdminQuestion) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === updated.id
          ? {
              ...q,
              code: updated.code,
              subjectId: updated.subjectId,
              subjectName: updated.subjectName,
              domainName: updated.domainName,
              topicName: updated.topicName,
              difficulty: updated.difficulty,
              passageText: updated.passageText,
              promptText: updated.promptText,
              diagramUrl: updated.diagramUrl,
              hasDesmosGuide: hasDesmosGuide(updated),
              desmosImageUrl: updated.desmosImageUrl ?? updated.desmosGuideMediaUrl ?? null,
              desmosGuideText: updated.desmosGuideText ?? null,
              desmosGuideMediaUrl: updated.desmosGuideMediaUrl ?? updated.desmosImageUrl ?? null,
              desmosGuideMediaType: updated.desmosGuideMediaType ?? null,
              choices: updated.choices.map((c) => ({
                label: c.label,
                choiceText: c.choiceText,
                wrongExplanation: c.wrongExplanation,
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
    setProgressByQ((prev) => {
      const existing = prev[updated.id];
      if (!existing) return prev;
      const updatedWrongHints: Partial<Record<ChoiceLabel, string>> = {};
      for (const lbl of Object.keys(existing.wrongHints) as ChoiceLabel[]) {
        const matched = updated.choices.find((c) => c.label === lbl);
        updatedWrongHints[lbl] =
          matched?.wrongExplanation?.trim() ||
          existing.wrongHints[lbl] ||
          `Choice ${lbl} is not quite right. Re-read what the question asks and try another option.`;
      }
      return {
        ...prev,
        [updated.id]: {
          ...existing,
          wrongHints: updatedWrongHints,
          correctChoice: existing.correctChoice ? updated.correctChoice : undefined,
          explanation:
            existing.solved || existing.revealed ? updated.explanation : existing.explanation,
          explanationSteps:
            existing.solved || existing.revealed ? undefined : existing.explanationSteps,
          totalExplanationSteps:
            existing.solved || existing.revealed ? undefined : existing.totalExplanationSteps,
          explanationStepsLocked:
            existing.solved || existing.revealed ? false : existing.explanationStepsLocked,
        },
      };
    });
    setEditingQuestionId(null);
  }, []);

  const origNumberById = useMemo(
    () => new Map(initialQuestions.map((q, idx) => [q.id, idx + 1])),
    [initialQuestions]
  );

  const previousStatusById = useMemo(
    () => new Map(initialQuestions.map((q) => [q.id, q.previousStatus ?? null])),
    [initialQuestions]
  );

  const getQuestionStatus = useCallback(
    (qId: number): QuestionNavStatus => {
      const prog = progressByQ[qId];
      if (prog) {
        if (prog.solved) {
          return prog.firstTryCorrect ? 'correct' : 'solved_hint';
        }
        if (prog.revealed) return 'missed';
        if (Object.keys(prog.wrongHints).length > 0) return 'in_progress';
      }
      const prev = previousStatusById.get(qId);
      if (prev) return prev;
      return 'unanswered';
    },
    [previousStatusById, progressByQ]
  );

  const handleChangeOrder = useCallback(
    (nextMode: QuestionOrderMode) => {
      const activeId = questions[currentIdx]?.id;
      const diffRank: Record<'easy' | 'medium' | 'hard' | 'boss', number> = {
        easy: 0,
        medium: 1,
        hard: 2,
        boss: 3,
      };

      const reordered = [...questions].sort((a, b) => {
        const origA = origNumberById.get(a.id) ?? 0;
        const origB = origNumberById.get(b.id) ?? 0;

        if (nextMode === 'original') {
          return origA - origB;
        }
        if (nextMode === 'difficulty') {
          const dDiff = diffRank[a.difficulty] - diffRank[b.difficulty];
          return dDiff !== 0 ? dDiff : origA - origB;
        }
        // unanswered first
        const stA = getQuestionStatus(a.id);
        const stB = getQuestionStatus(b.id);
        const doneA = stA === 'correct' || stA === 'solved_hint' || stA === 'missed' ? 1 : 0;
        const doneB = stB === 'correct' || stB === 'solved_hint' || stB === 'missed' ? 1 : 0;
        return doneA !== doneB ? doneA - doneB : origA - origB;
      });

      setOrderMode(nextMode);
      setQuestions(reordered);
      if (activeId !== undefined) {
        const nextIdx = reordered.findIndex((q) => q.id === activeId);
        if (nextIdx !== -1) setCurrentIdx(nextIdx);
      }
    },
    [currentIdx, getQuestionStatus, origNumberById, questions]
  );

  const navigatorItems: QuestionNavItem[] = useMemo(
    () =>
      questions.map((question, index) => ({
        question,
        index,
        originalNumber: origNumberById.get(question.id) ?? index + 1,
        status: getQuestionStatus(question.id),
      })),
    [getQuestionStatus, origNumberById, questions]
  );

  const {
    annotationsByQ,
    saveStateByQ,
    addHighlight,
    recolorHighlight,
    removeHighlight,
    clearHighlights,
    updateNoteText,
    flushSave,
  } = useQuestionAnnotations(questions.map((q) => q.id));

  const qStartTimeRef = useRef<number>(Date.now());
  const currentQ = questions[currentIdx];
  const currentProgress: QuestionProgress = (currentQ && progressByQ[currentQ.id]) || {
    wrongHints: {},
    firstTryChoice: null,
    firstTryCorrect: null,
    solved: false,
    revealed: false,
  };
  const isQuestionFinished = currentProgress.solved || currentProgress.revealed;
  const qLayout = passageLayout({
    isMath: currentQ?.subjectName === 'Math',
    passageText: currentQ?.passageText,
  });
  const wrongTryCount = Object.keys(currentProgress.wrongHints).length;

  const currentAnnotation = currentQ
    ? annotationsByQ[currentQ.id] || { highlights: [], noteText: '' }
    : { highlights: [], noteText: '' };

  useEffect(() => {
    if (!persistScope) return;
    if (summaryMode) {
      clearEngineSession();
      return;
    }
    saveEngineSession({
      scope: persistScope,
      sessionId,
      title,
      questions,
      currentIdx,
      progressByQ,
      orderMode,
    });
  }, [persistScope, summaryMode, sessionId, title, questions, currentIdx, progressByQ, orderMode]);

  useEffect(() => {
    qStartTimeRef.current = Date.now();
    setSelectedChoice(null);
    setSprValue('');
    setErrorMsg(null);
    setReportOpen(false);
    setReportSaved(false);
    if (reportCloseTimer.current) {
      clearTimeout(reportCloseTimer.current);
      reportCloseTimer.current = null;
    }
    setDesmosGuideOpen(false);
  }, [currentIdx]);

  const handleCheckChoice = useCallback(
    async (choiceToCheck?: ChoiceLabel) => {
      const targetChoice = choiceToCheck ?? selectedChoice;
      if (!currentQ || !targetChoice || isQuestionFinished || checking) return;
      if (currentProgress.wrongHints[targetChoice]) return;

      setChecking(true);
      setErrorMsg(null);
      try {
        const elapsed = Math.max(500, Date.now() - qStartTimeRef.current);
        const res = await apiFetch<SubmitResponse>(
          `/api/question-bank/practice/${sessionId}/submit`,
          {
            method: 'POST',
            body: JSON.stringify({
              questionId: currentQ.id,
              selectedChoice: targetChoice,
              timeSpentMs: elapsed,
            }),
          }
        );

        setProgressByQ((prev) => {
          const existing: QuestionProgress = prev[currentQ.id] || {
            wrongHints: {},
            firstTryChoice: null,
            firstTryCorrect: null,
            solved: false,
            revealed: false,
          };

          const isFirstTry = existing.firstTryChoice === null;

          if (res.isCorrect) {
            return {
              ...prev,
              [currentQ.id]: {
                ...existing,
                firstTryChoice: isFirstTry ? targetChoice : existing.firstTryChoice,
                firstTryCorrect: isFirstTry ? true : existing.firstTryCorrect,
                solved: true,
                correctChoice: res.correctChoice ?? targetChoice,
                explanation: res.explanation ?? '',
                explanationSteps: res.explanationSteps,
                totalExplanationSteps: res.totalExplanationSteps,
                explanationStepsLocked: res.explanationStepsLocked,
              },
            };
          }

          return {
            ...prev,
            [currentQ.id]: {
              ...existing,
              firstTryChoice: isFirstTry ? targetChoice : existing.firstTryChoice,
              firstTryCorrect: isFirstTry ? false : existing.firstTryCorrect,
              wrongHints: {
                ...existing.wrongHints,
                [targetChoice]:
                  res.hint ||
                  (isSprQuestionType(currentQ.questionType)
                    ? 'Check your work and the required form (integer, simplified fraction, or decimal), then try again.'
                    : `Choice ${targetChoice} is not quite right. Re-read what the question asks and try another option.`),
              },
            },
          };
        });

        if (!res.isCorrect) {
          setSelectedChoice(null);
        }
        refreshAccount();
      } catch (err) {
        if (!isUpgradeRequiredError(err)) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to check answer');
        }
      } finally {
        setChecking(false);
      }
    },
    [
      apiFetch,
      checking,
      currentProgress.wrongHints,
      currentQ,
      isQuestionFinished,
      refreshAccount,
      selectedChoice,
      sessionId,
    ]
  );

  const handleRevealAnswer = useCallback(async () => {
    if (!currentQ || isQuestionFinished || revealing) return;
    setRevealing(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<RevealResponse>(
        `/api/question-bank/practice/${sessionId}/reveal`,
        {
          method: 'POST',
          body: JSON.stringify({ questionId: currentQ.id }),
        }
      );
      setProgressByQ((prev) => {
        const existing: QuestionProgress = prev[currentQ.id] || {
          wrongHints: {},
          firstTryChoice: null,
          firstTryCorrect: null,
          solved: false,
          revealed: false,
        };
        return {
          ...prev,
          [currentQ.id]: {
            ...existing,
            revealed: true,
            correctChoice: res.correctChoice,
            explanation: res.explanation,
            explanationSteps: res.explanationSteps,
            totalExplanationSteps: res.totalExplanationSteps,
            explanationStepsLocked: res.explanationStepsLocked,
          },
        };
      });
      setSelectedChoice(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reveal answer');
    } finally {
      setRevealing(false);
    }
  }, [apiFetch, currentQ, isQuestionFinished, revealing, sessionId]);

  const handleNext = useCallback(async () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
    } else {
      try {
        await apiFetch(`/api/question-bank/practice/${sessionId}/complete`, {
          method: 'POST',
        });
        onSessionUpdated();
      } catch {
        // ignore completion error and still show summary
      }
      setSummaryMode(true);
    }
  }, [apiFetch, currentIdx, onSessionUpdated, questions.length, sessionId]);

  const toggleBookmark = useCallback(async () => {
    if (!currentQ) return;
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(
        `/api/question-bank/bookmarks/${currentQ.id}`,
        { method: 'POST' }
      );
      setQuestions((prev) =>
        prev.map((q) => (q.id === currentQ.id ? { ...q, isBookmarked: res.bookmarked } : q))
      );
      refreshAccount();
    } catch (err) {
      if (!isUpgradeRequiredError(err)) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not update bookmark');
      }
    }
  }, [apiFetch, currentQ, refreshAccount]);

  const [reportSending, setReportSending] = useState(false);
  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQ || !reportReason || reportSending) return;
    setReportSending(true);
    try {
      await apiFetch(`/api/question-bank/report/${currentQ.id}`, {
        method: 'POST',
        body: JSON.stringify({ reason: reportReason, details: reportDetails.trim() || undefined }),
      });
      setReportSaved(true);
      setReportDetails('');
      setReportReason('');
      if (reportCloseTimer.current) clearTimeout(reportCloseTimer.current);
      reportCloseTimer.current = setTimeout(() => {
        setReportOpen(false);
        setReportSaved(false);
      }, 1800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setReportSending(false);
    }
  };

  // Keyboard shortcuts (A/B/C/D, Enter, B, H, N, C)
  useEffect(() => {
    if (summaryMode || reportOpen || editingQuestionId !== null || desmosGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toUpperCase();
      if (
        !isQuestionFinished &&
        !isSprQuestionType(currentQ?.questionType) &&
        (key === 'A' || key === 'B' || key === 'C' || key === 'D')
      ) {
        if (!currentProgress.wrongHints[key]) {
          setSelectedChoice(key);
        }
      } else if (e.key === 'Enter') {
        if (!isQuestionFinished && selectedChoice) {
          e.preventDefault();
          handleCheckChoice(selectedChoice);
        } else if (isQuestionFinished) {
          e.preventDefault();
          handleNext();
        }
      } else if (key === 'B') {
        toggleBookmark();
      } else if (key === 'H' && currentQ?.subjectName !== 'Math') {
        setHighlightMode((h) => !h);
      } else if (key === 'N' && currentQ?.subjectName !== 'Math') {
        setNotesOpen((n) => !n);
      } else if (key === 'G') {
        setNavOpen((v) => !v);
      } else if (e.key === 'Escape' && navOpen) {
        setNavOpen(false);
      } else if (key === 'C' && currentQ?.subjectName === 'Math') {
        setDesmosOpen((o) => !o);
      } else if (key === 'R' && currentQ?.subjectName === 'Math') {
        setReferenceOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentProgress.wrongHints,
    currentQ?.subjectName,
    editingQuestionId,
    handleCheckChoice,
    handleNext,
    isQuestionFinished,
    navOpen,
    reportOpen,
    desmosGuideOpen,
    selectedChoice,
    summaryMode,
    toggleBookmark,
  ]);

  if (summaryMode) {
    const answeredList = questions.filter((q) => {
      const p = progressByQ[q.id];
      return p && p.firstTryChoice !== null;
    });
    const firstTryCorrectCount = answeredList.filter(
      (q) => progressByQ[q.id]?.firstTryCorrect === true
    ).length;
    const incorrectIds = answeredList
      .filter((q) => progressByQ[q.id]?.firstTryCorrect === false)
      .map((q) => q.id);
    const accuracyPct =
      answeredList.length > 0
        ? Math.round((firstTryCorrectCount / answeredList.length) * 100)
        : 0;

    return (
      <div
        className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        role="dialog"
        aria-modal="true"
        aria-label="Practice results"
      >
        <div className="flex items-center justify-between px-5 sm:px-8 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <button
            onClick={() => {
              onSessionUpdated();
              onClose();
            }}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            How it went
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-8">
          <div className="w-full max-w-4xl mx-auto">
            <div className="mb-6">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                All done!
              </p>
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                {title}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-4 mb-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Answered</div>
                <div className="text-2xl font-display font-bold tabular-nums mt-1">
                  {answeredList.length}/{questions.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Right first time</div>
                <div className="text-2xl font-display font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                  {firstTryCorrectCount}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Accuracy</div>
                <div className="text-2xl font-display font-bold tabular-nums mt-1">
                  {accuracyPct}%
                </div>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl mb-6">
              {questions.map((q, idx) => {
                const prog = progressByQ[q.id];
                const attempted = prog && prog.firstTryChoice !== null;
                return (
                  <div key={q.id} className="flex items-center justify-between px-4 py-3 text-sm">
                    <div className="min-w-0 pr-4">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">#{idx + 1}</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {q.topicName}
                      </span>
                      <span
                        className={`text-xs ml-2 font-semibold capitalize ${
                          q.difficulty === 'boss'
                            ? 'text-blue-600 dark:text-blue-400'
                            : q.difficulty === 'hard'
                              ? 'text-rose-600 dark:text-rose-400'
                              : q.difficulty === 'medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        · {q.difficulty}
                      </span>
                    </div>
                    {attempted ? (
                      prog.firstTryCorrect ? (
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="h-4 w-4" /> Correct
                        </span>
                      ) : prog.solved ? (
                        <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 shrink-0">
                          <Lightbulb className="h-4 w-4" /> Right after a hint
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1 shrink-0">
                          <XCircle className="h-4 w-4" /> Missed
                          {prog.correctChoice ? ` (Ans ${prog.correctChoice})` : ''}
                        </span>
                      )
                    ) : (
                      <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">Skipped</span>
                    )}
                  </div>
                );
              })}
            </div>

            {retryError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300"
              >
                {retryError}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {incorrectIds.length > 0 && (
                <button
                  disabled={retrying}
                  onClick={async () => {
                    setRetrying(true);
                    setRetryError(null);
                    try {
                      await onRetryIncorrect(incorrectIds);
                    } catch (err) {
                      setRetryError(
                        err instanceof Error ? err.message : 'Could not start a retry session.'
                      );
                    } finally {
                      setRetrying(false);
                    }
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 disabled:cursor-wait"
                >
                  <RotateCcw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
                  <span>{retrying ? 'Starting…' : `Retry Missed (${incorrectIds.length})`}</span>
                </button>
              )}
              <button
                onClick={() => {
                  onSessionUpdated();
                  onClose();
                }}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentQ) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="Practice questions"
    >
      {/* Full-Screen Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 sm:px-8 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        {/* Left: exit + question counter + meta. Wraps under the tools instead of overlapping them. */}
        <div className="flex items-center gap-3 min-w-0 flex-1 basis-[18rem]">
          <button
            onClick={() => {
              onSessionUpdated();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Stop</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (navOpen && navAnchor === 'top') {
                setNavOpen(false);
              } else {
                setNavAnchor('top');
                setNavOpen(true);
              }
            }}
            title="Open question order & navigator (G)"
            className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold px-2.5 py-1.5 rounded-lg border tabular-nums shrink-0 transition-colors ${
              navOpen && navAnchor === 'top'
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-blue-200/80 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/70'
            }`}
          >
            <span>
              Question {currentIdx + 1} of {questions.length}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                navOpen && navAnchor === 'top' ? 'rotate-180' : ''
              }`}
            />
          </button>
          {/* The topic shortens with "…" on narrow screens; the level always stays in view. */}
          <span className="min-w-0 flex-1 flex items-baseline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <span className="truncate">
              {currentQ.subjectName} · {currentQ.topicName}
            </span>
            <span className="shrink-0">&nbsp;·&nbsp;</span>
            <span
              className={`shrink-0 capitalize font-semibold ${
                currentQ.difficulty === 'boss'
                  ? 'text-blue-600 dark:text-blue-400'
                  : currentQ.difficulty === 'hard'
                    ? 'text-rose-600 dark:text-rose-400'
                    : currentQ.difficulty === 'medium'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {currentQ.difficulty}
            </span>
            {currentQ.communityStats && currentQ.communityStats.avgAccuracyPct !== null && (
              <span className="hidden md:inline text-slate-500 dark:text-slate-400 tabular-nums">
                {' '}
                · Students Avg:{' '}
                {currentQ.communityStats.avgTimeSec !== null
                  ? `${currentQ.communityStats.avgTimeSec}s`
                  : '—'}{' '}
                · {currentQ.communityStats.avgAccuracyPct}% acc
              </span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 ml-auto max-w-full">
          {currentQ.subjectName !== 'Math' && (
            <QuestionToolsBar
              highlightMode={highlightMode}
              onToggleHighlightMode={() => setHighlightMode((h) => !h)}
              activeColor={activeHighlightColor}
              onSelectColor={setActiveHighlightColor}
              highlightCount={currentAnnotation.highlights.length}
              onClearHighlights={() => clearHighlights(currentQ.id)}
              notesOpen={notesOpen}
              onToggleNotes={() => setNotesOpen((n) => !n)}
              hasNote={currentAnnotation.noteText.trim().length > 0}
              compact
            />
          )}
          {currentQ.subjectName === 'Math' && (
            <button
              onClick={() => setDesmosOpen((o) => !o)}
              title="Open graphing calculator (C)"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                desmosOpen
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Calculator className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Calculator</span>
            </button>
          )}
          {currentQ.subjectName === 'Math' && (
            <ReferenceSheetButton shortcut="R" active={referenceOpen} onClick={() => setReferenceOpen((o) => !o)} />
          )}
          <MathReferenceSheet isOpen={referenceOpen} onClose={() => setReferenceOpen(false)} />
          <button
            onClick={toggleBookmark}
            title="Bookmark question (B)"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              currentQ.isBookmarked
                ? 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${currentQ.isBookmarked ? 'fill-current' : ''}`} />
            <span>{currentQ.isBookmarked ? 'Saved' : 'Save'}</span>
          </button>
          {profile?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setEditingQuestionId(currentQ.id)}
              title="Edit question in Admin Editor"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap shrink-0 transition-colors"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setReportOpen((o) => !o)}
            title="Report a problem with this question"
            aria-expanded={reportOpen}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Flag className="h-3.5 w-3.5" />
            <span>Report</span>
          </button>
          {hasDesmosGuide(currentQ) && (
            <button
              type="button"
              onClick={() => setDesmosGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white border border-violet-500 shadow-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Show how to solve with Desmos</span>
            </button>
          )}
        </div>
      </div>

      <DailyGoalBar variant="compact" />

      {/* Report Inline Panel */}
      {reportOpen && (
        <form
          onSubmit={submitReport}
          className="px-5 py-3 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 flex flex-wrap items-center gap-3 text-xs"
        >
          {reportSaved ? (
            <span role="status" className="font-semibold text-emerald-700 dark:text-emerald-300">
              Thanks! Our team will check {currentQ.code}.
            </span>
          ) : (
            <>
              <label htmlFor="report-reason" className="font-semibold text-amber-900 dark:text-amber-200">
                What&apos;s wrong with {currentQ.code}?
              </label>
              <select
                id="report-reason"
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as QuestionReportReason | '')}
                className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              >
                <option value="" disabled>
                  What’s wrong?
                </option>
                {QUESTION_REPORT_REASONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Details (optional)"
                placeholder="Details (optional), e.g. which answer you think is right"
                maxLength={QUESTION_REPORT_DETAILS_MAX}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={!reportReason || reportSending}
                className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold disabled:opacity-50"
              >
                {reportSending ? 'Sending…' : 'Send report'}
              </button>
            </>
          )}
        </form>
      )}

      {/* Split Workspace: Docked Left Calculator + Right Question Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {currentQ.subjectName === 'Math' && (
          <GraphingCalculatorPanel
            isOpen={desmosOpen}
            onClose={() => setDesmosOpen(false)}
            className="w-full lg:w-[46%] xl:w-[44%] h-[380px] lg:h-auto lg:self-stretch shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800"
          />
        )}

        <div className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-10 py-6 sm:py-8">
          {errorMsg && (
            <div className="mb-4 max-w-4xl mx-auto rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {notesOpen && currentQ.subjectName !== 'Math' && (
            <div
              className={`mb-5 ${
                qLayout === 'split' ? 'max-w-6xl mx-auto' : 'max-w-3xl mx-auto'
              }`}
            >
              <QuestionNotesPanel
                noteText={currentAnnotation.noteText}
                onChangeNote={(val) => updateNoteText(currentQ.id, val)}
                onBlurNote={() => flushSave(currentQ.id)}
                onClose={() => setNotesOpen(false)}
                saveState={saveStateByQ[currentQ.id] || 'idle'}
                signedIn={Boolean(profile)}
                questionCode={currentQ.code}
              />
            </div>
          )}

          <div
            className={`grid gap-6 ${
              qLayout === 'split'
                ? 'max-w-6xl mx-auto lg:grid-cols-2 lg:gap-10'
                : 'max-w-3xl mx-auto'
            }`}
          >
            {qLayout === 'split' && currentQ.passageText && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
                <MathText
                  text={currentQ.passageText}
                  highlights={currentQ.subjectName === 'Math' ? [] : currentAnnotation.highlights.filter((h) => h.target === 'passage')}
                  highlightMode={highlightMode}
                  activeColor={activeHighlightColor}
                  onAddHighlight={currentQ.subjectName === 'Math' ? undefined : (start, end, color, txt) =>
                    addHighlight(currentQ.id, 'passage', start, end, color, txt)
                  }
                  onRecolorHighlight={(hId, color) => recolorHighlight(currentQ.id, hId, color)}
                  onRemoveHighlight={(hId) => removeHighlight(currentQ.id, hId)}
                />
              </div>
            )}

            <div>
              {qLayout === 'inline' && currentQ.passageText && (
                <div className="text-base leading-relaxed text-slate-900 dark:text-slate-100 mb-4">
                  <MathText text={currentQ.passageText} />
                </div>
              )}
              {currentQ.diagramUrl && <QuestionDiagram url={currentQ.diagramUrl} className="mb-4" />}

              <div className="text-base font-medium leading-relaxed text-slate-900 dark:text-slate-100 mb-5">
                <MathText
                  text={currentQ.promptText}
                  highlights={currentQ.subjectName === 'Math' ? [] : currentAnnotation.highlights.filter((h) => h.target === 'prompt')}
                  highlightMode={highlightMode}
                  activeColor={activeHighlightColor}
                  onAddHighlight={currentQ.subjectName === 'Math' ? undefined : (start, end, color, txt) =>
                    addHighlight(currentQ.id, 'prompt', start, end, color, txt)
                  }
                  onRecolorHighlight={(hId, color) => recolorHighlight(currentQ.id, hId, color)}
                  onRemoveHighlight={(hId) => removeHighlight(currentQ.id, hId)}
                />
              </div>

              {isSprQuestionType(currentQ.questionType) && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  {isQuestionFinished ? (
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      <Check className="h-4 w-4" />
                      Correct answer: {formatAcceptedAnswers(currentProgress.correctChoice)}
                    </div>
                  ) : (
                    <SprAnswerInput
                      value={sprValue}
                      disabled={checking}
                      onChange={(v) => {
                        setSprValue(v);
                        setSelectedChoice(
                          validateSprResponse(v).ok ? (v as unknown as ChoiceLabel) : null
                        );
                      }}
                      onSubmit={() => handleCheckChoice(sprValue.trim() as unknown as ChoiceLabel)}
                      status={null}
                    />
                  )}
                  {Object.entries(currentProgress.wrongHints).map(([resp, hint]) => (
                    <div
                      key={resp}
                      className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 px-3.5 py-2.5 space-y-1 text-xs"
                    >
                      <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-200">
                        <X className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-mono font-bold">{resp}</span>
                        <span>is not correct</span>
                      </div>
                      {hint && (
                        <div className="flex items-start gap-2 text-slate-700 dark:text-slate-300 leading-relaxed pl-0.5">
                          <Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 mr-1">
                              Hint:
                            </span>
                            <MathText text={hint} />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2.5">
                {(isSprQuestionType(currentQ.questionType) ? [] : currentQ.choices).map((choice) => {
                  const wrongHint = currentProgress.wrongHints[choice.label];
                  const isCheckedWrong = Boolean(wrongHint);
                  const isCorrectChoice =
                    isQuestionFinished && currentProgress.correctChoice === choice.label;
                  const isSelected = !isQuestionFinished && selectedChoice === choice.label;
                  const isClickable = !isQuestionFinished && !isCheckedWrong;

                  let rowClass =
                    'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';
                  if (isCorrectChoice) {
                    rowClass =
                      'border-emerald-500 bg-emerald-50/75 dark:border-emerald-500 dark:bg-emerald-950/30';
                  } else if (isCheckedWrong) {
                    rowClass =
                      'border-red-500/60 dark:border-red-500/60 bg-red-50/60 dark:bg-red-950/20';
                  } else if (isSelected) {
                    rowClass =
                      'border-blue-600 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/35';
                  } else if (isClickable) {
                    rowClass += ' hover:border-blue-400 dark:hover:border-blue-400';
                  }

                  return (
                    <div
                      key={choice.label}
                      className={`rounded-xl border transition-colors has-[.choice-btn:focus-visible]:ring-2 has-[.choice-btn:focus-visible]:ring-blue-600/40 ${rowClass}`}
                    >
                      <div className="flex items-stretch">
                        <button
                          type="button"
                          disabled={!isClickable}
                          aria-pressed={isClickable ? isSelected : undefined}
                          onClick={() => isClickable && setSelectedChoice(choice.label)}
                          className={`choice-btn flex-1 min-w-0 flex items-start gap-3 text-left p-3.5 rounded-xl ${
                            isClickable ? 'cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-mono font-bold border ${
                              isCorrectChoice
                                ? 'bg-emerald-500 text-white border-emerald-500'
                                : isCheckedWrong
                                ? 'bg-red-500 text-white border-red-500'
                                : isSelected
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {isCorrectChoice ? (
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                            ) : isCheckedWrong ? (
                              <X className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                            ) : (
                              choice.label
                            )}
                          </span>
                          {/* The letter is swapped for an icon once checked; screen readers still hear both. */}
                          {(isCorrectChoice || isCheckedWrong) && (
                            <span className="sr-only">
                              {`Choice ${choice.label}, ${isCorrectChoice ? 'correct answer' : 'wrong answer'}: `}
                            </span>
                          )}

                          <div className="flex-1 min-w-0 pt-0.5">
                            <div
                              className={`text-sm ${
                                isCheckedWrong
                                  ? 'text-slate-600 dark:text-slate-400'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <MathText text={choice.choiceText} />
                            </div>
                          </div>
                        </button>

                        {isSelected && (
                          <button
                            type="button"
                            disabled={checking}
                            onClick={() => handleCheckChoice(choice.label)}
                            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start m-3.5 ml-0"
                          >
                            {checking ? 'Checking...' : 'Check'}
                          </button>
                        )}
                      </div>

                      {wrongHint && (
                        <div className="px-3.5 pb-3 pt-0.5 pl-[3.125rem] flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          <Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-semibold text-slate-700 dark:text-slate-200 mr-1">
                              Hint:
                            </span>
                            <MathText text={wrongHint} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Subtle status / reveal prompt after wrong check (never spoils answer) */}
              {!isQuestionFinished && wrongTryCount > 0 && (
                <div className="mt-3.5 flex items-center justify-between gap-3 px-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {isSprQuestionType(currentQ.questionType)
                      ? 'Not quite — try another answer.'
                      : 'Not quite — try another choice.'}
                  </span>
                  <button
                    type="button"
                    disabled={revealing}
                    onClick={handleRevealAnswer}
                    className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline underline-offset-2 whitespace-nowrap"
                  >
                    {revealing ? 'Loading...' : 'Reveal answer'}
                  </button>
                </div>
              )}

              {/* Full Explanation (shown only when user finds the right choice or clicks Reveal answer) */}
              {isQuestionFinished && currentProgress.explanation && (
                <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold mb-1.5">
                    {currentProgress.solved ? (
                      <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        {(() => {
                          const displayAnswer = isSprQuestionType(currentQ.questionType)
                            ? formatAcceptedAnswers(currentProgress.correctChoice)
                            : currentProgress.correctChoice;
                          return wrongTryCount === 0
                            ? `Correct (${displayAnswer})`
                            : `Correct (${displayAnswer}) — solved after ${wrongTryCount} ${
                                wrongTryCount === 1 ? 'hint' : 'hints'
                              }`;
                        })()}
                      </span>
                    ) : (
                      <span className="text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        Answer:{' '}
                        {isSprQuestionType(currentQ.questionType)
                          ? formatAcceptedAnswers(currentProgress.correctChoice)
                          : currentProgress.correctChoice}
                      </span>
                    )}
                  </div>
                  <StepByStepExplanation
                    questionId={currentQ.id}
                    explanation={currentProgress.explanation}
                    explanationSteps={currentProgress.explanationSteps}
                    totalExplanationSteps={currentProgress.totalExplanationSteps}
                    explanationStepsLocked={currentProgress.explanationStepsLocked}
                    resetKey={`${sessionId}-${currentQ.id}`}
                  />
                  <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Code: {currentQ.code}</span>
                    {profile?.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => setEditingQuestionId(currentQ.id)}
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit Question</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Footer Controls */}
      <div className="flex items-center justify-between gap-3 px-5 sm:px-8 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (navOpen && navAnchor === 'bottom') {
                setNavOpen(false);
              } else {
                setNavAnchor('bottom');
                setNavOpen(true);
              }
            }}
            title="Open question order & navigator (G)"
            className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold px-3 py-1.5 rounded-lg border tabular-nums shrink-0 transition-colors ${
              navOpen && navAnchor === 'bottom'
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>
              {currentIdx + 1} of {questions.length}
            </span>
            <ChevronUp
              className={`h-3.5 w-3.5 transition-transform ${
                navOpen && navAnchor === 'bottom' ? 'rotate-180' : ''
              }`}
            />
          </button>
          <div className="text-xs text-slate-500 dark:text-slate-400 hidden lg:block truncate">
            Shortcuts: A–D select · Enter check/next · B save · H highlight · N notes · G navigator
            {currentQ.subjectName === 'Math' ? ' · C calculator' : ''}
          </div>
        </div>
        <div className="flex items-center gap-2.5 ml-auto shrink-0">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            aria-label="Previous question"
            className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {/* Phones show the arrow only, so "Next Question" never runs into the question counter. */}
            <span className="hidden sm:inline">Previous</span>
          </button>
          {isQuestionFinished ? (
            <button
              onClick={handleNext}
              className="flex items-center gap-2 px-4 sm:px-5 py-2 rounded-lg whitespace-nowrap bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-white text-sm font-semibold transition-colors"
            >
              <span>
                {currentIdx + 1 < questions.length ? 'Next Question' : 'View Session Summary'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              onClick={handleNext}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span>{currentIdx + 1 < questions.length ? 'Skip' : 'Finish'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {navOpen && (
        <QuestionNavigatorPanel
          items={navigatorItems}
          currentQuestionId={currentQ.id}
          orderMode={orderMode}
          groupAnswered={groupAnswered}
          anchor={navAnchor}
          onChangeOrder={handleChangeOrder}
          onToggleGroupAnswered={() => setGroupAnswered((g) => !g)}
          onSelectQuestion={(qId) => {
            const targetIdx = questions.findIndex((q) => q.id === qId);
            if (targetIdx !== -1) setCurrentIdx(targetIdx);
            setNavOpen(false);
          }}
          onClose={() => setNavOpen(false)}
        />
      )}

      {hasDesmosGuide(currentQ) && (
        <DesmosGuideModal
          isOpen={desmosGuideOpen}
          questionId={currentQ.id}
          questionCode={currentQ.code}
          onClose={() => setDesmosGuideOpen(false)}
          canOpenCalculator={currentQ.subjectName === 'Math' && !desmosOpen}
          onOpenCalculator={() => setDesmosOpen(true)}
        />
      )}

      {profile?.role === 'admin' && editingQuestionId !== null && (
        <AdminQuestionEditModal
          questionId={editingQuestionId}
          onClose={() => setEditingQuestionId(null)}
          onSaved={handleAdminQuestionSaved}
        />
      )}
    </div>
  );
}
