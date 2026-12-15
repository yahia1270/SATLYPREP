import React, { useCallback, useEffect, useState } from 'react';
import Papa from 'papaparse';
import { CSV_FORMULA_PATTERN } from '../lib/csvSafety.ts';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  Eye,
  FileDown,
  FileText,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AdminUserPicker } from './AdminUserPicker.tsx';
import { formatExamDateDisplay } from '../lib/satDates.ts';
import {
  downloadCustomSurveyPdf,
  downloadOnboardingSurveyPdf,
} from '../lib/surveyPdf.ts';
import type {
  OnboardingSurveySummaryDTO,
  SurveyFullSummaryDTO,
  SurveyListItemDTO,
  SurveyQuestionType,
  SurveyTargetAudience,
} from '../lib/surveyTypes.ts';

interface DraftQuestion {
  localId: string;
  id?: number;
  questionText: string;
  questionType: SurveyQuestionType;
  optionsJson: string[];
  isRequired: boolean;
}

const QUESTION_TYPE_OPTIONS: Array<{ value: SurveyQuestionType; label: string }> = [
  { value: 'single_choice', label: 'Single Choice' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'rating', label: '1–5 Rating Scale' },
  { value: 'number', label: 'Numeric Value' },
  { value: 'short_text', label: 'Short Text Answer' },
  { value: 'long_text', label: 'Long Paragraph Answer' },
];

function createEmptyQuestion(seed = 1): DraftQuestion {
  return {
    localId: `q-${Date.now()}-${seed}-${Math.random().toString(36).slice(2, 6)}`,
    questionText: '',
    questionType: 'single_choice',
    optionsJson: ['Option 1', 'Option 2'],
    isRequired: true,
  };
}

function questionTypeLabel(type: SurveyQuestionType): string {
  return QUESTION_TYPE_OPTIONS.find((o) => o.value === type)?.label || type;
}

export function AdminSurveysTab({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void;
  onError: (msg: string | null) => void;
}) {
  const { apiFetch } = useAuth();

  const [sectionMode, setSectionMode] = useState<'custom' | 'onboarding'>('custom');
  const [viewMode, setViewMode] = useState<'list' | 'builder' | 'summary'>('list');

  const [surveys, setSurveys] = useState<SurveyListItemDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Builder State
  const [editingSurveyId, setEditingSurveyId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetAudience, setTargetAudience] = useState<SurveyTargetAudience>('students');
  const [targetUserIds, setTargetUserIds] = useState<number[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [showAsPopup, setShowAsPopup] = useState(true);
  const [allowEdit, setAllowEdit] = useState(false);
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestion[]>([
    createEmptyQuestion(1),
  ]);
  const [savingBuilder, setSavingBuilder] = useState(false);

  // Summary / Brief State
  const [summary, setSummary] = useState<SurveyFullSummaryDTO | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [respSearch, setRespSearch] = useState('');
  const [expandedResponseIds, setExpandedResponseIds] = useState<number[]>([]);
  const [expandAllResponses, setExpandAllResponses] = useState(false);

  // Onboarding Summary State
  const [onboardingSummary, setOnboardingSummary] =
    useState<OnboardingSurveySummaryDTO | null>(null);
  const [loadingOnboarding, setLoadingOnboarding] = useState(false);
  const [onboardingSearch, setOnboardingSearch] = useState('');

  const loadSurveys = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await apiFetch<{ surveys: SurveyListItemDTO[] }>('/api/admin/surveys');
      setSurveys(res.surveys);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load surveys.');
    } finally {
      setLoadingList(false);
    }
  }, [apiFetch, onError]);

  const loadOnboardingSummary = useCallback(async () => {
    setLoadingOnboarding(true);
    try {
      const res = await apiFetch<OnboardingSurveySummaryDTO>(
        '/api/admin/surveys/onboarding/summary'
      );
      setOnboardingSummary(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load onboarding summary.');
    } finally {
      setLoadingOnboarding(false);
    }
  }, [apiFetch, onError]);

  useEffect(() => {
    loadSurveys();
  }, [loadSurveys]);

  useEffect(() => {
    if (sectionMode === 'onboarding' && !onboardingSummary) {
      loadOnboardingSummary();
    }
  }, [loadOnboardingSummary, onboardingSummary, sectionMode]);

  const openNewBuilder = () => {
    onError(null);
    setEditingSurveyId(null);
    setTitle('');
    setDescription('');
    setTargetAudience('students');
    setTargetUserIds([]);
    setIsActive(true);
    setShowAsPopup(true);
    setAllowEdit(false);
    setDraftQuestions([createEmptyQuestion(1)]);
    setSectionMode('custom');
    setViewMode('builder');
  };

  const openEditBuilder = (survey: SurveyListItemDTO) => {
    onError(null);
    setEditingSurveyId(survey.id);
    setTitle(survey.title);
    setDescription(survey.description);
    setTargetAudience(survey.targetAudience);
    setTargetUserIds(Array.isArray(survey.targetUserIds) ? [...survey.targetUserIds] : []);
    setIsActive(survey.isActive);
    setShowAsPopup(survey.showAsPopup);
    setAllowEdit(survey.allowEdit);
    setDraftQuestions(
      survey.questions.length > 0
        ? survey.questions.map((q) => ({
            localId: `q-${q.id}`,
            id: q.id,
            questionText: q.questionText,
            questionType: q.questionType,
            optionsJson:
              Array.isArray(q.optionsJson) && q.optionsJson.length > 0
                ? [...q.optionsJson]
                : ['Option 1', 'Option 2'],
            isRequired: q.isRequired,
          }))
        : [createEmptyQuestion(1)]
    );
    setSectionMode('custom');
    setViewMode('builder');
  };

  const loadStarterTemplate = () => {
    setTitle('Student Study Experience & Weekly Check-In');
    setDescription(
      'Help SatlyPrep instructors understand your current prep pace, toughest SAT topics, and what resources help you most.'
    );
    setDraftQuestions([
      {
        localId: `tpl-1-${Date.now()}`,
        questionText: 'How confident do you feel about your upcoming SAT test date?',
        questionType: 'rating',
        optionsJson: [],
        isRequired: true,
      },
      {
        localId: `tpl-2-${Date.now()}`,
        questionText: 'Which SAT domain feels most challenging right now?',
        questionType: 'single_choice',
        optionsJson: [
          'Algebra & Linear Equations',
          'Problem-Solving & Data Analysis',
          'Geometry & Trigonometry',
          'Reading Craft & Structure',
          'Standard English Conventions',
        ],
        isRequired: true,
      },
      {
        localId: `tpl-3-${Date.now()}`,
        questionText: 'Which study tools do you use most on SatlyPrep?',
        questionType: 'multiple_choice',
        optionsJson: [
          'Question Bank',
          'FLASH Timed Drills',
          'Full-Length Adaptive Tests',
          'Daily Warm-Up Challenges',
          'Study Planner',
        ],
        isRequired: true,
      },
      {
        localId: `tpl-4-${Date.now()}`,
        questionText: 'Any specific topic, score goal obstacle, or feature request?',
        questionType: 'long_text',
        optionsJson: [],
        isRequired: false,
      },
    ]);
  };

  const openSurveySummary = async (surveyId: number) => {
    onError(null);
    setLoadingSummary(true);
    setSectionMode('custom');
    setViewMode('summary');
    setRespSearch('');
    setExpandedResponseIds([]);
    setExpandAllResponses(false);
    try {
      const res = await apiFetch<SurveyFullSummaryDTO>(
        `/api/admin/surveys/${surveyId}/summary`
      );
      setSummary(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load survey brief.');
      setViewMode('list');
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleSaveSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);

    if (title.trim().length < 2) {
      onError('Please enter a survey title.');
      return;
    }

    if (targetAudience === 'specific_users' && targetUserIds.length === 0) {
      onError('Please select at least one user for a specific-users survey.');
      return;
    }

    for (let i = 0; i < draftQuestions.length; i++) {
      const q = draftQuestions[i];
      if (q.questionText.trim().length < 2) {
        onError(`Question #${i + 1} needs a question prompt.`);
        return;
      }
      if (q.questionType === 'single_choice' || q.questionType === 'multiple_choice') {
        const validOpts = Array.from(
          new Set(q.optionsJson.map((o) => o.trim()).filter(Boolean))
        );
        if (validOpts.length < 2) {
          onError(`Question #${i + 1} needs at least 2 non-empty options.`);
          return;
        }
      }
    }

    setSavingBuilder(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        targetAudience,
        targetUserIds: targetAudience === 'specific_users' ? targetUserIds : [],
        isActive,
        showAsPopup,
        allowEdit,
        questions: draftQuestions.map((q) => ({
          ...(q.id ? { id: q.id } : {}),
          questionText: q.questionText.trim(),
          questionType: q.questionType,
          optionsJson:
            q.questionType === 'single_choice' || q.questionType === 'multiple_choice'
              ? Array.from(new Set(q.optionsJson.map((o) => o.trim()).filter(Boolean)))
              : [],
          isRequired: q.isRequired,
        })),
      };

      if (editingSurveyId) {
        await apiFetch(`/api/admin/surveys/${editingSurveyId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onNotice('Survey updated.');
      } else {
        await apiFetch('/api/admin/surveys', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotice('Survey created and ready for respondents.');
      }

      window.dispatchEvent(new CustomEvent('satly:surveys-updated'));
      await loadSurveys();
      setViewMode('list');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save survey.');
    } finally {
      setSavingBuilder(false);
    }
  };

  const toggleSurveyActive = async (survey: SurveyListItemDTO) => {
    setBusyId(survey.id);
    onError(null);
    try {
      await apiFetch(`/api/admin/surveys/${survey.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !survey.isActive }),
      });
      window.dispatchEvent(new CustomEvent('satly:surveys-updated'));
      await loadSurveys();
      onNotice(survey.isActive ? 'Survey paused.' : 'Survey activated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update survey status.');
    } finally {
      setBusyId(null);
    }
  };

  const deleteSurvey = async (surveyId: number) => {
    setBusyId(surveyId);
    onError(null);
    try {
      await apiFetch(`/api/admin/surveys/${surveyId}`, { method: 'DELETE' });
      window.dispatchEvent(new CustomEvent('satly:surveys-updated'));
      setConfirmDeleteId(null);
      await loadSurveys();
      onNotice('Survey deleted.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete survey.');
    } finally {
      setBusyId(null);
    }
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draftQuestions.length) return;
    setDraftQuestions((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const duplicateQuestion = (idx: number) => {
    setDraftQuestions((prev) => {
      const src = prev[idx];
      const copy: DraftQuestion = {
        localId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        questionText: src.questionText,
        questionType: src.questionType,
        optionsJson: [...src.optionsJson],
        isRequired: src.isRequired,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const exportSurveyCsv = (s: SurveyFullSummaryDTO) => {
    const rows = s.responses.map((r) => {
      const record: Record<string, string> = {
        Member: `#${r.memberNumber ?? r.userId}`,
        Name: r.displayName,
        Email: r.email,
        Role: r.role,
        Grade: r.gradeLevel || '',
        TargetScore: r.targetScore ? String(r.targetScore) : '',
        SubmittedAt: new Date(r.submittedAt).toISOString(),
      };
      r.formattedAnswers.forEach((ans, i) => {
        record[`Q${i + 1}: ${ans.questionText}`] = ans.displayValue;
      });
      return record;
    });
    const csv = Papa.unparse(rows, { escapeFormulae: CSV_FORMULA_PATTERN });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${s.survey.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-responses.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredResponses = (summary?.responses || []).filter((r) => {
    if (!respSearch.trim()) return true;
    const q = respSearch.toLowerCase();
    return (
      r.displayName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.formattedAnswers.some((a) => a.displayValue.toLowerCase().includes(q))
    );
  });

  const filteredOnboardingRespondents = (onboardingSummary?.respondents || []).filter((r) => {
    if (!onboardingSearch.trim()) return true;
    const q = onboardingSearch.toLowerCase();
    return (
      r.displayName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.gradeLevel || '').toLowerCase().includes(q) ||
      (r.examDate || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Sub-mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setSectionMode('custom');
              setViewMode('list');
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              sectionMode === 'custom'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Custom Admin Surveys ({surveys.length})
          </button>
          <button
            type="button"
            onClick={() => setSectionMode('onboarding')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              sectionMode === 'onboarding'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Student Onboarding Brief &amp; PDF
          </button>
        </div>

        {sectionMode === 'custom' && viewMode === 'list' && (
          <button
            type="button"
            onClick={openNewBuilder}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Create Full Survey</span>
          </button>
        )}
      </div>

      {/* ============================================================
          SECTION A: CUSTOM ADMIN SURVEYS
          ============================================================ */}
      {sectionMode === 'custom' && viewMode === 'list' && (
        <div className="space-y-4">
          {loadingList ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading surveys...
            </div>
          ) : surveys.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
              <ClipboardList className="h-8 w-8 text-blue-600 dark:text-blue-400 mx-auto" />
              <div>
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  No Custom Surveys Yet
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                  Build multi-question surveys (single/multiple choice, 1–5 ratings, numeric, and open-ended feedback), view a concise brief of answers, and export full PDF reports.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewBuilder}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                <span>Create Your First Survey</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {surveys.map((s) => {
                const ratePct =
                  s.eligibleCount > 0
                    ? Math.min(100, Math.round((s.responseCount / s.eligibleCount) * 100))
                    : 0;
                return (
                  <div
                    key={s.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={`font-semibold ${
                            s.isActive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {s.isActive ? 'Active' : 'Paused'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {s.targetAudience === 'all'
                            ? 'All Users'
                            : s.targetAudience === 'specific_users'
                            ? `Specific Users (${s.targetUserIds?.length ?? s.eligibleCount})`
                            : 'Students Only'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{s.showAsPopup ? 'Auto Pop-Out' : 'Settings Only'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {s.questionCount} question{s.questionCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <h3 className="text-base font-display font-bold text-slate-900 dark:text-white truncate">
                        {s.title}
                      </h3>
                      {s.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {s.description}
                        </p>
                      )}
                      {s.targetAudience === 'specific_users' && s.targetUsers && s.targetUsers.length > 0 && (
                        <p className="text-[11px] text-blue-700 dark:text-blue-300 truncate">
                          Sent to:{' '}
                          {s.targetUsers
                            .slice(0, 4)
                            .map((u) => `${u.displayName} (${u.email})`)
                            .join(', ')}
                          {s.targetUsers.length > 4
                            ? ` +${s.targetUsers.length - 4} more`
                            : ''}
                        </p>
                      )}
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-0.5">
                        {s.responseCount} / {s.eligibleCount} responded ({ratePct}%) · Created{' '}
                        {new Date(s.createdAt).toLocaleDateString()}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openSurveySummary(s.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                        <span>Brief &amp; PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('satly:open-custom-survey', {
                              detail: { surveyId: s.id, survey: { ...s, myResponse: null } },
                            })
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditBuilder(s)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => toggleSurveyActive(s)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {s.isActive ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-500" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>

                      {confirmDeleteId === s.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => deleteSurvey(s.id)}
                            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          aria-label={`Delete ${s.title}`}
                          className="p-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          BUILDER VIEW (CREATE / EDIT FULL SURVEY)
          ============================================================ */}
      {sectionMode === 'custom' && viewMode === 'builder' && (
        <form
          onSubmit={handleSaveSurvey}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label="Back to surveys"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {editingSurveyId ? 'Edit Custom Survey' : 'Create Full Survey'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Design multi-question forms with choice, rating, numeric, and written prompts.
                </p>
              </div>
            </div>

            {!editingSurveyId && (
              <button
                type="button"
                onClick={loadStarterTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-semibold whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Load Sample Template</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Survey Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Mid-Semester SAT Prep Feedback Survey"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Description / Instructions for Students
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Briefly explain why you're collecting these answers and how long it takes..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Target Audience
                </label>
                <select
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value as SurveyTargetAudience)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                >
                  <option value="students">Students Only</option>
                  <option value="all">All Users (Students &amp; Admins)</option>
                  <option value="specific_users">Specific Users (Select Accounts)</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  <strong className="block text-slate-800 dark:text-slate-100">
                    Active (Accepting Responses)
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Survey is live for eligible accounts.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAsPopup}
                  onChange={(e) => setShowAsPopup(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  <strong className="block text-slate-800 dark:text-slate-100">
                    Automatic Pop-Out Survey
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Prompts unanswered students automatically after onboarding.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowEdit}
                  onChange={(e) => setAllowEdit(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  <strong className="block text-slate-800 dark:text-slate-100">
                    Allow Editing After Submission
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Students can revise their answers in Account Settings.
                  </span>
                </span>
              </label>
            </div>
          </div>

          {targetAudience === 'specific_users' && (
            <AdminUserPicker
              selectedIds={targetUserIds}
              onChange={setTargetUserIds}
              disabled={savingBuilder}
              label="Survey Recipients (Only selected users will receive this survey)"
            />
          )}

          {/* Questions List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                Survey Questions ({draftQuestions.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setDraftQuestions((prev) => [...prev, createEmptyQuestion(prev.length + 1)])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Question</span>
              </button>
            </div>

            {draftQuestions.map((q, idx) => {
              const isChoice =
                q.questionType === 'single_choice' || q.questionType === 'multiple_choice';
              return (
                <div
                  key={q.localId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/30"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      Question {String(idx + 1).padStart(2, '0')}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 mr-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.isRequired}
                          onChange={(e) =>
                            setDraftQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, isRequired: e.target.checked } : item
                              )
                            )
                          }
                        />
                        <span>Required</span>
                      </label>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveQuestion(idx, -1)}
                        aria-label="Move question up"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 hover:bg-white dark:hover:bg-slate-800"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === draftQuestions.length - 1}
                        onClick={() => moveQuestion(idx, 1)}
                        aria-label="Move question down"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 hover:bg-white dark:hover:bg-slate-800"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateQuestion(idx)}
                        aria-label="Duplicate question"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={draftQuestions.length <= 1}
                        onClick={() =>
                          setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove question"
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 disabled:opacity-35 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-8">
                      <input
                        type="text"
                        required
                        maxLength={600}
                        value={q.questionText}
                        onChange={(e) =>
                          setDraftQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, questionText: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Enter survey question prompt..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <select
                        value={q.questionType}
                        onChange={(e) =>
                          setDraftQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    questionType: e.target.value as SurveyQuestionType,
                                    optionsJson:
                                      item.optionsJson.length >= 2
                                        ? item.optionsJson
                                        : ['Option 1', 'Option 2'],
                                  }
                                : item
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                      >
                        {QUESTION_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isChoice && (
                    <div className="space-y-2 pt-1 pl-1">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Choices ({q.questionType === 'multiple_choice' ? 'Checkboxes' : 'Single Radio'})
                      </div>
                      {q.optionsJson.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-400 w-5 text-right tabular-nums">
                            {optIdx + 1}.
                          </span>
                          <input
                            type="text"
                            maxLength={200}
                            value={opt}
                            onChange={(e) =>
                              setDraftQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        optionsJson: item.optionsJson.map((o, oi) =>
                                          oi === optIdx ? e.target.value : o
                                        ),
                                      }
                                    : item
                                )
                              )
                            }
                            placeholder={`Option ${optIdx + 1}`}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                          />
                          <button
                            type="button"
                            disabled={q.optionsJson.length <= 2}
                            onClick={() =>
                              setDraftQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        optionsJson: item.optionsJson.filter(
                                          (_, oi) => oi !== optIdx
                                        ),
                                      }
                                    : item
                                )
                              )
                            }
                            aria-label="Remove option"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setDraftQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    optionsJson: [
                                      ...item.optionsJson,
                                      `Option ${item.optionsJson.length + 1}`,
                                    ],
                                  }
                                : item
                            )
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline pl-7"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Option</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={savingBuilder}
              onClick={() => setViewMode('list')}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBuilder}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {savingBuilder
                  ? 'Saving Survey...'
                  : editingSurveyId
                  ? 'Save Survey Changes'
                  : 'Publish Survey'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* ============================================================
          SUMMARY / BRIEF OF ANSWERS & PDF EXPORT VIEW
          ============================================================ */}
      {sectionMode === 'custom' && viewMode === 'summary' && (
        <div className="space-y-6">
          {loadingSummary || !summary ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading answer brief and full responses...
            </div>
          ) : (
            <>
              {/* Header + Actions */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-label="Back to survey list"
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 mt-0.5"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {summary.survey.isActive ? 'Active' : 'Paused'} ·{' '}
                        {summary.survey.targetAudience === 'all'
                          ? 'All Users'
                          : summary.survey.targetAudience === 'specific_users'
                          ? `Specific Users (${summary.survey.targetUserIds?.length ?? summary.stats.eligibleUsersCount})`
                          : 'Students Only'}{' '}
                        · {summary.survey.questionCount} Questions
                      </div>
                      <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                        {summary.survey.title}
                      </h2>
                      {summary.survey.description && (
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                          {summary.survey.description}
                        </p>
                      )}
                      {summary.survey.targetAudience === 'specific_users' &&
                        summary.survey.targetUsers &&
                        summary.survey.targetUsers.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {summary.survey.targetUsers.map((u) => (
                              <span
                                key={u.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-[11px] text-blue-800 dark:text-blue-200"
                              >
                                <span className="font-mono">#{u.memberNumber ?? u.id}</span>
                                <span>{u.displayName}</span>
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('satly:open-custom-survey', {
                            detail: {
                              surveyId: summary.survey.id,
                              survey: { ...summary.survey, myResponse: null },
                            },
                          })
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Preview Popup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportSurveyCsv(summary)}
                      disabled={summary.responses.length === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadCustomSurveyPdf(summary)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                    >
                      <FileDown className="h-4 w-4" />
                      <span>Download Full Details PDF</span>
                    </button>
                  </div>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Total Responses
                    </div>
                    <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
                      {summary.stats.totalResponses}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Eligible Audience
                    </div>
                    <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
                      {summary.stats.eligibleUsersCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Response Rate
                    </div>
                    <div className="text-2xl font-display font-bold tabular-nums mt-1 text-blue-600 dark:text-blue-400">
                      {summary.stats.responseRatePct}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Last Submission
                    </div>
                    <div className="text-sm font-semibold tabular-nums mt-2 text-slate-900 dark:text-white">
                      {summary.stats.lastSubmittedAt
                        ? new Date(summary.stats.lastSubmittedAt).toLocaleDateString()
                        : 'No submissions'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Brief of Answers */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                      Brief of Answers
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Executive summary aggregated across all {summary.stats.totalResponses} submitted response
                      {summary.stats.totalResponses === 1 ? '' : 's'}.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {summary.questionBriefs.map((b, idx) => (
                    <div key={b.questionId} className="py-5 first:pt-1 last:pb-1 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            Question {String(idx + 1).padStart(2, '0')} ·{' '}
                            {questionTypeLabel(b.questionType)} · {b.answeredCount} answered
                            {b.skippedCount > 0 ? ` · ${b.skippedCount} skipped` : ''}
                          </div>
                          <h4 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                            {b.questionText}
                          </h4>
                        </div>
                        {b.topOption && (
                          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                            Top choice: {b.topOption}
                          </span>
                        )}
                      </div>

                      {b.answeredCount === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                          No answers recorded for this question yet.
                        </p>
                      ) : b.optionStats ? (
                        <div className="space-y-2.5 max-w-2xl">
                          {b.optionStats.map((opt) => (
                            <div key={opt.option} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                  {opt.option}
                                </span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {opt.count} ({opt.pct}%)
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                                  style={{ width: `${opt.pct}%` }}
                                />
                              </div>
                              {opt.emails && opt.emails.length > 0 && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                                  {opt.emails.join(', ')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : b.ratingStats ? (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center max-w-2xl">
                          <div className="sm:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-center">
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              Average Rating
                            </div>
                            <div className="inline-flex items-center gap-1.5 text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
                              <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
                              <span>{b.ratingStats.average ?? '—'}</span>
                              <span className="text-xs text-slate-400 font-normal">/ 5</span>
                            </div>
                          </div>
                          <div className="sm:col-span-8 space-y-2">
                            {b.ratingStats.distribution.map((d) => (
                              <div key={d.rating} className="space-y-0.5">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="w-8 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                    {d.rating}★
                                  </span>
                                  <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-amber-500"
                                      style={{ width: `${d.pct}%` }}
                                    />
                                  </div>
                                  <span className="w-16 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                    {d.count} ({d.pct}%)
                                  </span>
                                </div>
                                {d.emails && d.emails.length > 0 && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pl-10 break-all">
                                    {d.emails.join(', ')}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : b.numberStats ? (
                        <div className="space-y-3 max-w-xl">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                              <div className="text-slate-500 dark:text-slate-400">Average</div>
                              <div className="text-base font-mono font-bold tabular-nums mt-0.5">
                                {b.numberStats.average ?? '—'}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                              <div className="text-slate-500 dark:text-slate-400">Median</div>
                              <div className="text-base font-mono font-bold tabular-nums mt-0.5">
                                {b.numberStats.median ?? '—'}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                              <div className="text-slate-500 dark:text-slate-400">Minimum</div>
                              <div className="text-base font-mono font-bold tabular-nums mt-0.5">
                                {b.numberStats.min ?? '—'}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                              <div className="text-slate-500 dark:text-slate-400">Maximum</div>
                              <div className="text-base font-mono font-bold tabular-nums mt-0.5">
                                {b.numberStats.max ?? '—'}
                              </div>
                            </div>
                          </div>
                          {b.numberStats.entries && b.numberStats.entries.length > 0 && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                              {b.numberStats.entries.map((e, i) => (
                                <div key={`${e.email}-${i}`}>
                                  {e.email}: <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{e.value}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : b.textHighlights && b.textHighlights.length > 0 ? (
                        <div className="space-y-2 max-w-3xl">
                          {b.textHighlights.slice(0, 6).map((item) => (
                            <div
                              key={`${item.userId}-${item.submittedAt}`}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs"
                            >
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {item.displayName} ·{' '}
                                <span className="font-normal text-slate-500 dark:text-slate-400">{item.email}</span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-300 mt-1 whitespace-pre-wrap">
                                {item.text}
                              </p>
                            </div>
                          ))}
                          {b.textHighlights.length > 6 && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              +{b.textHighlights.length - 6} more written response(s) in Full Student Responses and PDF.
                            </p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>

              {/* Full Individual Student Responses */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                      Full Individual Student Responses ({filteredResponses.length})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click any student row to inspect every answer, or download the full details PDF above.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-60">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Search student or answer..."
                        value={respSearch}
                        onChange={(e) => setRespSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </div>
                    {filteredResponses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = !expandAllResponses;
                          setExpandAllResponses(next);
                          setExpandedResponseIds(
                            next ? filteredResponses.map((r) => r.id) : []
                          );
                        }}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {expandAllResponses ? 'Collapse All' : 'Expand All'}
                      </button>
                    )}
                  </div>
                </div>

                {filteredResponses.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                    No matching student submissions yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {filteredResponses.map((r) => {
                      const isExpanded = expandedResponseIds.includes(r.id);
                      return (
                        <div key={r.id} className="bg-white dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedResponseIds((prev) =>
                                prev.includes(r.id)
                                  ? prev.filter((id) => id !== r.id)
                                  : [...prev, r.id]
                              )
                            }
                            className="w-full px-4 py-3 text-left flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                                  #{r.memberNumber ?? r.userId}
                                </span>
                                {r.displayName}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {r.email}
                                {r.gradeLevel ? ` · ${r.gradeLevel}` : ''}
                                {r.targetScore ? ` · Goal: ${r.targetScore}` : ''}
                              </div>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                              {new Date(r.submittedAt).toLocaleString()} ·{' '}
                              <span className="text-blue-600 dark:text-blue-400 font-sans font-semibold">
                                {isExpanded ? 'Hide Details' : 'View Answers'}
                              </span>
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-1 border-t border-slate-100 dark:border-slate-800/70 bg-slate-50/50 dark:bg-slate-950/30 space-y-2">
                              {r.formattedAnswers.map((ans, qIdx) => (
                                <div
                                  key={ans.questionId}
                                  className="py-1.5 border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/70 text-xs"
                                >
                                  <div className="font-semibold text-slate-600 dark:text-slate-400">
                                    Q{qIdx + 1}. {ans.questionText}
                                  </div>
                                  <div className="text-slate-900 dark:text-slate-100 mt-0.5 whitespace-pre-wrap font-medium">
                                    {ans.displayValue}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* ============================================================
          SECTION B: ONBOARDING STUDY SURVEY BRIEF & PDF
          ============================================================ */}
      {sectionMode === 'onboarding' && (
        <div className="space-y-6">
          {loadingOnboarding || !onboardingSummary ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading Student Onboarding Survey brief...
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Built-in Student Setup Survey · Username, SAT Exam Date, Score Goals &amp; Study Pace
                    </div>
                    <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                      Student Study Onboarding Brief
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={loadOnboardingSummary}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadOnboardingSurveyPdf(onboardingSummary)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
                    >
                      <FileDown className="h-4 w-4" />
                      <span>Download Full Details PDF</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {[
                    {
                      label: 'Completed',
                      value: `${onboardingSummary.stats.completedCount}/${onboardingSummary.stats.totalUsers}`,
                    },
                    {
                      label: 'Completion Rate',
                      value: `${onboardingSummary.stats.completionRatePct}%`,
                    },
                    {
                      label: 'Avg Wanted Score',
                      value: onboardingSummary.stats.avgTargetScore ?? '—',
                    },
                    {
                      label: 'Avg Last Score',
                      value: onboardingSummary.stats.avgPreviousScore ?? '—',
                    },
                    {
                      label: 'Avg Hours / Wk',
                      value:
                        onboardingSummary.stats.avgWeeklyHours !== null
                          ? `${onboardingSummary.stats.avgWeeklyHours}h`
                          : '—',
                    },
                    {
                      label: 'Avg Daily Goal',
                      value:
                        onboardingSummary.stats.avgDailyGoal !== null
                          ? `${onboardingSummary.stats.avgDailyGoal} Qs`
                          : '—',
                    },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5"
                    >
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {kpi.label}
                      </div>
                      <div className="text-lg font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
                        {kpi.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Brief Breakdown Grids */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[
                  { title: 'Next SAT Exam Dates', rows: onboardingSummary.breakdowns.examDates },
                  { title: 'Primary Focus Section', rows: onboardingSummary.breakdowns.focusSections },
                  { title: 'Grade Levels', rows: onboardingSummary.breakdowns.gradeLevels },
                  { title: 'Wanted Score Bands', rows: onboardingSummary.breakdowns.scoreBands },
                ].map((block) => (
                  <div
                    key={block.title}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                  >
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                      {block.title}
                    </h3>
                    {block.rows.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">No completed responses yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {block.rows.map((r) => (
                          <div key={r.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-700 dark:text-slate-200 font-medium truncate pr-2">
                                {r.label}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                {r.count} ({r.pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                                style={{ width: `${r.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Full Student Onboarding Details Table */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <span>
                      Full Student Onboarding Roster ({filteredOnboardingRespondents.length})
                    </span>
                  </h3>
                  <div className="relative w-64">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Filter by username, email, grade..."
                      value={onboardingSearch}
                      onChange={(e) => setOnboardingSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-3">User</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 pr-3">Exam Day</th>
                        <th className="py-2.5 pr-3 text-right">Wanted</th>
                        <th className="py-2.5 pr-3 text-right">Last</th>
                        <th className="py-2.5 pr-3">Grade / Focus</th>
                        <th className="py-2.5 text-right">Hrs/Wk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {filteredOnboardingRespondents.map((r) => (
                        <tr key={r.userId}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              #{r.memberNumber} · {r.displayName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.email}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`font-semibold ${
                                r.onboardingCompleted
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {r.onboardingCompleted ? 'Completed' : 'Pending'}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {r.examDate ? formatExamDateDisplay(r.examDate) : 'Undecided'}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">
                            {r.targetScore}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {r.previousScore ?? '—'}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div>{r.gradeLevel || '—'}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                              {r.focusSection || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {r.weeklyStudyHours ? `${r.weeklyStudyHours}h` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
