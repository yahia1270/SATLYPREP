import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  LogIn,
  Pencil,
  Play,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { isUpgradeRequiredError, peekStaleGet, useAuth } from '../context/AuthContext.tsx';
import { MathText } from '../components/MathText.tsx';
import { StepByStepExplanation } from '../components/StepByStepExplanation.tsx';
import { EngineQuestion, QuestionEngineModal, startRetrySession } from '../components/QuestionEngineModal.tsx';
import { restoreActiveSession } from '../lib/engineSession.ts';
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
import { useQuestionAnnotations } from '../hooks/useQuestionAnnotations.ts';

interface SavedItem {
  id: number;
  createdAt: string;
  questionId: number;
  code: string;
  subjectName: string;
  subjectSlug: string;
  domainName: string;
  topicName: string;
  topicId: number;
  difficulty: 'easy' | 'medium' | 'hard' | 'boss';
  passageText: string | null;
  promptText: string;
  hasDesmosGuide?: boolean;
  correctChoice: string | null;
  explanation: string | null;
  explanationSteps?: string[];
  totalExplanationSteps?: number;
  explanationStepsLocked?: boolean;
  answerLocked?: boolean;
  choices: Array<{ label: 'A' | 'B' | 'C' | 'D'; choiceText: string; wrongExplanation?: string | null }>;
}

interface MistakeItem {
  questionId: number;
  code: string;
  subjectName: string;
  subjectSlug: string;
  domainName: string;
  topicName: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'boss';
  passageText: string | null;
  promptText: string;
  hasDesmosGuide?: boolean;
  correctChoice: string;
  explanation: string;
  explanationSteps?: string[];
  totalExplanationSteps?: number;
  explanationStepsLocked?: boolean;
  wrongCount: number;
  totalAttempts: number;
  resolvedOnRetry: boolean;
  lastAttemptAt: string;
  choices: Array<{ label: 'A' | 'B' | 'C' | 'D'; choiceText: string; wrongExplanation?: string | null }>;
}

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export function SavedQuestionsPage() {
  const { profile, apiFetch, signInWithGoogle, refreshAccount } = useAuth();
  const [activeTab, setActiveTab] = useState<'saved' | 'mistakes'>('saved');
  const [bookmarks, setBookmarks] = useState<SavedItem[]>([]);
  const [mistakes, setMistakes] = useState<MistakeItem[]>([]);
  const [bookmarksPage, setBookmarksPage] = useState(1);
  const [mistakesPage, setMistakesPage] = useState(1);
  const [bmPagination, setBmPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
    hasMore: false,
  });
  const [mkPagination, setMkPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
    hasMore: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<'all' | 'reading-writing' | 'math'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<
    'all' | 'easy' | 'medium' | 'hard' | 'boss'
  >('all');
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [openNoteIds, setOpenNoteIds] = useState<Set<number>>(new Set());

  const [activeSession, setActiveSession] = useState<{
    sessionId: number;
    title: string;
    questions: EngineQuestion[];
  } | null>(() => restoreActiveSession('saved'));
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);

  const handleAdminQuestionSaved = useCallback((updated: EditableAdminQuestion) => {
    const patchChoices = updated.choices.map((c) => ({
      label: c.label,
      choiceText: c.choiceText,
      wrongExplanation: c.wrongExplanation,
    }));
    setBookmarks((prev) =>
      prev.map((b) =>
        b.questionId === updated.id
          ? {
              ...b,
              code: updated.code,
              subjectName: updated.subjectName,
              domainName: updated.domainName,
              topicName: updated.topicName,
              topicId: updated.topicId,
              difficulty: updated.difficulty,
              passageText: updated.passageText,
              promptText: updated.promptText,
              hasDesmosGuide: hasDesmosGuide(updated),
              correctChoice: b.answerLocked ? null : updated.correctChoice,
              explanation: b.answerLocked ? null : updated.explanation,
              explanationSteps: undefined,
              totalExplanationSteps: undefined,
              explanationStepsLocked: false,
              choices: patchChoices,
            }
          : b
      )
    );
    setMistakes((prev) =>
      prev.map((m) =>
        m.questionId === updated.id
          ? {
              ...m,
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
              choices: patchChoices,
            }
          : m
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
    setEditingQuestionId(null);
  }, []);

  const allQuestionIds = useMemo(
    () => [
      ...bookmarks.map((b) => b.questionId),
      ...mistakes.map((m) => m.questionId),
    ],
    [bookmarks, mistakes]
  );

  const {
    annotationsByQ,
    saveStateByQ,
    updateNoteText,
    flushSave,
  } = useQuestionAnnotations(allQuestionIds);

  const loadAll = useCallback(async () => {
    if (!profile) {
      setLoading(false);
      return;
    }
    setError(null);
    const bmUrl = `/api/question-bank/bookmarks?page=${bookmarksPage}&limit=25`;
    const mkUrl = `/api/question-bank/mistakes?page=${mistakesPage}&limit=25`;
    type BmRes = { bookmarks: SavedItem[]; pagination?: PaginationMeta };
    type MkRes = { mistakes: MistakeItem[]; pagination?: PaginationMeta };
    // Both lists seen before: paint them instantly and refresh in the background.
    const cachedBm = peekStaleGet<BmRes>(bmUrl);
    const cachedMk = peekStaleGet<MkRes>(mkUrl);
    if (cachedBm && cachedMk) {
      setBookmarks(cachedBm.bookmarks);
      if (cachedBm.pagination) setBmPagination(cachedBm.pagination);
      setMistakes(cachedMk.mistakes);
      if (cachedMk.pagination) setMkPagination(cachedMk.pagination);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const [bmRes, mkRes] = await Promise.all([
        apiFetch<BmRes>(bmUrl),
        apiFetch<MkRes>(mkUrl),
      ]);
      setBookmarks(bmRes.bookmarks);
      if (bmRes.pagination) setBmPagination(bmRes.pagination);
      setMistakes(mkRes.mistakes);
      if (mkRes.pagination) setMkPagination(mkRes.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load your saved questions. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, bookmarksPage, mistakesPage, profile]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleExpand = (questionId: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const toggleNoteEditor = (questionId: number) => {
    setOpenNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const removeBookmark = async (questionId: number) => {
    try {
      await apiFetch(`/api/question-bank/bookmarks/${questionId}`, { method: 'POST' });
      setBookmarks((prev) => prev.filter((b) => b.questionId !== questionId));
      refreshAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t remove it. Please try again.');
    }
  };

  const filteredBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (subjectFilter !== 'all' && b.subjectSlug !== subjectFilter) return false;
      if (difficultyFilter !== 'all' && b.difficulty !== difficultyFilter) return false;
      if (
        q &&
        !b.promptText.toLowerCase().includes(q) &&
        !b.topicName.toLowerCase().includes(q) &&
        !b.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bookmarks, difficultyFilter, searchQuery, subjectFilter]);

  const filteredMistakes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (subjectFilter !== 'all' && m.subjectSlug !== subjectFilter) return false;
      if (difficultyFilter !== 'all' && m.difficulty !== difficultyFilter) return false;
      if (
        q &&
        !m.promptText.toLowerCase().includes(q) &&
        !m.topicName.toLowerCase().includes(q) &&
        !m.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [difficultyFilter, mistakes, searchQuery, subjectFilter]);

  const startPracticeFromIds = async (
    mode: 'saved' | 'mistakes',
    questionIds: number[],
    title: string
  ) => {
    const cappedIds = questionIds.slice(0, 50);
    if (cappedIds.length === 0) return;
    setError(null);
    try {
      const res = await apiFetch<{
        session: { id: number };
        questions: EngineQuestion[];
      }>('/api/question-bank/practice/start', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          questionIds: cappedIds,
          quantity: cappedIds.length,
        }),
      });
      setActiveSession({
        sessionId: res.session.id,
        title,
        questions: res.questions,
      });
    } catch (err) {
      if (!isUpgradeRequiredError(err)) {
        setError(err instanceof Error ? err.message : 'Couldn’t start practice. Please try again.');
      }
    }
  };

  if (!profile) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto mt-8">
        <Bookmark className="h-10 w-10 text-amber-500 mx-auto mb-3" />
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Sign in to see saved questions and mistakes
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 mb-6">
          Save hard questions while you practice, and see every question you got wrong in one place.
        </p>
        <button
          onClick={signInWithGoogle}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          <LogIn className="h-4 w-4" />
          <span>Sign in with Google</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Review
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white mt-1">
            Saved questions and mistakes

          </h1>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'saved' && filteredBookmarks.length > 0 && (
            <button
              onClick={() =>
                startPracticeFromIds(
                  'saved',
                  filteredBookmarks.map((b) => b.questionId),
                  'Saved questions'
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              <Play className="h-4 w-4" />
              <span>Practice Saved ({filteredBookmarks.length})</span>
            </button>
          )}
          {activeTab === 'mistakes' && filteredMistakes.length > 0 && (
            <button
              onClick={() =>
                startPracticeFromIds(
                  'mistakes',
                  filteredMistakes.map((m) => m.questionId),
                  'Retry my mistakes'
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retry Mistakes ({filteredMistakes.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('saved')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'saved'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Saved ({bmPagination.total || bookmarks.length})
          </button>
          <button
            onClick={() => setActiveTab('mistakes')}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'mistakes'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Mistakes ({mkPagination.total || mistakes.length})
          </button>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Search saved questions"
              type="text"
              placeholder="Search prompt, topic, code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm w-56"
            />
          </div>
          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value as typeof subjectFilter)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="all">All subjects</option>
            <option value="reading-writing">Reading &amp; Writing</option>
            <option value="math">Math</option>
          </select>
          <select
            aria-label="Filter by difficulty"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as typeof difficultyFilter)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="all">All levels</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
            <option value="boss">Boss</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">Loading questions...</div>
      ) : activeTab === 'saved' ? (
        filteredBookmarks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No saved questions here yet. Tap Save on any practice question to keep it here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBookmarks.map((b) => {
              const isOpen = expandedIds.has(b.questionId);
              const ann = annotationsByQ[b.questionId];
              const hasNote = Boolean(ann?.noteText?.trim());
              const isNoteOpen = openNoteIds.has(b.questionId);
              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{b.code}</span>
                        {' · '}
                        {b.subjectName} · {b.topicName} ·{' '}
                        <span
                          className={`capitalize font-semibold ${
                            b.difficulty === 'boss'
                              ? 'text-blue-600 dark:text-blue-400'
                              : b.difficulty === 'hard'
                                ? 'text-rose-600 dark:text-rose-400'
                                : b.difficulty === 'medium'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {b.difficulty}
                        </span>
                        {hasNote && (
                          <span className="text-amber-600 dark:text-amber-400 font-medium"> · Has a note</span>
                        )}
                      </p>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        <MathText
                          text={b.promptText}
                          highlights={(ann?.highlights || []).filter((h) => h.target === 'prompt')}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                      {profile?.role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => setEditingQuestionId(b.questionId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      <button
                        onClick={() => toggleNoteEditor(b.questionId)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                          isNoteOpen || hasNote
                            ? 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <StickyNote className="h-3.5 w-3.5" />
                        <span>{hasNote ? 'Note' : 'Add note'}</span>
                      </button>
                      <button
                        onClick={() => toggleExpand(b.questionId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span>{isOpen ? 'Hide' : 'See answer'}</span>
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        onClick={() => removeBookmark(b.questionId)}
                        title="Remove bookmark"
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isNoteOpen && (
                    <div className="mt-4">
                      <QuestionNotesPanel
                        noteText={ann?.noteText || ''}
                        onChangeNote={(val) => updateNoteText(b.questionId, val)}
                        onBlurNote={() => flushSave(b.questionId)}
                        onClose={() => toggleNoteEditor(b.questionId)}
                        saveState={saveStateByQ[b.questionId] || 'idle'}
                        signedIn={Boolean(profile)}
                        questionCode={b.code}
                      />
                    </div>
                  )}

                  {isOpen && (
                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      {b.passageText && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          <MathText
                            text={b.passageText}
                            highlights={(ann?.highlights || []).filter((h) => h.target === 'passage')}
                          />
                        </div>
                      )}
                      <div className="grid sm:grid-cols-2 gap-2">
                        {b.choices.map((c) => {
                          const isCorrectVisible =
                            !b.answerLocked && b.correctChoice !== null && c.label === b.correctChoice;
                          return (
                            <div
                              key={c.label}
                              className={`rounded-lg border px-3 py-2 text-xs ${
                                isCorrectVisible
                                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-semibold'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <span className="font-mono font-bold mr-2">{c.label}.</span>
                              <MathText text={c.choiceText} />
                            </div>
                          );
                        })}
                      </div>
                      {b.answerLocked || !b.correctChoice ? (
                        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                          Answer key &amp; explanation are locked until you attempt or reveal this question inside a Practice session.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Answer {b.correctChoice}
                          </div>
                          <StepByStepExplanation
                            questionId={b.questionId}
                            questionCode={b.code}
                            hasDesmosGuide={b.hasDesmosGuide}
                            explanation={b.explanation}
                            explanationSteps={b.explanationSteps}
                            totalExplanationSteps={b.totalExplanationSteps}
                            explanationStepsLocked={b.explanationStepsLocked}
                            resetKey={`saved-${b.questionId}`}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : filteredMistakes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No mistakes yet. Any question you get wrong in practice, FLASH or tests will show up here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMistakes.map((m) => {
            const isOpen = expandedIds.has(m.questionId);
            const ann = annotationsByQ[m.questionId];
            const hasNote = Boolean(ann?.noteText?.trim());
            const isNoteOpen = openNoteIds.has(m.questionId);
            return (
              <div
                key={m.questionId}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{m.code}</span>
                      {' · '}
                      {m.subjectName} · {m.topicName} ·{' '}
                      <span
                        className={`capitalize font-semibold ${
                          m.difficulty === 'boss'
                            ? 'text-blue-600 dark:text-blue-400'
                            : m.difficulty === 'hard'
                              ? 'text-rose-600 dark:text-rose-400'
                              : m.difficulty === 'medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {m.difficulty}
                      </span>
                      {' · '}
                      <span className="text-rose-600 dark:text-rose-400 font-medium tabular-nums">
                        Missed {m.wrongCount}x
                      </span>
                      {m.resolvedOnRetry && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium"> · Solved on retry</span>
                      )}
                      {hasNote && (
                        <span className="text-amber-600 dark:text-amber-400 font-medium"> · Has a note</span>
                      )}
                    </p>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      <MathText
                        text={m.promptText}
                        highlights={(ann?.highlights || []).filter((h) => h.target === 'prompt')}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                    {profile?.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => setEditingQuestionId(m.questionId)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                    )}
                    <button
                      onClick={() => toggleNoteEditor(m.questionId)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        isNoteOpen || hasNote
                          ? 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <StickyNote className="h-3.5 w-3.5" />
                      <span>{hasNote ? 'Note' : 'Add note'}</span>
                    </button>
                    <button
                      onClick={() => toggleExpand(m.questionId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>{isOpen ? 'Hide' : 'See answer'}</span>
                      {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {isNoteOpen && (
                  <div className="mt-4">
                    <QuestionNotesPanel
                      noteText={ann?.noteText || ''}
                      onChangeNote={(val) => updateNoteText(m.questionId, val)}
                      onBlurNote={() => flushSave(m.questionId)}
                      onClose={() => toggleNoteEditor(m.questionId)}
                      saveState={saveStateByQ[m.questionId] || 'idle'}
                      signedIn={Boolean(profile)}
                      questionCode={m.code}
                    />
                  </div>
                )}

                {isOpen && (
                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    {m.passageText && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        <MathText
                          text={m.passageText}
                          highlights={(ann?.highlights || []).filter((h) => h.target === 'passage')}
                        />
                      </div>
                    )}
                    <div className="grid sm:grid-cols-2 gap-2">
                      {m.choices.map((c) => (
                        <div
                          key={c.label}
                          className={`rounded-lg border px-3 py-2 text-xs ${
                            c.label === m.correctChoice
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="font-mono font-bold mr-2">{c.label}.</span>
                          <MathText text={c.choiceText} />
                        </div>
                      ))}
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        Correct Answer {m.correctChoice}
                      </div>
                      <StepByStepExplanation
                        questionId={m.questionId}
                        questionCode={m.code}
                        hasDesmosGuide={m.hasDesmosGuide}
                        explanation={m.explanation}
                        explanationSteps={m.explanationSteps}
                        totalExplanationSteps={m.totalExplanationSteps}
                        explanationStepsLocked={m.explanationStepsLocked}
                        resetKey={`mistake-${m.questionId}`}
                        compact
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!loading &&
        ((activeTab === 'saved' && bmPagination.totalPages > 1) ||
          (activeTab === 'mistakes' && mkPagination.totalPages > 1)) && (
          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activeTab === 'saved'
                ? `Page ${bmPagination.page} of ${bmPagination.totalPages} (${bmPagination.total} total)`
                : `Page ${mkPagination.page} of ${mkPagination.totalPages} (${mkPagination.total} total)`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={
                  activeTab === 'saved' ? bmPagination.page <= 1 : mkPagination.page <= 1
                }
                onClick={() =>
                  activeTab === 'saved'
                    ? setBookmarksPage((p) => Math.max(1, p - 1))
                    : setMistakesPage((p) => Math.max(1, p - 1))
                }
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={
                  activeTab === 'saved' ? !bmPagination.hasMore : !mkPagination.hasMore
                }
                onClick={() =>
                  activeTab === 'saved'
                    ? setBookmarksPage((p) => p + 1)
                    : setMistakesPage((p) => p + 1)
                }
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}

      {activeSession && (
        <QuestionEngineModal
          key={activeSession.sessionId}
          persistScope={'saved'}
          sessionId={activeSession.sessionId}
          title={activeSession.title}
          questions={activeSession.questions}
          onClose={() => setActiveSession(null)}
          onSessionUpdated={loadAll}
          onRetryIncorrect={async (ids) => {
            const next = await startRetrySession(apiFetch, ids);
            setActiveSession({ ...next, title: 'Retry Missed Questions' });
            loadAll();
          }}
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
