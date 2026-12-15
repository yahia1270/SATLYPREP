import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  ClipboardCheck,
  Download,
  Layers,
  MoreVertical,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { isUpgradeRequiredError, peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { EngineQuestion, QuestionEngineModal, startRetrySession } from '../components/QuestionEngineModal.tsx';
import { restoreActiveSession } from '../lib/engineSession.ts';
import { GraphingCalculatorPanel } from '../components/GraphingCalculatorPanel.tsx';
import { MathReferenceSheet, ReferenceSheetButton } from '../components/MathReferenceSheet.tsx';
import { DailyGoalBar } from '../components/DailyGoalBar.tsx';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';

interface TopicItem {
  id: number;
  slug: string;
  name: string;
  description: string;
  domainId: number;
  totalQuestions: number;
  filteredAvailableCount: number;
  uniqueSolved: number;
  completionPct: number;
  attempts: number;
  accuracyPct: number | null;
  difficultyDistribution: { easy: number; medium: number; hard: number; boss: number };
}

interface DomainItem {
  id: number;
  slug: string;
  name: string;
  description: string;
  topics: TopicItem[];
}

interface SubjectBankPayload {
  subject: { id: number; slug: string; name: string; description: string };
  totalQuestions: number;
  filteredAvailableCount: number;
  uniqueSolved: number;
  completionPct: number;
  domains: DomainItem[];
  filterOptionCounts?: {
    difficulty: { easy: number; medium: number; hard: number; boss: number };
    questionType: { multiple_choice: number; student_produced_response: number };
  };
}

interface SubjectBankPageProps {
  subjectSlug: 'reading-writing' | 'math';
  onNavigate: (route: NavRoute) => void;
  /**
   * Admin Review Bank: the same Question Bank experience, but the pool is questions still
   * Waiting for Approval, so admins can check them by solving before approving.
   */
  reviewMode?: boolean;
}

export function SubjectBankPage({ subjectSlug, onNavigate, reviewMode = false }: SubjectBankPageProps) {
  const { apiFetch, profile, signInWithGoogle } = useAuth();
  const sessionScope = `${reviewMode ? 'review' : 'bank'}-${subjectSlug}`;
  const [exporting, setExporting] = useState(false);
  const [bank, setBank] = useState<SubjectBankPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [desmosOpen, setDesmosOpen] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);

  // Filters
  const [difficulty, setDifficulty] = useState<'all' | 'easy' | 'medium' | 'hard' | 'boss'>('all');
  const [completion, setCompletion] = useState<
    'all' | 'completed' | 'uncompleted' | 'incorrect' | 'bookmarked'
  >('all');
  const [order, setOrder] = useState<
    | 'random'
    | 'recent'
    | 'least_practiced'
    | 'most_practiced'
    | 'lowest_accuracy'
    | 'highest_accuracy'
  >('random');
  const [domainIdFilter, setDomainIdFilter] = useState<number | 'all'>('all');
  const [topicIdFilter, setTopicIdFilter] = useState<number | 'all'>('all');
  const [questionTypeFilter, setQuestionTypeFilter] = useState<
    'all' | 'multiple_choice' | 'student_produced_response'
  >('all');

  // Menus & Selection
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customDifficulty, setCustomDifficulty] = useState<
    'mixed' | 'easy' | 'medium' | 'hard' | 'boss'
  >('mixed');
  const [customOrder, setCustomOrder] = useState<'random' | 'sequential'>('random');
  const [customQuantity, setCustomQuantity] = useState<number>(10);

  // Active Practice Session
  const [activeSession, setActiveSession] = useState<{
    sessionId: number;
    title: string;
    questions: EngineQuestion[];
  } | null>(() => restoreActiveSession(sessionScope));
  const [starting, setStarting] = useState(false);

  const loadBank = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        difficulty,
        completion,
        order,
        questionType: questionTypeFilter,
      });
      if (domainIdFilter !== 'all') params.set('domainId', String(domainIdFilter));
      if (topicIdFilter !== 'all') params.set('topicId', String(topicIdFilter));
      if (reviewMode) params.set('approvalStatus', 'waiting_for_approval');

      const url = `/api/question-bank/subject/${subjectSlug}?${params.toString()}`;
      // Same filters seen before: paint the last result instantly, refresh in the background.
      const cached = peekStaleGet<SubjectBankPayload>(url);
      if (cached) {
        setBank(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      const res = await apiFetch<SubjectBankPayload>(url);
      setBank(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load the questions. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [
    apiFetch,
    completion,
    difficulty,
    domainIdFilter,
    order,
    questionTypeFilter,
    reviewMode,
    subjectSlug,
    topicIdFilter,
  ]);

  useEffect(() => {
    setSelectedTopicIds([]);
    setDomainIdFilter('all');
    setTopicIdFilter('all');
  }, [subjectSlug]);

  useEffect(() => {
    loadBank();
  }, [loadBank, profile?.id]);

  const allTopics = useMemo(
    () => (bank ? bank.domains.flatMap((d) => d.topics) : []),
    [bank]
  );

  const filteredTopicsForDropdown = useMemo(() => {
    if (!bank) return [];
    if (domainIdFilter === 'all') return allTopics;
    return bank.domains.find((d) => d.id === domainIdFilter)?.topics || [];
  }, [allTopics, bank, domainIdFilter]);

  const visibleDomains = useMemo(() => {
    if (!bank) return [];
    return bank.domains
      .filter((d) => domainIdFilter === 'all' || d.id === domainIdFilter)
      .map((d) => ({
        ...d,
        topics: d.topics.filter((t) => topicIdFilter === 'all' || t.id === topicIdFilter),
      }))
      .filter((d) => d.topics.length > 0);
  }, [bank, domainIdFilter, topicIdFilter]);

  const availableInSelection = useMemo(() => {
    return allTopics
      .filter((t) => selectedTopicIds.includes(t.id))
      .reduce((sum, t) => sum + t.filteredAvailableCount, 0);
  }, [allTopics, selectedTopicIds]);

  const customMaxQuantity = Math.min(50, availableInSelection);
  const standardQuantities = [5, 10, 15, 20, 30, 50].filter((q) => q <= customMaxQuantity);

  const toggleTopic = (id: number) => {
    setSelectedTopicIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleDomain = (domain: DomainItem) => {
    const domIds = domain.topics.map((t) => t.id);
    const allSelected = domIds.every((id) => selectedTopicIds.includes(id));
    if (allSelected) {
      setSelectedTopicIds((prev) => prev.filter((id) => !domIds.includes(id)));
    } else {
      setSelectedTopicIds((prev) => Array.from(new Set([...prev, ...domIds])));
    }
  };

  const launchPractice = async (config: {
    mode: 'dynamic' | 'all_topics' | 'custom' | 'mistakes' | 'saved';
    title: string;
    topicIds?: number[];
    difficulty?: string;
    order?: string;
    quantity?: number;
    questionIds?: number[];
  }) => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        session: { id: number };
        questions: EngineQuestion[];
      }>('/api/question-bank/practice/start', {
        method: 'POST',
        body: JSON.stringify({
          subjectSlug,
          mode: config.mode,
          topicIds: config.topicIds,
          difficulty: config.difficulty || difficulty,
          completion,
          order: config.order || order,
          quantity: config.quantity,
          questionIds: config.questionIds,
          questionType: questionTypeFilter,
          ...(reviewMode ? { approvalStatus: 'waiting_for_approval' } : {}),
        }),
      });
      setCustomModalOpen(false);
      setActiveSession({
        sessionId: res.session.id,
        title: config.title,
        questions: res.questions,
      });
    } catch (err) {
      if (!isUpgradeRequiredError(err)) {
        setError(err instanceof Error ? err.message : 'Couldn’t start practice. Please try again.');
      }
    } finally {
      setStarting(false);
    }
  };

  const renderAccuracyCell = (accuracyPct: number | null, attempts: number) => {
    if (accuracyPct === null || attempts === 0) {
      return <span className="text-xs text-slate-500 dark:text-slate-400">—</span>;
    }
    let colorClass = 'text-rose-600 dark:text-rose-400';
    let dotClass = 'bg-rose-500';
    let label = 'Needs focus';
    if (accuracyPct >= 70) {
      colorClass = 'text-emerald-600 dark:text-emerald-400';
      dotClass = 'bg-emerald-500';
      label = 'Strong';
    } else if (accuracyPct >= 50) {
      colorClass = 'text-amber-600 dark:text-amber-400';
      dotClass = 'bg-amber-500';
      label = 'Developing';
    }
    return (
      <div className="flex items-center justify-end gap-2 tabular-nums">
        <span className={`inline-block h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
        <span className={`text-sm font-semibold ${colorClass}`}>{accuracyPct}%</span>
        <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400">
          ({label})
        </span>
      </div>
    );
  };

  const subjectTitle = subjectSlug === 'reading-writing' ? 'Reading & Writing' : 'Math';

  /** Download this subject's Waiting-for-Approval questions (or only the selected topics') as CSV. */
  const exportWaitingCsv = async (topicIds?: number[]) => {
    setExporting(true);
    setError(null);
    try {
      const res = await apiFetch<{ csv: string; count: number; filename: string }>(
        '/api/admin/questions/export',
        {
          method: 'POST',
          body: JSON.stringify({
            approvalStatus: 'waiting_for_approval',
            subjectSlug,
            ...(topicIds && topicIds.length > 0 ? { topicIds } : {}),
          }),
        }
      );
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `satlyprep_waiting_approval_${subjectSlug}.csv`;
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

  return (
    <div className="space-y-6 pb-20">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            onClick={() => onNavigate(reviewMode ? 'review-bank' : 'question-bank')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{reviewMode ? 'Back to Review Bank' : 'Back'}</span>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
              {subjectTitle}
            </h1>
            {reviewMode && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-[11px] font-semibold">
                <ClipboardCheck className="h-3 w-3" />
                Waiting for Approval
              </span>
            )}
            {bank && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                · {bank.uniqueSolved}/{bank.totalQuestions} solved ({bank.completionPct}%)
              </span>
            )}
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {reviewMode && (
            <button
              type="button"
              disabled={exporting || (bank?.totalQuestions ?? 0) === 0}
              onClick={() => exportWaitingCsv()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>
                {exporting ? 'Exporting...' : `Export ${subjectTitle} CSV (${bank?.totalQuestions ?? 0})`}
              </span>
            </button>
          )}
          {subjectSlug === 'math' && (
            <button
              onClick={() => setDesmosOpen((o) => !o)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                desmosOpen
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Calculator className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Calculator</span>
            </button>
          )}
          {subjectSlug === 'math' && (
            <ReferenceSheetButton size="md" active={referenceOpen} onClick={() => setReferenceOpen((o) => !o)} />
          )}
          <MathReferenceSheet isOpen={referenceOpen} onClose={() => setReferenceOpen(false)} />
          <div className="relative">
            <button
              onClick={() => setMoreMenuOpen((o) => !o)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <MoreVertical className="h-4 w-4" />
              <span>More</span>
            </button>
          {moreMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg py-1.5 z-30">
              <button
                onClick={() => {
                  setMoreMenuOpen(false);
                  launchPractice({
                    mode: 'mistakes',
                    title: `${subjectTitle} — Incorrect Retry`,
                    quantity: 15,
                  });
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Practice my wrong answers
              </button>
              <button
                onClick={() => {
                  setMoreMenuOpen(false);
                  launchPractice({
                    mode: 'saved',
                    title: `${subjectTitle} — Saved Questions`,
                    quantity: 15,
                  });
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Practice my saved questions
              </button>
              <button
                onClick={() => {
                  setMoreMenuOpen(false);
                  onNavigate(reviewMode ? 'admin' : 'progress');
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {reviewMode ? 'Open Admin Dashboard' : `View ${subjectTitle} Analytics`}
              </button>
              <button
                onClick={() => {
                  setMoreMenuOpen(false);
                  setDifficulty('all');
                  setCompletion('all');
                  setOrder('random');
                  setDomainIdFilter('all');
                  setTopicIdFilter('all');
                  setSelectedTopicIds([]);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border-t border-slate-100 dark:border-slate-800 mt-1 pt-2"
              >
                Clear all filters
              </button>
            </div>
          )}
          </div>
        </div>
      </div>

      {!reviewMode && <DailyGoalBar />}

      {/* Main Content Split: Docked Left Calculator (Math) + Right Bank Filters & Topics */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {subjectSlug === 'math' && !activeSession && (
          <GraphingCalculatorPanel
            isOpen={desmosOpen}
            onClose={() => setDesmosOpen(false)}
            className="w-full lg:w-[440px] xl:w-[480px] h-[460px] lg:h-[calc(100vh-8rem)] shrink-0 lg:sticky lg:top-4 rounded-2xl border border-slate-200 dark:border-slate-800"
          />
        )}

        <div className="flex-1 min-w-0 w-full space-y-6">
      {/* Filtering Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filter and sort</span>
          {bank && (
            <span className="ml-auto font-normal text-slate-500 dark:text-slate-400 tabular-nums">
              {bank.filteredAvailableCount} matching questions available
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label htmlFor="subject-bank-difficulty" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Difficulty
            </label>
            <select
              id="subject-bank-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="all">All</option>
              {(['easy', 'medium', 'hard', 'boss'] as const)
                .filter(
                  (d) =>
                    difficulty === d ||
                    !bank?.filterOptionCounts ||
                    bank.filterOptionCounts.difficulty[d] > 0
                )
                .map((d) => (
                  <option key={d} value={d}>
                    {d.charAt(0).toUpperCase() + d.slice(1)}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="subject-bank-completion" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Completion
            </label>
            <select
              id="subject-bank-completion"
              value={completion}
              onChange={(e) => setCompletion(e.target.value as typeof completion)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="all">All</option>
              <option value="completed">Completed</option>
              <option value="uncompleted">Not done yet</option>
              <option value="incorrect">Got wrong</option>
              <option value="bookmarked">Saved</option>
            </select>
          </div>

          <div>
            <label htmlFor="subject-bank-order" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Order
            </label>
            <select
              id="subject-bank-order"
              value={order}
              onChange={(e) => setOrder(e.target.value as typeof order)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="random">Random</option>
              <option value="recent">Newest</option>
              <option value="least_practiced">Done least</option>
              <option value="most_practiced">Done most</option>
              <option value="lowest_accuracy">Hardest for me</option>
              <option value="highest_accuracy">Easiest for me</option>
            </select>
          </div>

          <div>
            <label htmlFor="subject-bank-area" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Area
            </label>
            <select
              id="subject-bank-area"
              value={domainIdFilter}
              onChange={(e) => {
                const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                setDomainIdFilter(val);
                setTopicIdFilter('all');
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="all">All areas</option>
              {bank?.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="subject-bank-topic" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Topic
            </label>
            <select
              id="subject-bank-topic"
              value={topicIdFilter}
              onChange={(e) =>
                setTopicIdFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="all">All topics</option>
              {filteredTopicsForDropdown.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="subject-bank-answer-type" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Answer type
            </label>
            <select
              id="subject-bank-answer-type"
              value={questionTypeFilter}
              onChange={(e) => setQuestionTypeFilter(e.target.value as typeof questionTypeFilter)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
            >
              <option value="all">All types</option>
              <option value="multiple_choice">Pick an answer</option>
              {(questionTypeFilter === 'student_produced_response' ||
                (bank?.filterOptionCounts?.questionType.student_produced_response ?? 0) > 0) && (
                <option value="student_produced_response">Type your answer</option>
              )}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Dynamic Practice & Practice All Topics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-semibold mb-2">
              <Sparkles className="h-4 w-4" />
              <span>Made for you</span>
            </div>
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              Smart practice
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              {subjectSlug === 'reading-writing'
                ? 'No timer. Questions match your level, focus on your weak topics, and bring back ones you missed.'
                : 'No timer. Questions match your level and focus on your weak topics.'}
            </p>
          </div>
          <div className="mt-5">
            <button
              disabled={starting || (bank?.filteredAvailableCount ?? 0) === 0}
              onClick={() =>
                launchPractice({
                  mode: 'dynamic',
                  title: `${subjectTitle} — Smart practice`,
                  quantity: 10,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-semibold transition-colors"
            >
              <Play className="h-4 w-4" />
              <span>Start</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 text-xs font-semibold mb-2">
              <Layers className="h-4 w-4" />
              <span>Everything</span>
              {bank && (
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  · All {bank.filteredAvailableCount} questions
                </span>
              )}
            </div>
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              All topics
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Every {subjectTitle} question, all topics and levels mixed, with full answers.
            </p>
          </div>
          <div className="mt-5">
            <button
              disabled={starting || (bank?.filteredAvailableCount ?? 0) === 0}
              onClick={() =>
                launchPractice({
                  mode: 'all_topics',
                  title: `${subjectTitle} — All Section Questions`,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 disabled:opacity-40 text-white text-sm font-semibold transition-colors"
            >
              <Play className="h-4 w-4" />
              <span>Start</span>
            </button>
          </div>
        </div>
      </div>

      {/* Detailed Topic Table by Domain */}
      {loading && !bank ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading {subjectTitle} skills...
        </div>
      ) : (
        <div className="space-y-8 pt-2">
          {visibleDomains.map((domain) => {
            const allSelectedInDomain =
              domain.topics.length > 0 &&
              domain.topics.every((t) => selectedTopicIds.includes(t.id));

            return (
              <section
                key={domain.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-slate-50/80 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                      {domain.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {domain.description}
                    </p>
                  </div>
                  <button
                    onClick={() => toggleDomain(domain)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    {allSelectedInDomain ? 'Deselect Domain' : 'Select Entire Domain'}
                  </button>
                </div>

                {/* 3-Column Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pl-5 pr-3 sm:w-[48%]">Topic</th>
                        <th className="py-2.5 px-3 sm:w-[32%]">Progress</th>
                        <th className="py-2.5 pl-3 pr-5 text-right sm:w-[20%]">Accuracy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {domain.topics.map((topic) => {
                        const checked = selectedTopicIds.includes(topic.id);
                        return (
                          <tr
                            key={topic.id}
                            className={`transition-colors ${
                              checked
                                ? 'bg-blue-50/50 dark:bg-blue-950/20'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-3 pl-5 pr-3">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => toggleTopic(topic.id)}
                                  aria-label={`Select ${topic.name}`}
                                  className={`h-4.5 w-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'bg-blue-600 border-blue-600 text-white'
                                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950'
                                  }`}
                                >
                                  {checked && <Check className="h-3 w-3 stroke-[3]" />}
                                </button>
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      launchPractice({
                                        mode: 'custom',
                                        title: topic.name,
                                        topicIds: [topic.id],
                                        quantity: Math.min(10, Math.max(1, topic.filteredAvailableCount)),
                                      })
                                    }
                                    className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                                  >
                                    {topic.name}
                                  </button>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 whitespace-nowrap">
                                    <span
                                      className={
                                        difficulty === 'easy'
                                          ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                          : ''
                                      }
                                    >
                                      E: {topic.difficultyDistribution.easy}
                                    </span>{' '}
                                    ·{' '}
                                    <span
                                      className={
                                        difficulty === 'medium'
                                          ? 'font-semibold text-amber-600 dark:text-amber-400'
                                          : ''
                                      }
                                    >
                                      M: {topic.difficultyDistribution.medium}
                                    </span>{' '}
                                    ·{' '}
                                    <span
                                      className={
                                        difficulty === 'hard'
                                          ? 'font-semibold text-rose-600 dark:text-rose-400'
                                          : ''
                                      }
                                    >
                                      H: {topic.difficultyDistribution.hard}
                                    </span>
                                    {(topic.difficultyDistribution.boss > 0 || difficulty === 'boss') && (
                                      <>
                                        {' '}
                                        ·{' '}
                                        <span
                                          className={
                                            difficulty === 'boss'
                                              ? 'font-semibold text-blue-600 dark:text-blue-400'
                                              : 'text-blue-600/80 dark:text-blue-400/80 font-medium'
                                          }
                                        >
                                          B: {topic.difficultyDistribution.boss}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-3">
                                {/* Phones show the count only, so the topic name keeps room to read on one or two lines. */}
                                <div className="hidden sm:block flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden min-w-[80px]">
                                  <div
                                    className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all"
                                    style={{ width: `${topic.completionPct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                  {topic.uniqueSolved}/{topic.totalQuestions}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 pl-3 pr-5 text-right">
                              {renderAccuracyCell(topic.accuracyPct, topic.attempts)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}
        </div>
      </div>

      {/* Floating Topic Selection Bar */}
      {selectedTopicIds.length > 0 && (
        <div className="fixed bottom-20 lg:bottom-4 left-1/2 -translate-x-1/2 lg:left-[calc(50%+8rem)] z-40 w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="text-sm">
            <span className="font-display font-bold text-slate-900 dark:text-white tabular-nums">
              {selectedTopicIds.length} {selectedTopicIds.length === 1 ? 'topic' : 'topics'}{' '}
              selected
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
              ({availableInSelection} available)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSelectedTopicIds([])}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Clear
            </button>
            {reviewMode && (
              <button
                type="button"
                disabled={exporting}
                onClick={() => exportWaitingCsv(selectedTopicIds)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </button>
            )}
            <button
              disabled={availableInSelection === 0}
              onClick={() => {
                setCustomQuantity(Math.min(10, customMaxQuantity));
                setCustomModalOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
            >
              Practice these topics
            </button>
          </div>
        </div>
      )}

      {/* Custom Practice Configuration Modal */}
      {customModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-practice-title"
        >
          <EscapeToClose onClose={() => setCustomModalOpen(false)} />
          <div className="modal-panel w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-5">
            <div>
              <h3 id="custom-practice-title" className="text-lg font-display font-bold text-slate-900 dark:text-white">
                Set up your practice
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {selectedTopicIds.length} topics selected · {availableInSelection} questions
                available with current filters.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Difficulty
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {(['mixed', 'easy', 'medium', 'hard', 'boss'] as const)
                  .filter(
                    (d) =>
                      d === 'mixed' ||
                      customDifficulty === d ||
                      !bank?.filterOptionCounts ||
                      bank.filterOptionCounts.difficulty[d] > 0
                  )
                  .map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setCustomDifficulty(d)}
                    className={`py-2 rounded-lg text-xs font-semibold capitalize border transition-colors ${
                      customDifficulty === d
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Question Quantity (max {customMaxQuantity} per session)
              </label>
              <div className="flex flex-wrap gap-2 mb-2.5">
                {standardQuantities.map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setCustomQuantity(qty)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border tabular-nums ${
                      customQuantity === qty
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {qty}
                  </button>
                ))}
                {customMaxQuantity > 0 && !standardQuantities.includes(customMaxQuantity) && (
                  <button
                    type="button"
                    onClick={() => setCustomQuantity(customMaxQuantity)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border tabular-nums ${
                      customQuantity === customMaxQuantity
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Max ({customMaxQuantity})
                  </button>
                )}
              </div>
              <input
                aria-label="Custom number of questions"
                type="number"
                min={1}
                max={customMaxQuantity}
                value={customQuantity}
                onChange={(e) =>
                  setCustomQuantity(
                    Math.max(1, Math.min(customMaxQuantity, Number(e.target.value) || 1))
                  )
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Order
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['random', 'sequential'] as const).map((ord) => (
                  <button
                    key={ord}
                    type="button"
                    onClick={() => setCustomOrder(ord)}
                    className={`py-2 rounded-lg text-xs font-semibold capitalize border ${
                      customOrder === ord
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {ord}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setCustomModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                disabled={starting || availableInSelection === 0}
                onClick={() =>
                  launchPractice({
                    mode: 'custom',
                    title: `${subjectTitle} — Custom Practice`,
                    topicIds: selectedTopicIds,
                    difficulty: customDifficulty,
                    order: customOrder,
                    quantity: customQuantity,
                  })
                }
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                {starting ? 'Starting...' : 'Start'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Question Engine Modal */}
      {activeSession && (
        <QuestionEngineModal
          key={activeSession.sessionId}
          persistScope={sessionScope}
          sessionId={activeSession.sessionId}
          title={activeSession.title}
          questions={activeSession.questions}
          onClose={() => setActiveSession(null)}
          onSessionUpdated={loadBank}
          onRetryIncorrect={async (qIds) => {
            const next = await startRetrySession(apiFetch, qIds);
            setActiveSession({ ...next, title: `${subjectTitle} — Mistake Retry` });
          }}
        />
      )}
    </div>
  );
}
