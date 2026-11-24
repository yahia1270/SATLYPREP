import React from 'react';
import { Eraser, Highlighter, StickyNote } from 'lucide-react';
import { HIGHLIGHT_COLORS, type HighlightColor } from '../types/annotations.ts';

interface QuestionToolsBarProps {
  highlightMode: boolean;
  onToggleHighlightMode: () => void;
  activeColor: HighlightColor;
  onSelectColor: (color: HighlightColor) => void;
  highlightCount: number;
  onClearHighlights: () => void;
  notesOpen: boolean;
  onToggleNotes: () => void;
  hasNote: boolean;
  compact?: boolean;
}

export function QuestionToolsBar({
  highlightMode,
  onToggleHighlightMode,
  activeColor,
  onSelectColor,
  highlightCount,
  onClearHighlights,
  notesOpen,
  onToggleNotes,
  hasNote,
  compact = false,
}: QuestionToolsBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={onToggleHighlightMode}
        aria-pressed={highlightMode}
        title={
          highlightMode
            ? 'Highlight tool active — select passage or question text to highlight'
            : 'Enable Highlight tool (or select any text to highlight)'
        }
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
          highlightMode
            ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/70 dark:bg-amber-950/50 dark:text-amber-200'
            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Highlighter className="h-3.5 w-3.5" />
        <span className={compact ? 'hidden sm:inline' : ''}>Highlight</span>
      </button>

      {highlightMode && (
        <div
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60"
          role="group"
          aria-label="Highlight color"
        >
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectColor(c.id)}
              title={`${c.label} highlight`}
              aria-label={`${c.label} highlight`}
              aria-pressed={activeColor === c.id}
              className={`h-4 w-4 rounded-full border ${c.swatchClass} transition-transform ${
                activeColor === c.id
                  ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 scale-110'
                  : 'opacity-75 hover:opacity-100'
              }`}
            />
          ))}
        </div>
      )}

      {highlightCount > 0 && (
        <button
          type="button"
          onClick={onClearHighlights}
          title="Clear all highlights on this question"
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 tabular-nums"
        >
          <Eraser className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Clear ({highlightCount})</span>
        </button>
      )}

      <button
        type="button"
        onClick={onToggleNotes}
        aria-pressed={notesOpen}
        title="Open personal notes for this question"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
          notesOpen
            ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
            : hasNote
            ? 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-300'
            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <StickyNote className={`h-3.5 w-3.5 ${hasNote ? 'fill-amber-400/25' : ''}`} />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {hasNote ? 'Notes · Saved' : 'Notes'}
        </span>
      </button>
    </div>
  );
}
