import React from 'react';
import { Check, StickyNote, Trash2, X } from 'lucide-react';

interface QuestionNotesPanelProps {
  noteText: string;
  onChangeNote: (value: string) => void;
  onBlurNote?: () => void;
  onClose: () => void;
  saveState?: 'idle' | 'saving' | 'saved' | 'error';
  signedIn?: boolean;
  questionCode?: string;
}

export function QuestionNotesPanel({
  noteText,
  onChangeNote,
  onBlurNote,
  onClose,
  saveState = 'idle',
  signedIn = true,
  questionCode,
}: QuestionNotesPanelProps) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-800 dark:text-slate-200">
          <StickyNote className="h-3.5 w-3.5 text-amber-500" />
          <span>Question Notes{questionCode ? ` · ${questionCode}` : ''}</span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {!signedIn
              ? 'Local session'
              : saveState === 'saving'
              ? 'Saving...'
              : saveState === 'error'
              ? 'Save failed'
              : saveState === 'saved'
              ? 'Saved'
              : noteText.trim().length > 0
              ? 'Synced'
              : ''}
          </span>

          {saveState === 'saved' && (
            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 -ml-1.5" />
          )}

          {noteText.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeNote('')}
              title="Clear note"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notes"
            className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <textarea
        aria-label="Your note for this question"
        value={noteText}
        onChange={(e) => onChangeNote(e.target.value)}
        onBlur={onBlurNote}
        rows={3}
        maxLength={8000}
        placeholder="Jot down key passage evidence, equations, or elimination reasoning..."
        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-y min-h-[76px]"
      />
    </div>
  );
}
