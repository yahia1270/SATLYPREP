import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  EXPECTED_TIME_MAX_SEC,
  EXPECTED_TIME_MIN_SEC,
  SKILL_TAG_MAX_LENGTH,
  defaultExpectedTimeSec,
} from '../lib/skillPacing.ts';
import {
  QUESTION_APPROVAL_APPROVED,
  QUESTION_APPROVAL_WAITING,
  type QuestionApprovalStatus,
} from '../lib/questionApproval.ts';
import {
  SPR_QUESTION_TYPE,
  isSprQuestionType,
  joinAcceptedAnswers,
  splitAcceptedAnswers,
  validateAcceptedAnswers,
} from '../lib/studentProducedResponse.ts';
import {
  getVideoEmbedUrl,
  hasDesmosGuide,
  isSafeDesmosMediaUrl,
  resolveDesmosMediaKind,
} from '../lib/desmosGuide.ts';
import {
  compressDesmosImage,
  type CompressedDesmosImage,
} from '../lib/compressDesmosImage.ts';
import { uploadDesmosMediaToCloudStorage } from '../lib/desmosStorageUpload.ts';
import { AlertCircle, Download, Lightbulb, Loader2, Pencil, Sparkles, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { MathText } from './MathText.tsx';

export interface CurriculumData {
  subjects: Array<{ id: number; slug: string; name: string }>;
  domains: Array<{ id: number; subjectId: number; slug: string; name: string }>;
  topics: Array<{
    id: number;
    subjectId: number;
    domainId: number;
    slug: string;
    name: string;
    description: string;
    sortOrder: number;
  }>;
}

export interface EditableAdminQuestion {
  id: number;
  code: string;
  subjectId: number;
  domainId: number;
  topicId: number;
  subjectName: string;
  domainName: string;
  topicName: string;
  subtopic?: string | null;
  difficulty: 'easy' | 'medium' | 'hard' | 'boss';
  passageText: string | null;
  promptText: string;
  diagramUrl: string | null;
  questionType?: string;
  /** "A"–"D" for multiple choice; "|"-separated accepted answers for grid-in questions. */
  correctChoice: string;
  explanation: string;
  hint?: string | null;
  skillTag?: string | null;
  expectedTimeSec?: number | null;
  hasDesmosGuide?: boolean;
  desmosImageUrl?: string | null;
  desmosGuideText?: string | null;
  desmosGuideMediaUrl?: string | null;
  desmosGuideMediaType?: 'image' | 'video' | null;
  desmosMediaPreviewUrl?: string | null;
  isPublished: boolean;
  approvalStatus?: QuestionApprovalStatus;
  isPremium: boolean;
  choices: Array<{
    label: 'A' | 'B' | 'C' | 'D';
    choiceText: string;
    wrongExplanation: string | null;
  }>;
}

interface AdminQuestionEditModalProps {
  questionId?: number | null;
  initialQuestion?: Partial<EditableAdminQuestion> | null;
  curriculum?: CurriculumData | null;
  onClose: () => void;
  onSaved: (question: EditableAdminQuestion) => void;
}

interface ChoiceDraft {
  label: 'A' | 'B' | 'C' | 'D';
  choiceText: string;
  wrongExplanation: string;
}

function isSafeClientUrl(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const LABELS: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

export function AdminQuestionEditModal({
  questionId,
  initialQuestion,
  curriculum: propCurriculum,
  onClose,
  onSaved,
}: AdminQuestionEditModalProps) {
  const { apiFetch } = useAuth();
  const [curriculum, setCurriculum] = useState<CurriculumData | null>(propCurriculum ?? null);
  const [loading, setLoading] = useState(Boolean(questionId) || !propCurriculum);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState(initialQuestion?.code || '');
  const [subjectId, setSubjectId] = useState<number>(initialQuestion?.subjectId || 0);
  const [domainId, setDomainId] = useState<number>(initialQuestion?.domainId || 0);
  const [topicId, setTopicId] = useState<number>(initialQuestion?.topicId || 0);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard' | 'boss'>(
    initialQuestion?.difficulty || 'medium'
  );
  const [questionType, setQuestionType] = useState<'multiple_choice' | 'student_produced_response'>(
    isSprQuestionType(initialQuestion?.questionType) ? SPR_QUESTION_TYPE : 'multiple_choice'
  );
  const isSpr = questionType === SPR_QUESTION_TYPE;
  const [correctChoice, setCorrectChoice] = useState<'A' | 'B' | 'C' | 'D'>(
    /^[ABCD]$/.test(initialQuestion?.correctChoice || '')
      ? (initialQuestion!.correctChoice as 'A' | 'B' | 'C' | 'D')
      : 'A'
  );
  const [acceptedAnswersText, setAcceptedAnswersText] = useState<string>(
    isSprQuestionType(initialQuestion?.questionType)
      ? splitAcceptedAnswers(initialQuestion?.correctChoice).join(', ')
      : ''
  );
  const [diagramAlt, setDiagramAlt] = useState('');
  const [diagramUploading, setDiagramUploading] = useState(false);
  const diagramFileRef = useRef<HTMLInputElement | null>(null);
  const [approvalStatus, setApprovalStatus] = useState<QuestionApprovalStatus>(
    initialQuestion?.approvalStatus === QUESTION_APPROVAL_WAITING
      ? QUESTION_APPROVAL_WAITING
      : QUESTION_APPROVAL_APPROVED
  );
  const [isPublished, setIsPublished] = useState<boolean>(
    initialQuestion?.approvalStatus === QUESTION_APPROVAL_WAITING
      ? false
      : initialQuestion?.isPublished ?? true
  );
  const [isPremium, setIsPremium] = useState<boolean>(initialQuestion?.isPremium ?? false);
  const [diagramUrl, setDiagramUrl] = useState<string>(initialQuestion?.diagramUrl || '');
  const [diagramPreviewFailed, setDiagramPreviewFailed] = useState(false);
  const [passageText, setPassageText] = useState<string>(initialQuestion?.passageText || '');
  const [promptText, setPromptText] = useState<string>(initialQuestion?.promptText || '');
  const [explanation, setExplanation] = useState<string>(initialQuestion?.explanation || '');
  const [hint, setHint] = useState<string>(initialQuestion?.hint || '');
  const [skillTag, setSkillTag] = useState<string>(initialQuestion?.skillTag || '');
  const [expectedTimeText, setExpectedTimeText] = useState<string>(
    initialQuestion?.expectedTimeSec ? String(initialQuestion.expectedTimeSec) : ''
  );
  const [desmosGuideText, setDesmosGuideText] = useState<string>(
    initialQuestion?.desmosGuideText || ''
  );
  const [desmosGuideMediaUrl, setDesmosGuideMediaUrl] = useState<string>(
    initialQuestion?.desmosImageUrl || initialQuestion?.desmosGuideMediaUrl || ''
  );
  const [desmosGuideMediaType, setDesmosGuideMediaType] = useState<'' | 'image' | 'video'>(
    initialQuestion?.desmosGuideMediaType === 'image' ||
      initialQuestion?.desmosGuideMediaType === 'video'
      ? initialQuestion.desmosGuideMediaType
      : ''
  );
  const [desmosMediaUploading, setDesmosMediaUploading] = useState(false);
  const [desmosMediaPreviewFailed, setDesmosMediaPreviewFailed] = useState(false);
  // Short-lived signed URL used only to preview media stored as an internal /media/ reference.
  const [desmosSignedPreview, setDesmosSignedPreview] = useState<string | null>(
    initialQuestion?.desmosMediaPreviewUrl ?? null
  );
  const [compressedDesmosStats, setCompressedDesmosStats] = useState<CompressedDesmosImage | null>(
    null
  );
  const desmosMediaFileRef = useRef<HTMLInputElement | null>(null);
  const [choices, setChoices] = useState<ChoiceDraft[]>(() =>
    LABELS.map((lbl) => {
      const found = initialQuestion?.choices?.find((c) => c.label === lbl);
      return {
        label: lbl,
        choiceText: found?.choiceText || '',
        wrongExplanation: found?.wrongExplanation || '',
      };
    })
  );

  useEffect(() => {
    if (propCurriculum) {
      setCurriculum(propCurriculum);
    }
  }, [propCurriculum]);

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [curRes, qRes] = await Promise.all([
          propCurriculum
            ? Promise.resolve(propCurriculum)
            : apiFetch<CurriculumData>('/api/admin/curriculum'),
          questionId
            ? apiFetch<{ question: EditableAdminQuestion }>(`/api/admin/questions/${questionId}`)
            : Promise.resolve(null),
        ]);

        if (cancelled) return;
        setCurriculum(curRes);

        if (qRes?.question) {
          const q = qRes.question;
          setCode(q.code);
          setSubjectId(q.subjectId);
          setDomainId(q.domainId);
          setTopicId(q.topicId);
          setDifficulty(q.difficulty);
          if (isSprQuestionType(q.questionType)) {
            setQuestionType(SPR_QUESTION_TYPE);
            setAcceptedAnswersText(splitAcceptedAnswers(q.correctChoice).join(', '));
          } else {
            setQuestionType('multiple_choice');
            if (/^[ABCD]$/.test(q.correctChoice)) {
              setCorrectChoice(q.correctChoice as 'A' | 'B' | 'C' | 'D');
            }
          }
          const loadedApproval: QuestionApprovalStatus =
            q.approvalStatus === QUESTION_APPROVAL_WAITING
              ? QUESTION_APPROVAL_WAITING
              : QUESTION_APPROVAL_APPROVED;
          setApprovalStatus(loadedApproval);
          setIsPublished(loadedApproval === QUESTION_APPROVAL_WAITING ? false : q.isPublished);
          setIsPremium(q.isPremium);
          setDiagramUrl(q.diagramUrl || '');
          setDiagramPreviewFailed(false);
          setPassageText(q.passageText || '');
          setPromptText(q.promptText);
          setExplanation(q.explanation);
          setHint(q.hint || '');
          setSkillTag(q.skillTag || '');
          setExpectedTimeText(q.expectedTimeSec ? String(q.expectedTimeSec) : '');
          setDesmosGuideText(q.desmosGuideText || '');
          setDesmosGuideMediaUrl(q.desmosImageUrl || q.desmosGuideMediaUrl || '');
          setDesmosSignedPreview(q.desmosMediaPreviewUrl ?? null);
          setDesmosGuideMediaType(
            q.desmosGuideMediaType === 'image' || q.desmosGuideMediaType === 'video'
              ? q.desmosGuideMediaType
              : ''
          );
          setDesmosMediaPreviewFailed(false);
          setCompressedDesmosStats(null);
          setChoices(
            LABELS.map((lbl) => {
              const found = q.choices.find((c) => c.label === lbl);
              return {
                label: lbl,
                choiceText: found?.choiceText || '',
                wrongExplanation: found?.wrongExplanation || '',
              };
            })
          );
        } else if (!questionId && curRes.subjects.length > 0) {
          const fallbackSubj = initialQuestion?.subjectId || curRes.subjects[0].id;
          const fallbackDom =
            initialQuestion?.domainId ||
            curRes.domains.find((d) => d.subjectId === fallbackSubj)?.id ||
            0;
          const fallbackTop =
            initialQuestion?.topicId ||
            curRes.topics.find((t) => t.domainId === fallbackDom)?.id ||
            curRes.topics.find((t) => t.subjectId === fallbackSubj)?.id ||
            0;
          setSubjectId((prev) => prev || fallbackSubj);
          setDomainId((prev) => prev || fallbackDom);
          setTopicId((prev) => prev || fallbackTop);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load question details.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadData();
    return () => {
      cancelled = true;
    };
  }, [apiFetch, initialQuestion, propCurriculum, questionId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, saving]);

  const subjectDomains = useMemo(
    () => (curriculum ? curriculum.domains.filter((d) => d.subjectId === subjectId) : []),
    [curriculum, subjectId]
  );

  const filteredTopics = useMemo(() => {
    if (!curriculum) return [];
    const byDomain = curriculum.topics.filter(
      (t) => t.subjectId === subjectId && (domainId ? t.domainId === domainId : true)
    );
    if (byDomain.length > 0) return byDomain;
    return curriculum.topics.filter((t) => t.subjectId === subjectId);
  }, [curriculum, domainId, subjectId]);

  const safePreviewDiagram = useMemo(() => {
    const trimmed = diagramUrl.trim();
    if (!trimmed || !isSafeClientUrl(trimmed)) return null;
    return trimmed;
  }, [diagramUrl]);

  const safePreviewDesmosMedia = useMemo(() => {
    const trimmed = desmosGuideMediaUrl.trim();
    if (!trimmed || !isSafeDesmosMediaUrl(trimmed)) return null;
    const isStoredRef = trimmed.startsWith('/media/');
    if (isStoredRef && !desmosSignedPreview) return null;
    return {
      url: isStoredRef ? (desmosSignedPreview as string) : trimmed,
      embedUrl: isStoredRef ? null : getVideoEmbedUrl(trimmed),
      kind: resolveDesmosMediaKind(trimmed, desmosGuideMediaType || null),
    };
  }, [desmosGuideMediaType, desmosGuideMediaUrl, desmosSignedPreview]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const trimmedCode = code.trim();
    const trimmedPrompt = promptText.trim();
    const trimmedExplanation = explanation.trim();
    const trimmedDiagram = diagramUrl.trim();

    if (trimmedCode.length < 2) {
      setError('Question code must be at least 2 characters.');
      return;
    }
    if (!subjectId || !domainId || !topicId) {
      setError('Select a subject, domain, and topic.');
      return;
    }
    if (trimmedPrompt.length < 3) {
      setError('Prompt text must be at least 3 characters.');
      return;
    }
    if (trimmedExplanation.length < 3) {
      setError('Explanation must be at least 3 characters.');
      return;
    }
    if (trimmedDiagram && !isSafeClientUrl(trimmedDiagram)) {
      setError('Diagram URL must be an http(s) URL or a relative path starting with /.');
      return;
    }
    const trimmedDesmosMediaUrl = desmosGuideMediaUrl.trim();
    if (trimmedDesmosMediaUrl && !isSafeDesmosMediaUrl(trimmedDesmosMediaUrl)) {
      setError('Desmos guide media URL must be an http(s) URL or a relative path starting with /.');
      return;
    }
    const acceptedAnswers = acceptedAnswersText
      .split(/[,|;]/)
      .map((a) => a.trim())
      .filter(Boolean);
    if (isSpr) {
      const check = validateAcceptedAnswers(acceptedAnswers);
      if (!check.ok) {
        setError(check.error || 'Add at least one valid accepted answer.');
        return;
      }
    } else if (choices.some((c) => c.choiceText.trim().length === 0)) {
      setError('All four answer choices (A–D) must have text.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        code: trimmedCode,
        subjectId,
        domainId,
        topicId,
        difficulty,
        passageText: passageText.trim() || null,
        promptText: trimmedPrompt,
        diagramUrl: trimmedDiagram || null,
        questionType,
        correctChoice: isSpr ? joinAcceptedAnswers(acceptedAnswers) : correctChoice,
        ...(isSpr ? { acceptedAnswers } : {}),
        explanation: trimmedExplanation,
        hint: hint.trim() || null,
        skillTag: skillTag.trim() || null,
        expectedTimeSec: expectedTimeText.trim() || null,
        desmosImageUrl: trimmedDesmosMediaUrl || null,
        desmosGuideText: desmosGuideText.trim() || null,
        desmosGuideMediaUrl: trimmedDesmosMediaUrl || null,
        desmosGuideMediaType: trimmedDesmosMediaUrl
          ? desmosGuideMediaType || resolveDesmosMediaKind(trimmedDesmosMediaUrl)
          : null,
        approvalStatus,
        isPublished: approvalStatus === QUESTION_APPROVAL_WAITING ? false : isPublished,
        isPremium,
        choices: isSpr
          ? []
          : choices.map((c) => ({
              label: c.label,
              choiceText: c.choiceText.trim(),
              wrongExplanation:
                c.label === correctChoice ? null : c.wrongExplanation.trim() || null,
            })),
      };

      const res = questionId
        ? await apiFetch<{ question: EditableAdminQuestion }>(`/api/admin/questions/${questionId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ question: EditableAdminQuestion }>('/api/admin/questions', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      onSaved({
        ...res.question,
        hasDesmosGuide: hasDesmosGuide(res.question),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save question.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !saving && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={questionId ? `Edit question ${code || ''}` : 'New question'}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="modal-panel w-full max-w-3xl flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl text-slate-900 dark:text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="text-base sm:text-lg font-display font-bold truncate">
              {questionId ? `Edit Question${code ? ` · ${code}` : ''}` : 'New Question'}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close question editor"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading || !curriculum ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
              <span>Loading question editor...</span>
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Code
                  </label>
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Subject
                  </label>
                  <select
                    value={subjectId}
                    onChange={(e) => {
                      const nextSubjId = Number(e.target.value);
                      const nextDom = curriculum.domains.find((d) => d.subjectId === nextSubjId);
                      const nextTop = curriculum.topics.find((t) =>
                        nextDom ? t.domainId === nextDom.id : t.subjectId === nextSubjId
                      );
                      setSubjectId(nextSubjId);
                      setDomainId(nextDom?.id || 0);
                      setTopicId(nextTop?.id || 0);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {curriculum.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Domain
                  </label>
                  <select
                    value={domainId}
                    onChange={(e) => {
                      const nextDomId = Number(e.target.value);
                      const nextTop = curriculum.topics.find((t) => t.domainId === nextDomId);
                      setDomainId(nextDomId);
                      if (nextTop) setTopicId(nextTop.id);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {subjectDomains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Topic
                  </label>
                  <select
                    value={topicId}
                    onChange={(e) => {
                      const nextTopId = Number(e.target.value);
                      const matched = curriculum.topics.find((t) => t.id === nextTopId);
                      setTopicId(nextTopId);
                      if (matched) setDomainId(matched.domainId);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {filteredTopics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-skill-tag"
                    className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Skill Tag
                  </label>
                  <input
                    id="admin-skill-tag"
                    type="text"
                    maxLength={SKILL_TAG_MAX_LENGTH}
                    value={skillTag}
                    onChange={(e) => setSkillTag(e.target.value)}
                    placeholder="Blank = use the topic name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Used for the student weak-area report, e.g. "Count the solutions of a linear equation".
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="admin-expected-time"
                    className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Expected Time (seconds)
                  </label>
                  <input
                    id="admin-expected-time"
                    type="number"
                    inputMode="numeric"
                    min={EXPECTED_TIME_MIN_SEC}
                    max={EXPECTED_TIME_MAX_SEC}
                    step={1}
                    value={expectedTimeText}
                    onChange={(e) => setExpectedTimeText(e.target.value)}
                    placeholder={`Default ${defaultExpectedTimeSec(
                      curriculum?.subjects.find((s) => s.id === subjectId)?.slug,
                      difficulty
                    )}`}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Blank = SAT pace for this subject and difficulty.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Difficulty
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) =>
                      setDifficulty(e.target.value as 'easy' | 'medium' | 'hard' | 'boss')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                    <option value="boss">Boss</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Question Type
                  </label>
                  <select
                    value={questionType}
                    onChange={(e) =>
                      setQuestionType(e.target.value as 'multiple_choice' | 'student_produced_response')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="multiple_choice">Multiple choice (A–D)</option>
                    <option value={SPR_QUESTION_TYPE}>Student-produced response (grid-in)</option>
                  </select>
                </div>
                {isSpr ? (
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Accepted Answers
                    </label>
                    <input
                      type="text"
                      value={acceptedAnswersText}
                      onChange={(e) => setAcceptedAnswersText(e.target.value)}
                      placeholder="e.g. 1/2, 0.5"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Comma-separated. Equivalent forms (.5, 0.5, 1/2, 2/4) and correctly truncated/rounded decimals are accepted automatically.
                    </p>
                  </div>
                ) : (
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Correct Choice
                  </label>
                  <select
                    value={correctChoice}
                    onChange={(e) => setCorrectChoice(e.target.value as 'A' | 'B' | 'C' | 'D')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {LABELS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                )}
                <div className="flex flex-wrap items-end gap-4 pb-2 sm:col-span-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={approvalStatus === QUESTION_APPROVAL_WAITING}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setApprovalStatus(QUESTION_APPROVAL_WAITING);
                          setIsPublished(false);
                        } else {
                          setApprovalStatus(QUESTION_APPROVAL_APPROVED);
                        }
                      }}
                    />
                    <span className="font-medium text-amber-700 dark:text-amber-300">
                      Waiting for Approval
                    </span>
                  </label>
                  <label
                    className={`flex items-center gap-1.5 ${
                      approvalStatus === QUESTION_APPROVAL_WAITING
                        ? 'opacity-50 cursor-not-allowed'
                        : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={approvalStatus === QUESTION_APPROVAL_WAITING}
                      checked={approvalStatus === QUESTION_APPROVAL_WAITING ? false : isPublished}
                      onChange={(e) => setIsPublished(e.target.checked)}
                    />
                    <span>Published</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPremium}
                      onChange={(e) => setIsPremium(e.target.checked)}
                    />
                    <span>Premium</span>
                  </label>
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Diagram / Figure URL (Optional)
                </label>
                <input
                  type="text"
                  value={diagramUrl}
                  onChange={(e) => {
                    setDiagramUrl(e.target.value);
                    setDiagramPreviewFailed(false);
                  }}
                  placeholder="https://... or /images/..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={diagramAlt}
                    onChange={(e) => setDiagramAlt(e.target.value)}
                    placeholder="Alt text (describe the figure)"
                    aria-label="Diagram alt text"
                    className="flex-1 min-w-[12rem] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    ref={diagramFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    aria-label="Upload diagram image"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const resolvedAlt =
                        diagramAlt.trim().length >= 3
                          ? diagramAlt.trim()
                          : (file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ').trim() || 'Figure diagram');
                      if (file.size > 3 * 1024 * 1024) {
                        setError('Diagram images must be 3 MB or smaller.');
                        return;
                      }
                      setDiagramUploading(true);
                      setError(null);
                      try {
                        const dataUrl = await new Promise<string>((resolve, reject) => {
                          const reader = new FileReader();
                          reader.onload = () => resolve(String(reader.result));
                          reader.onerror = () => reject(new Error('Could not read the file.'));
                          reader.readAsDataURL(file);
                        });
                        const r = await apiFetch<{ url: string }>('/api/admin/question-diagrams', {
                          method: 'POST',
                          body: JSON.stringify({ dataUrl, altText: resolvedAlt }),
                        });
                        setDiagramUrl(r.url);
                        if (!diagramAlt.trim()) setDiagramAlt(resolvedAlt);
                        setDiagramPreviewFailed(false);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Diagram upload failed.');
                      } finally {
                        setDiagramUploading(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={diagramUploading}
                    onClick={() => diagramFileRef.current?.click()}
                    className="px-3 py-2 rounded-lg border border-blue-300 text-blue-700 dark:text-blue-300 font-semibold disabled:opacity-50"
                  >
                    {diagramUploading ? 'Uploading…' : 'Upload image'}
                  </button>
                </div>
                {diagramUrl.trim() && !safePreviewDiagram && (
                  <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                    Must be an http(s) URL or a relative path starting with /.
                  </p>
                )}
                {safePreviewDiagram && !diagramPreviewFailed && (
                  <div className="mt-2 rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50 dark:bg-slate-950">
                    <img
                      src={safePreviewDiagram}
                      alt="Diagram preview"
                      onError={() => setDiagramPreviewFailed(true)}
                      className="max-h-40 mx-auto object-contain"
                    />
                  </div>
                )}
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Passage Text (Optional · Supports LaTeX)
                </label>
                <textarea
                  rows={2}
                  value={passageText}
                  onChange={(e) => setPassageText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {passageText.trim() && (
                  <div className="mt-1.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
                      Preview:
                    </span>
                    <MathText text={passageText} />
                  </div>
                )}
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Prompt Text (Supports $...$, $$...$$, \(...\), \[...\], and \frac...)
                </label>
                <textarea
                  required
                  rows={2}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {promptText.trim() && (
                  <div className="mt-1.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
                      Preview:
                    </span>
                    <MathText text={promptText} />
                  </div>
                )}
              </div>

              <div className={`space-y-2 text-xs ${isSpr ? 'hidden' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Answer Choices &amp; Wrong-Choice Hints
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hints appear when a student picks an incorrect option in Practice
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {choices.map((c, idx) => {
                    const isCorrectOpt = c.label === correctChoice;
                    return (
                      <div
                        key={c.label}
                        className={`rounded-xl border p-3 space-y-2 ${
                          isCorrectOpt
                            ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/30 dark:bg-emerald-950/15'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <label className="font-semibold text-slate-700 dark:text-slate-200">
                            Choice {c.label}
                          </label>
                          {isCorrectOpt && (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              Correct Answer
                            </span>
                          )}
                        </div>
                        <input
                          required={!isSpr}
                          disabled={isSpr}
                          value={c.choiceText}
                          onChange={(e) =>
                            setChoices((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, choiceText: e.target.value } : x
                              )
                            )
                          }
                          placeholder={`Choice ${c.label} text...`}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        {c.choiceText.trim() && (
                          <div className="px-2 py-1 rounded bg-white dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                            <MathText text={c.choiceText} />
                          </div>
                        )}

                        {isCorrectOpt ? (
                          <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                            Correct choice — no wrong-answer hint needed.
                          </p>
                        ) : (
                          <div className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                            <label className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              <Lightbulb className="h-3 w-3 shrink-0" />
                              <span>Hint if student selects {c.label} (Optional · Supports LaTeX)</span>
                            </label>
                            <textarea
                              rows={2}
                              value={c.wrongExplanation}
                              onChange={(e) =>
                                setChoices((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, wrongExplanation: e.target.value } : x
                                  )
                                )
                              }
                              placeholder={`Explain why ${c.label} is a common trap or nudge the student...`}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            />
                            {c.wrongExplanation.trim() && (
                              <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-slate-700 dark:text-slate-300">
                                <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 mr-1">
                                  Hint Preview:
                                </span>
                                <MathText text={c.wrongExplanation} />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {isSpr && (
                <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="admin-spr-hint"
                      className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      <span>Student-Produced Response Hint (Optional · Supports LaTeX)</span>
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Shown when a student submits an incorrect grid-in answer (leave blank for automatic non-spoiler hints)
                    </span>
                  </div>
                  <textarea
                    id="admin-spr-hint"
                    rows={2}
                    value={hint}
                    onChange={(e) => setHint(e.target.value)}
                    placeholder="Guide the first step or warn about a common trap without giving away the answer..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  {hint.trim() && (
                    <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-950 border border-amber-200/70 dark:border-amber-900/50 text-slate-700 dark:text-slate-300">
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 mr-1.5">
                        Hint Preview:
                      </span>
                      <MathText text={hint} />
                    </div>
                  )}
                </div>
              )}

              <div className="text-xs">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Explanation (Supports $...$, $$...$$, \(...\), \[...\], and \frac...)
                </label>
                <textarea
                  required
                  rows={3}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="mt-1.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Explanation Preview
                  </div>
                  {explanation.trim() ? (
                    <MathText text={explanation} />
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500 italic">
                      Live LaTeX explanation preview will appear here as you type...
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-purple-200/80 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20 p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-purple-800 dark:text-purple-200">
                    <Sparkles className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                    <span>How to Solve with Desmos (Optional · Photo, Video, or Text)</span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Images auto-compress to 800–1200 px WebP (50–150 KB) and upload to Cloud Storage CDN
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-desmos-media-url"
                    className="block font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Desmos Image / Video URL (Cloud Storage, CDN, YouTube/Vimeo, or Direct Upload)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="admin-desmos-media-url"
                      type="text"
                      value={desmosGuideMediaUrl}
                      onChange={(e) => {
                        setDesmosGuideMediaUrl(e.target.value);
                        setDesmosMediaPreviewFailed(false);
                      }}
                      placeholder="https://... (WebP/PNG/MP4/YouTube/Cloud Storage URL)"
                      className="flex-1 min-w-[14rem] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <select
                      aria-label="Desmos guide media type"
                      value={desmosGuideMediaType}
                      onChange={(e) =>
                        setDesmosGuideMediaType(e.target.value as '' | 'image' | 'video')
                      }
                      className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium"
                    >
                      <option value="">Auto type</option>
                      <option value="image">Photo</option>
                      <option value="video">Video</option>
                    </select>
                    <input
                      ref={desmosMediaFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
                      className="sr-only"
                      aria-label="Upload Desmos photo or video"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const isVideoFile = file.type.startsWith('video/');
                        if (isVideoFile && file.size > 20 * 1024 * 1024) {
                          setError('Desmos guide videos must be 20 MB or smaller.');
                          return;
                        }
                        if (!isVideoFile && file.size > 15 * 1024 * 1024) {
                          setError('Source images must be 15 MB or smaller before compression.');
                          return;
                        }
                        setDesmosMediaUploading(true);
                        setError(null);
                        try {
                          if (isVideoFile) {
                            setCompressedDesmosStats(null);
                            const uploaded = await uploadDesmosMediaToCloudStorage({
                              apiFetch,
                              blob: file,
                              contentType: file.type || 'video/mp4',
                              questionCode: code.trim() || 'question',
                            });
                            setDesmosGuideMediaUrl(uploaded.url);
                            setDesmosSignedPreview(uploaded.previewUrl);
                            setDesmosGuideMediaType('video');
                            setDesmosMediaPreviewFailed(false);
                          } else {
                            const compressed = await compressDesmosImage(file);
                            setCompressedDesmosStats(compressed);
                            const uploaded = await uploadDesmosMediaToCloudStorage({
                              apiFetch,
                              blob: compressed.blob,
                              contentType: compressed.mimeType,
                              questionCode: code.trim() || 'question',
                            });
                            setDesmosGuideMediaUrl(uploaded.url);
                            setDesmosSignedPreview(uploaded.previewUrl);
                            setDesmosGuideMediaType('image');
                            setDesmosMediaPreviewFailed(false);
                          }
                        } catch (err) {
                          setError(
                            err instanceof Error
                              ? err.message
                              : 'Desmos media upload failed.'
                          );
                        } finally {
                          setDesmosMediaUploading(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={desmosMediaUploading}
                      onClick={() => desmosMediaFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-purple-300 dark:border-purple-700 bg-purple-600 hover:bg-purple-700 text-white font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {desmosMediaUploading ? 'Compressing & Uploading…' : 'Upload to Cloud Storage'}
                      </span>
                    </button>
                    {compressedDesmosStats && (
                      <button
                        type="button"
                        onClick={() => {
                          const blobUrl = URL.createObjectURL(compressedDesmosStats.blob);
                          const a = document.createElement('a');
                          a.href = blobUrl;
                          a.download = compressedDesmosStats.suggestedFilename;
                          a.click();
                          URL.revokeObjectURL(blobUrl);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 hover:bg-purple-100/70 dark:hover:bg-purple-900/40 font-semibold whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download {compressedDesmosStats.mimeType.split('/')[1]?.toUpperCase()}</span>
                      </button>
                    )}
                    {desmosGuideMediaUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setDesmosGuideMediaUrl('');
                          setDesmosGuideMediaType('');
                          setCompressedDesmosStats(null);
                          setDesmosMediaPreviewFailed(false);
                        }}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {compressedDesmosStats && (
                    <p className="text-[11px] text-purple-700 dark:text-purple-300 font-mono">
                      Compressed to {compressedDesmosStats.width}×{compressedDesmosStats.height}{' '}
                      {compressedDesmosStats.mimeType.replace('image/', '').toUpperCase()} ·{' '}
                      {Math.max(1, Math.round(compressedDesmosStats.compressedBytes / 1024))} KB
                      {compressedDesmosStats.originalBytes > compressedDesmosStats.compressedBytes
                        ? ` (down from ${Math.max(1, Math.round(compressedDesmosStats.originalBytes / 1024))} KB)`
                        : ''}
                    </p>
                  )}

                  {desmosGuideMediaUrl.trim() && !safePreviewDesmosMedia && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      Must be an http(s) URL or a relative path starting with /.
                    </p>
                  )}

                  {safePreviewDesmosMedia && !desmosMediaPreviewFailed && (
                    <div className="mt-2 rounded-xl border border-purple-200/80 dark:border-purple-900/60 p-2.5 bg-white dark:bg-slate-950">
                      {safePreviewDesmosMedia.embedUrl ? (
                        <iframe
                          src={safePreviewDesmosMedia.embedUrl}
                          title="Desmos guide video preview"
                          loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="w-full aspect-video max-h-56 rounded-lg"
                        />
                      ) : safePreviewDesmosMedia.kind === 'video' ? (
                        <video
                          src={safePreviewDesmosMedia.url}
                          controls
                          playsInline
                          preload="metadata"
                          onError={() => setDesmosMediaPreviewFailed(true)}
                          className="w-full max-h-56 mx-auto rounded-lg bg-black"
                        />
                      ) : (
                        <img
                          src={safePreviewDesmosMedia.url}
                          loading="lazy"
                          alt="Desmos guide preview"
                          onError={() => setDesmosMediaPreviewFailed(true)}
                          className="max-h-52 mx-auto object-contain rounded-lg"
                        />
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-desmos-guide-text"
                    className="block font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Desmos Steps / Equations (Optional Text · Supports LaTeX)
                  </label>
                  <textarea
                    id="admin-desmos-guide-text"
                    rows={3}
                    value={desmosGuideText}
                    onChange={(e) => setDesmosGuideText(e.target.value)}
                    placeholder="e.g. Type $y = 2x + 1$ and $y = x^2 - 2$ into Desmos, then click the intersection points..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  {desmosGuideText.trim() && (
                    <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-950 border border-purple-200/70 dark:border-purple-900/50 text-slate-700 dark:text-slate-300 whitespace-pre-line">
                      <span className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 mr-1.5">
                        Preview:
                      </span>
                      <MathText text={desmosGuideText} />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !curriculum || saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save Question'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
