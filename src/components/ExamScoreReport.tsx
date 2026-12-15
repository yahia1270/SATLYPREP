import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  Flag,
  Pencil,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import { MathText } from './MathText.tsx';
import { QuestionDiagram } from './QuestionDiagram.tsx';
import { StepByStepExplanation } from './StepByStepExplanation.tsx';
import { formatAcceptedAnswers, isSprQuestionType } from '../lib/studentProducedResponse.ts';
import { passageLayout } from '../lib/questionLayout.ts';

export interface ExamResultItem {
  moduleId?: number;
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
  diagramUrl?: string | null;
  hasDesmosGuide?: boolean;
  questionType?: string;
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
}

export interface ExamResultsPayload {
  exam: { id: number; title: string };
  attempt: {
    id: number;
    timerMode?: string;
    totalEstimatedScore: number | null;
    rwEstimatedScore: number | null;
    mathEstimatedScore: number | null;
    rwModule2Variant: string | null;
    mathModule2Variant: string | null;
    completedAt?: string | null;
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
    readingWriting: SectionStats;
    math: SectionStats;
  };
  modules?: Array<{
    id: number;
    title: string;
    section: string;
    moduleNumber: number;
    variant: string;
    durationMinutes: number;
    questionCount: number;
  }>;
  peerComparison?:
    | null
    | { available: false }
    | {
        available: true;
        averageScore: number;
        standardDeviation: number;
        percentile: number;
      };
  difficultyBreakdown: Array<{ difficulty: string; total: number; correct: number; accuracyPct: number }>;
  weakestTopics: Array<{ topicName: string; total: number; correct: number; accuracyPct: number }>;
  strongestTopics: Array<{ topicName: string; total: number; correct: number; accuracyPct: number }>;
  items: ExamResultItem[];
}

interface SectionStats {
  estimatedScore: number | null;
  module2Route: string | null;
  total: number;
  correct: number;
  accuracyPct: number;
  domains: Array<{ domainName: string; total: number; correct: number; accuracyPct: number }>;
}

type Outcome = 'correct' | 'incorrect' | 'omitted';
const outcomeOf = (i: ExamResultItem): Outcome =>
  i.isCorrect ? 'correct' : i.selectedChoice ? 'incorrect' : 'omitted';

const formatClock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** "R&W — Module 2 (Harder)" from section/module/variant. */
function moduleLabel(m: { section: string; moduleNumber: number; variant?: string; title?: string }) {
  const sec = m.section === 'math' ? 'Math' : 'R&W';
  if (m.moduleNumber === 1) return `${sec} — Module 1`;
  const variant = m.variant ?? (/upper|harder/i.test(m.title ?? '') ? 'harder' : 'easier');
  return `${sec} — Module 2 (${variant === 'harder' ? 'Harder' : 'Easier'})`;
}

interface ModuleGroup {
  key: string;
  label: string;
  durationMinutes: number | null;
  items: ExamResultItem[];
}

export function ExamScoreReport({
  results,
  onBack,
  isAdmin,
  onEditQuestion,
}: {
  results: ExamResultsPayload;
  onBack: () => void;
  isAdmin?: boolean;
  onEditQuestion?: (questionId: number) => void;
}) {
  // Group items by module in test order (R&W M1, R&W M2, Math M1, Math M2).
  const groups: ModuleGroup[] = useMemo(() => {
    const sectionRank = (s: string) => (s === 'reading-writing' ? 0 : 1);
    if (results.modules && results.modules.length > 0) {
      return results.modules.map((m) => ({
        key: String(m.id),
        label: moduleLabel(m),
        durationMinutes: m.durationMinutes,
        items: results.items
          .filter((i) => i.moduleId === m.id)
          .sort((a, b) => a.questionOrder - b.questionOrder),
      }));
    }
    const map = new Map<string, ModuleGroup>();
    for (const i of [...results.items].sort(
      (a, b) =>
        sectionRank(a.section) - sectionRank(b.section) ||
        a.moduleNumber - b.moduleNumber ||
        a.questionOrder - b.questionOrder
    )) {
      const key = `${i.section}-${i.moduleNumber}-${i.moduleTitle}`;
      if (!map.has(key)) {
        map.set(key, { key, label: moduleLabel({ ...i, title: i.moduleTitle }), durationMinutes: null, items: [] });
      }
      map.get(key)!.items.push(i);
    }
    return Array.from(map.values());
  }, [results]);

  const ordered = useMemo(() => groups.flatMap((g) => g.items.map((item) => ({ item, group: g }))), [groups]);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);

  const { summary, attempt } = results;
  const totalQ = summary.totalQuestions;
  const answered = totalQ - summary.totalUnanswered;
  const accuracy = answered > 0 ? Math.round((summary.totalCorrect / answered) * 100) : 0;
  const isFullScore = attempt.totalEstimatedScore !== null;

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to tests
        </button>
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          {results.exam.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Score report
          {attempt.completedAt ? ` · ${new Date(attempt.completedAt).toLocaleDateString()}` : ''}
          {attempt.timerMode === 'untimed' ? ' · Untimed' : ''} ·{' '}
          {Math.round(summary.timeUsedSec / 60)} min used
        </p>
      </div>

      {/* Score + comparison */}
      {(() => {
        const showPeerCard =
          isFullScore && Boolean(results.peerComparison && results.peerComparison.available);
        return (
          <div className={`grid grid-cols-1 ${showPeerCard ? 'lg:grid-cols-2' : ''} gap-5`}>
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              {isFullScore ? (
                <>
                  <div className="text-center">
                    <div className="text-sm text-slate-500 dark:text-slate-400">Your score</div>
                    <div className="text-6xl font-display font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                      {attempt.totalEstimatedScore}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">400–1600</div>
                  </div>
                  <div className="grid grid-cols-2 gap-4 mt-6 max-w-md mx-auto">
                    <div>
                      <div className="text-sm text-slate-500 dark:text-slate-400">Reading and Writing</div>
                      <div className="text-3xl font-display font-bold tabular-nums mt-1">
                        {attempt.rwEstimatedScore ?? '—'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">200–800</div>
                    </div>
                    <div>
                      <div className="text-sm text-slate-500 dark:text-slate-400">Math</div>
                      <div className="text-3xl font-display font-bold tabular-nums mt-1">
                        {attempt.mathEstimatedScore ?? '—'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">200–800</div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-center py-4">
                  <div className="text-sm text-slate-500 dark:text-slate-400">Right answers</div>
                  <div className="text-6xl font-display font-bold tabular-nums mt-1">
                    {summary.totalCorrect}/{totalQ}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                    Module practice — a scaled score needs both sections.
                    {attempt.rwEstimatedScore !== null ? ` R&W estimate ${attempt.rwEstimatedScore}.` : ''}
                    {attempt.mathEstimatedScore !== null ? ` Math estimate ${attempt.mathEstimatedScore}.` : ''}
                  </div>
                </div>
              )}
            </section>

            {showPeerCard && <PeerComparisonCard results={results} />}
          </div>
        );
      })()}

      <p className="text-[11px] text-slate-500 dark:text-slate-400">{results.scoreDisclaimer}</p>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {[
          { label: 'Correct', value: `${summary.totalCorrect}`, suffix: `/${totalQ}`, icon: CheckCircle2, tone: 'text-emerald-500' },
          { label: 'Wrong', value: `${summary.totalIncorrect}`, icon: XCircle, tone: 'text-red-500' },
          { label: 'Accuracy', value: `${accuracy}%`, hint: 'of answered questions', icon: Target, tone: 'text-blue-600' },
          { label: 'Unattempted', value: `${summary.totalUnanswered}`, icon: Circle, tone: 'text-slate-500 dark:text-slate-400' },
        ].map((s) => (
          <div key={s.label} className="relative p-5">
            <div className="text-sm text-slate-500 dark:text-slate-400">{s.label}</div>
            <div className="text-3xl font-display font-bold tabular-nums mt-1">
              {s.value}
              {s.suffix && <span className="text-slate-500 dark:text-slate-400 font-normal">{s.suffix}</span>}
            </div>
            {s.hint && <div className="text-[11px] text-slate-500 dark:text-slate-400">{s.hint}</div>}
            <s.icon className={`absolute right-4 bottom-4 h-8 w-8 opacity-25 ${s.tone}`} aria-hidden="true" />
          </div>
        ))}
      </div>

      {/* Module grids */}
      <section aria-label="Answers by module" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        {groups.map((g) => (
          <ModuleGrid
            key={g.key}
            group={g}
            onOpen={(item) => setReviewIndex(ordered.findIndex((o) => o.item === item))}
          />
        ))}
      </section>
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-500" /> Correct</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-500" /> Incorrect</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-slate-300 dark:border-slate-600" /> Skipped</span>
        <span className="inline-flex items-center gap-1.5"><Flag className="h-3 w-3 text-amber-500" /> Marked for review</span>
        <span>Tap a square to see that question.</span>
      </div>

      {/* Domain & difficulty analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-display font-bold">How you did by area</h2>
          <div className="space-y-3">
            {[...results.sections.readingWriting.domains, ...results.sections.math.domains].map((d) => (
              <div key={d.domainName} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">{d.domainName}</span>
                  <span className="font-mono tabular-nums">
                    {d.correct}/{d.total} ({d.accuracyPct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-blue-600 to-blue-400 rounded-full" style={{ width: `${d.accuracyPct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-display font-bold flex items-center gap-2">
            <span>Difficulty &amp; Topic Insights</span>
            <span className="text-[11px] font-semibold text-violet-700 dark:text-violet-400">Info</span>
          </h2>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {results.difficultyBreakdown.map((d) => (
              <div key={d.difficulty} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center">
                <div className="text-xs capitalize font-semibold text-slate-600 dark:text-slate-300">{d.difficulty}</div>
                <div className="text-lg font-display font-bold tabular-nums mt-1">{d.accuracyPct}%</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {d.correct}/{d.total}
                </div>
              </div>
            ))}
          </div>
          {(() => {
            const weakestTopics = (results.weakestTopics || []).filter(
              (t) => t.total > 0 && t.accuracyPct < 100
            );
            const strongestTopics = (results.strongestTopics || []).filter(
              (t) => t.total > 0 && t.correct > 0 && t.accuracyPct >= 50
            );
            if (weakestTopics.length === 0 && strongestTopics.length === 0) return null;
            return (
              <div
                className={`grid grid-cols-1 ${
                  weakestTopics.length > 0 && strongestTopics.length > 0 ? 'sm:grid-cols-2' : ''
                } gap-3 pt-2 text-xs`}
              >
                <TopicList
                  title="Weakest Topics"
                  tone="text-red-600 dark:text-red-400"
                  rows={weakestTopics}
                />
                <TopicList
                  title="Strongest Topics"
                  tone="text-emerald-600 dark:text-emerald-400"
                  rows={strongestTopics}
                />
              </div>
            );
          })()}
        </section>
      </div>

      {reviewIndex !== null && ordered[reviewIndex] && (
        <QuestionReviewModal
          entries={ordered}
          index={reviewIndex}
          attemptId={attempt.id}
          onIndexChange={setReviewIndex}
          onClose={() => setReviewIndex(null)}
          isAdmin={isAdmin}
          onEditQuestion={onEditQuestion}
        />
      )}
    </div>
  );
}

function TopicList({
  title,
  tone,
  rows,
}: {
  title: string;
  tone: string;
  rows: Array<{ topicName: string; accuracyPct: number }>;
}) {
  if (rows.length === 0) return null;
  return (
    <div>
      <div className={`font-semibold mb-1.5 ${tone}`}>{title}</div>
      {rows.map((t) => (
        <div key={t.topicName} className="flex justify-between py-0.5 tabular-nums">
          <span className="truncate pr-2">{t.topicName}</span>
          <span>{t.accuracyPct}%</span>
        </div>
      ))}
    </div>
  );
}

function ModuleGrid({ group, onOpen }: { group: ModuleGroup; onOpen: (item: ExamResultItem) => void }) {
  const correct = group.items.filter((i) => outcomeOf(i) === 'correct').length;
  const incorrect = group.items.filter((i) => outcomeOf(i) === 'incorrect').length;
  const omitted = group.items.length - correct - incorrect;
  const timed = group.items.filter((i) => i.selectedChoice && i.timeSpentMs > 0);
  const avgSec = timed.length > 0 ? timed.reduce((s, i) => s + i.timeSpentMs, 0) / timed.length / 1000 : null;
  const targetSec =
    group.durationMinutes && group.items.length > 0 ? (group.durationMinutes * 60) / group.items.length : null;

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">{group.label}</h3>
      <div className="flex gap-5 text-xs tabular-nums">
        <span className="text-emerald-600 dark:text-emerald-400">
          <span className="block text-sm font-semibold">{correct}</span>correct
        </span>
        <span className="text-rose-600 dark:text-rose-400">
          <span className="block text-sm font-semibold">{incorrect}</span>incorrect
        </span>
        <span className="text-slate-500 dark:text-slate-400">
          <span className="block text-sm font-semibold">{omitted}</span>omitted
        </span>
      </div>
      <ol
        className="grid w-fit"
        style={{ gridTemplateColumns: 'repeat(7, 1.5rem)', gap: '0.5rem' }}
      >
        {group.items.map((item) => {
          const o = outcomeOf(item);
          const label = `Question ${item.questionOrder}: ${
            o === 'correct' ? 'Correct' : o === 'incorrect' ? 'Incorrect' : 'Skipped'
          }${item.isMarkedForReview ? ' · marked for review' : ''}`;
          return (
            <li key={item.questionId} className="relative group h-6 w-6">
              <button
                type="button"
                onClick={() => onOpen(item)}
                aria-label={`${label}. Review question`}
                className={`relative block h-6 w-6 rounded-[5px] border transition-shadow hover:ring-2 hover:ring-blue-400 hover:ring-offset-1 dark:hover:ring-offset-slate-950 ${
                  o === 'correct'
                    ? 'bg-emerald-500 border-emerald-600'
                    : o === 'incorrect'
                    ? 'bg-rose-500 border-rose-600'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                }`}
              >
                {item.isMarkedForReview && (
                  <Flag className="absolute -top-1.5 -right-1.5 h-3 w-3 text-amber-500 fill-amber-400" aria-hidden="true" />
                )}
              </button>
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-20 whitespace-nowrap rounded-lg bg-slate-900 text-white px-2.5 py-1.5 text-[11px] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
              >
                <span className="block font-semibold">{label}</span>
                <span className="text-slate-300">Tap to see</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        Avg{' '}
        <span
          className={`font-semibold ${
            avgSec !== null && targetSec !== null && avgSec > targetSec
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {avgSec !== null ? formatClock(avgSec) : '—'}
        </span>
        {targetSec !== null ? ` / ${formatClock(targetSec)} per question` : ' per question'}
      </p>
    </div>
  );
}

function PeerComparisonCard({ results }: { results: ExamResultsPayload }) {
  const peer = results.peerComparison;
  const mine = results.attempt.totalEstimatedScore;

  if (!peer || !peer.available || mine === null) {
    return null;
  }

  // Map scores 400–1600 onto the curve's width.
  const toX = (score: number) => 20 + ((Math.min(1600, Math.max(400, score)) - 400) / 1200) * 360;
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col items-center text-center gap-2">
      <BellCurve mean={peer.averageScore} sd={peer.standardDeviation} youX={toX(mine)} avgX={toX(peer.averageScore)} />
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
        You scored higher than {peer.percentile}% of SatlyPrep students on this test
      </p>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Average {peer.averageScore} (best full attempt per student)
      </p>
    </section>
  );
}

function BellCurve({
  mean = 1000,
  sd = 180,
  youX,
  avgX,
  muted = false,
}: {
  mean?: number;
  sd?: number;
  youX?: number;
  avgX?: number;
  muted?: boolean;
}) {
  const pts: string[] = [];
  for (let i = 0; i <= 60; i++) {
    const score = 400 + (1200 * i) / 60;
    const y = Math.exp(-((score - mean) ** 2) / (2 * Math.max(60, sd) ** 2));
    pts.push(`${(20 + 6 * i).toFixed(1)},${(120 - y * 90).toFixed(1)}`);
  }
  const path = `M ${pts.join(' L ')}`;
  return (
    <svg viewBox="0 0 400 140" className="w-full max-w-sm" aria-hidden="true">
      <path d={`${path} L 380,120 L 20,120 Z`} className={muted ? 'fill-slate-100 dark:fill-slate-800' : 'fill-sky-100 dark:fill-sky-950'} />
      <path d={path} fill="none" strokeWidth="2" className={muted ? 'stroke-slate-300 dark:stroke-slate-600' : 'stroke-sky-400'} />
      {avgX !== undefined && (
        <g>
          <line x1={avgX} x2={avgX} y1={22} y2={120} strokeDasharray="4 3" className="stroke-sky-500" strokeWidth="1.5" />
          <text x={avgX} y={14} textAnchor="middle" className="fill-sky-600 dark:fill-sky-400 text-[11px] font-semibold">
            Avg
          </text>
        </g>
      )}
      {youX !== undefined && (
        <g>
          <line x1={youX} x2={youX} y1={30} y2={120} strokeDasharray="4 3" className="stroke-slate-700 dark:stroke-slate-200" strokeWidth="1.5" />
          <text x={youX} y={28} textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 text-[11px] font-semibold">
            You
          </text>
        </g>
      )}
    </svg>
  );
}

function QuestionReviewModal({
  entries,
  index,
  attemptId,
  onIndexChange,
  onClose,
  isAdmin,
  onEditQuestion,
}: {
  entries: Array<{ item: ExamResultItem; group: ModuleGroup }>;
  index: number;
  attemptId: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
  isAdmin?: boolean;
  onEditQuestion?: (questionId: number) => void;
}) {
  const { item, group } = entries[index];
  const [hideAnswers, setHideAnswers] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const outcome = outcomeOf(item);
  const posInModule = group.items.indexOf(item) + 1;
  const isSpr = isSprQuestionType(item.questionType);

  useEffect(() => {
    setShowExplanation(false);
  }, [index]);

  const go = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next >= 0 && next < entries.length) onIndexChange(next);
    },
    [entries.length, index, onIndexChange]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose]);

  const statusPill =
    outcome === 'correct' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-semibold">
        <CheckCircle2 className="h-3.5 w-3.5" /> Correct
      </span>
    ) : outcome === 'incorrect' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 text-xs font-semibold">
        <XCircle className="h-3.5 w-3.5" /> Incorrect
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-xs font-semibold">
        <Circle className="h-3.5 w-3.5" /> Skipped
      </span>
    );

  // Math stays in one column like the real test; only Reading & Writing gets the side pane.
  const isMathItem = item.section === 'math';
  const hasSidePane =
    !isMathItem && (passageLayout({ isMath: false, passageText: item.passageText }) === 'split' || Boolean(item.diagramUrl));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-review-title"
        className="w-full max-w-6xl h-[calc(100dvh-16px)] sm:h-[calc(100dvh-32px)] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 id="exam-review-title" className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white">
              {group.label} — Question {posInModule} of {group.items.length}
            </h2>
            {statusPill}
            {item.isMarkedForReview && (
              <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                <Flag className="h-3 w-3" /> Marked
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && onEditQuestion && (
              <button
                type="button"
                onClick={() => onEditQuestion(item.questionId)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold"
              >
                <Pencil className="h-3 w-3" /> Edit
              </button>
            )}
            <button
              type="button"
              aria-pressed={hideAnswers}
              onClick={() => setHideAnswers((h) => !h)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {hideAnswers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hideAnswers ? 'Answers hidden' : 'Hide answers'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close question review"
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 overflow-y-auto lg:overflow-hidden">
          {hasSidePane && (
            <div className="lg:overflow-y-auto px-4 sm:px-8 py-6 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 space-y-4 font-serif text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
              {item.diagramUrl && <QuestionDiagram url={item.diagramUrl} />}
              {item.passageText && <MathText text={item.passageText} />}
            </div>
          )}
          <div
            className={`lg:overflow-y-auto px-4 sm:px-8 py-6 space-y-4 ${
              hasSidePane ? '' : 'lg:col-span-2 max-w-3xl w-full mx-auto'
            }`}
          >
            {isMathItem && item.passageText && item.passageText.trim() && (
              <div className="font-serif text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
                <MathText text={item.passageText} />
              </div>
            )}
            {isMathItem && item.diagramUrl && <QuestionDiagram url={item.diagramUrl} />}
            <div className="font-serif text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
              <MathText text={item.promptText} />
            </div>

            {isSpr ? (
              <div className="space-y-2 text-sm">
                <div
                  className={`rounded-xl border-2 px-4 py-3 ${
                    hideAnswers
                      ? 'border-slate-200 dark:border-slate-700'
                      : outcome === 'correct'
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                      : 'border-rose-400 bg-rose-50 dark:bg-rose-950/20'
                  }`}
                >
                  Your answer: <span className="font-mono font-semibold">{item.selectedChoice ?? '—'}</span>
                </div>
                {!hideAnswers && (
                  <div className="rounded-xl border-2 border-emerald-500 px-4 py-3">
                    Correct answer:{' '}
                    <span className="font-mono font-semibold">{formatAcceptedAnswers(item.correctChoice)}</span>
                  </div>
                )}
              </div>
            ) : (
              <ul className="space-y-3">
                {item.choices.map((c) => {
                  const isCorrectChoice = c.label === item.correctChoice;
                  const isPicked = c.label === item.selectedChoice;
                  const showRight = !hideAnswers && isCorrectChoice;
                  const showWrong = !hideAnswers && isPicked && !isCorrectChoice;
                  return (
                    <li
                      key={c.label}
                      className={`flex items-start gap-3 rounded-xl border-2 px-4 py-3 ${
                        showRight
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30'
                          : showWrong
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/20'
                          : isPicked && hideAnswers
                          ? 'border-blue-500'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                          showRight
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : showWrong
                            ? 'bg-rose-500 border-rose-500 text-white'
                            : 'border-slate-400 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {c.label}
                      </span>
                      <div className="flex-1 min-w-0 pt-0.5 text-sm">
                        <MathText text={c.choiceText} />
                        {showWrong && showExplanation && c.wrongExplanation && (
                          <p className="mt-1.5 text-xs text-rose-700 dark:text-rose-300">{c.wrongExplanation}</p>
                        )}
                      </div>
                      {showRight && <Check className="h-5 w-5 text-emerald-600 shrink-0" aria-label="Correct answer" />}
                      {showWrong && <X className="h-5 w-5 text-rose-500 shrink-0" aria-label="Your answer" />}
                      {isPicked && !showWrong && !showRight && (
                        <span className="text-[11px] text-blue-600 shrink-0">Your answer</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {showExplanation && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 p-4">
                <StepByStepExplanation
                  questionId={item.questionId}
                  questionCode={item.code}
                  hasDesmosGuide={item.hasDesmosGuide}
                  explanation={item.explanation}
                  explanationSteps={item.explanationSteps}
                  totalExplanationSteps={item.totalExplanationSteps}
                  explanationStepsLocked={item.explanationStepsLocked}
                  resetKey={`exam-review-${attemptId}-${item.questionId}`}
                  compact
                />
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {item.topicName} · <span className="capitalize">{item.difficulty}</span> · {item.code}
              {item.selectedChoice && item.timeSpentMs > 0
                ? ` · ${formatClock(item.timeSpentMs / 1000)} spent`
                : ''}
            </p>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800">
          <span className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {posInModule} of {group.items.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowExplanation((v) => !v)}
              aria-pressed={showExplanation}
              className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              {showExplanation ? 'Hide explanation' : 'Explanation'}
            </button>
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={index === 0}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={index === entries.length - 1}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
