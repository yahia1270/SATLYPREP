import React from 'react';
import { Bookmark, Check, X } from 'lucide-react';
import type { EngineQuestion } from './QuestionEngineModal.tsx';

export type QuestionOrderMode = 'original' | 'unanswered' | 'difficulty';

export type QuestionNavStatus =
  | 'unanswered'
  | 'in_progress'
  | 'correct'
  | 'solved_hint'
  | 'missed';

export interface QuestionNavItem {
  question: EngineQuestion;
  index: number;
  originalNumber: number;
  status: QuestionNavStatus;
}

interface QuestionNavigatorPanelProps {
  items: QuestionNavItem[];
  currentQuestionId: number;
  orderMode: QuestionOrderMode;
  groupAnswered: boolean;
  onChangeOrder: (mode: QuestionOrderMode) => void;
  onToggleGroupAnswered: () => void;
  onSelectQuestion: (questionId: number) => void;
  onClose: () => void;
  anchor?: 'top' | 'bottom';
}

const STATUS_GROUPS: Array<{
  key: 'unanswered' | 'correct' | 'solved_hint' | 'wrong';
  label: string;
  matches: (status: QuestionNavStatus) => boolean;
}> = [
  { key: 'unanswered', label: 'Unanswered', matches: (s) => s === 'unanswered' },
  { key: 'correct', label: 'Solved', matches: (s) => s === 'correct' },
  { key: 'solved_hint', label: 'Wrong → Correct', matches: (s) => s === 'solved_hint' },
  { key: 'wrong', label: 'Wrong', matches: (s) => s === 'missed' || s === 'in_progress' },
];

const DIFFICULTY_TILE_STYLES: Record<EngineQuestion['difficulty'], string> = {
  easy: 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-200 hover:border-emerald-500 dark:hover:border-emerald-500',
  medium:
    'border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 text-amber-800 dark:text-amber-200 hover:border-amber-500 dark:hover:border-amber-500',
  hard: 'border-rose-300 dark:border-rose-700/80 bg-rose-50 dark:bg-rose-950/45 text-rose-800 dark:text-rose-200 hover:border-rose-500 dark:hover:border-rose-500',
  boss: 'border-blue-400 dark:border-blue-600/90 bg-blue-50 dark:bg-blue-950/55 text-blue-800 dark:text-blue-200 hover:border-blue-600 dark:hover:border-blue-400',
};

const DIFFICULTY_LABELS: Record<EngineQuestion['difficulty'], string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  boss: 'Boss',
};

export function QuestionNavigatorPanel({
  items,
  currentQuestionId,
  orderMode,
  groupAnswered,
  onChangeOrder,
  onToggleGroupAnswered,
  onSelectQuestion,
  onClose,
  anchor = 'top',
}: QuestionNavigatorPanelProps) {
  const renderTile = (item: QuestionNavItem) => {
    const isCurrent = item.question.id === currentQuestionId;
    const isBookmarked = item.question.isBookmarked;
    const tileStyle =
      DIFFICULTY_TILE_STYLES[item.question.difficulty] ?? DIFFICULTY_TILE_STYLES.medium;
    const diffLabel = DIFFICULTY_LABELS[item.question.difficulty] ?? item.question.difficulty;

    let dotType: 'correct' | 'wrong_then_correct' | 'wrong' | null = null;
    let dotLabel = '';
    if (item.status === 'correct') {
      dotType = 'correct';
      dotLabel = 'Solved';
    } else if (item.status === 'solved_hint') {
      dotType = 'wrong_then_correct';
      dotLabel = 'Wrong then correct';
    } else if (item.status === 'missed' || item.status === 'in_progress') {
      dotType = 'wrong';
      dotLabel = 'Wrong';
    }

    return (
      <button
        key={item.question.id}
        type="button"
        onClick={() => onSelectQuestion(item.question.id)}
        title={`#${item.originalNumber} · ${item.question.topicName} (${diffLabel})${dotLabel ? ` · ${dotLabel}` : ''}`}
        className={`relative h-8 rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors flex items-center justify-center ${tileStyle} ${
          isCurrent
            ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
            : ''
        }`}
      >
        <span>{item.originalNumber}</span>

        {dotType === 'correct' && (
          <span
            aria-label={dotLabel}
            className="absolute -top-1.5 -right-1.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
          />
        )}
        {dotType === 'wrong_then_correct' && (
          <span
            aria-label={dotLabel}
            className="absolute -top-1.5 -right-1.5 h-3 w-3 rounded-full bg-amber-400 ring-2 ring-white dark:ring-slate-900 flex items-center justify-center"
          >
            <span className="h-1 w-1 rounded-full bg-slate-900/80" />
          </span>
        )}
        {dotType === 'wrong' && (
          <span
            aria-label={dotLabel}
            className="absolute -top-1.5 -right-1.5 h-3 w-3 rounded-full bg-red-600 ring-2 ring-white dark:ring-slate-900"
          />
        )}

        {isBookmarked && (
          <Bookmark className="h-2.5 w-2.5 fill-amber-500 text-amber-500 absolute -top-1 -left-1" />
        )}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/30"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Question navigator and order"
        className={`absolute left-4 right-4 sm:left-6 sm:right-auto sm:w-[420px] max-h-[75vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden ${
          anchor === 'bottom' ? 'bottom-16' : 'top-14'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
            Question Order &amp; Navigator
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigator"
            className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Order & Grouping Controls */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 bg-slate-50/60 dark:bg-slate-950/40">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Order
            </span>
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-[11px]"
              role="tablist"
              aria-label="Question order"
            >
              {(
                [
                  { id: 'original', label: 'Default' },
                  { id: 'unanswered', label: 'Unanswered First' },
                  { id: 'difficulty', label: 'Easy → Boss' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={orderMode === opt.id}
                  onClick={() => onChangeOrder(opt.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition-colors ${
                    orderMode === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onToggleGroupAnswered}
              aria-pressed={groupAnswered}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <span
                className={`h-4 w-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                  groupAnswered
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                }`}
              >
                {groupAnswered && <Check className="h-3 w-3 stroke-[3]" />}
              </span>
              <span>Group by answer status</span>
            </button>

            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {items.length} questions
            </span>
          </div>
        </div>

        {/* Tile Grid */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {groupAnswered ? (
            STATUS_GROUPS.map((group) => {
              const groupItems = items.filter((item) => group.matches(item.status));
              if (groupItems.length === 0) return null;
              return (
                <div key={group.key} className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {group.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {groupItems.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-7 gap-2 pt-0.5">
                    {groupItems.map(renderTile)}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="grid grid-cols-6 sm:grid-cols-7 gap-2 pt-0.5">
              {items.map(renderTile)}
            </div>
          )}
        </div>

        {/* Difficulty & Status Legend */}
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-slate-500 dark:text-slate-400">Difficulty:</span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-emerald-500 bg-emerald-200 dark:bg-emerald-900" />
              Easy
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-amber-500 bg-amber-200 dark:bg-amber-900" />
              Medium
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-rose-500 bg-rose-200 dark:bg-rose-900" />
              Hard
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-300">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-blue-500 bg-blue-200 dark:bg-blue-900" />
              Boss
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-emerald-500" />
              Solved
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-amber-400 inline-flex items-center justify-center">
                <span className="h-1 w-1 rounded-full bg-slate-900/80" />
              </span>
              Wrong → Correct
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-red-600" />
              Wrong
            </span>
            <span className="inline-flex items-center gap-1">
              <Bookmark className="h-3 w-3 fill-amber-500 text-amber-500" />
              Saved
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
