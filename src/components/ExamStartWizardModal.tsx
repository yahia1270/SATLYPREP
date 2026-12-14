import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, TimerOff, X } from 'lucide-react';

export interface SelectableExamModule {
  id: number;
  section: string;
  moduleNumber: number;
  variant: string;
  title: string;
  questionCount: number;
  durationMinutes: number;
}

export interface ExamStartConfig {
  practiceMode: 'full' | 'modules';
  selectedModuleIds: number[];
  timerMode: 'timed' | 'untimed';
}

interface ExamStartWizardModalProps {
  examTitle: string;
  selectableModules: SelectableExamModule[];
  starting?: boolean;
  onClose: () => void;
  onStart: (config: ExamStartConfig) => void;
}

export function ExamStartWizardModal({
  examTitle,
  selectableModules,
  starting = false,
  onClose,
  onStart,
}: ExamStartWizardModalProps) {
  const [practiceMode, setPracticeMode] = useState<'full' | 'modules'>('full');
  const [selectedIds, setSelectedIds] = useState<number[]>(() =>
    selectableModules.map((m) => m.id)
  );
  const [timerMode, setTimerMode] = useState<'timed' | 'untimed'>('timed');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !starting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, starting]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const activeModules = useMemo(
    () =>
      practiceMode === 'full'
        ? selectableModules
        : selectableModules.filter((m) => selectedSet.has(m.id)),
    [practiceMode, selectableModules, selectedSet]
  );

  const totalQuestions = activeModules.reduce((sum, m) => sum + m.questionCount, 0);
  const totalMinutes = activeModules.reduce((sum, m) => sum + m.durationMinutes, 0);

  const toggleModule = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const canStart = !starting && (practiceMode === 'full' || selectedIds.length > 0);

  const handleStart = () => {
    if (!canStart) return;
    onStart({
      practiceMode,
      selectedModuleIds: practiceMode === 'modules' ? selectedIds : [],
      timerMode,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Start ${examTitle}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !starting) onClose();
      }}
    >
      <div className="modal-panel w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl">
        {/* Header */}
        <div className="modal-sticky-header bg-white dark:bg-slate-900 px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white truncate">
            {examTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={starting}
            aria-label="Close"
            className="p-1.5 -mr-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Options */}
        <div className="p-5 space-y-5">
          {/* Mode */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Mode
            </label>
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
              role="tablist"
              aria-label="Test mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={practiceMode === 'full'}
                onClick={() => setPracticeMode('full')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  practiceMode === 'full'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Full Test
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={practiceMode === 'modules'}
                onClick={() => setPracticeMode('modules')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  practiceMode === 'modules'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Select Modules
              </button>
            </div>
          </div>

          {/* Compact Module Checklist */}
          {practiceMode === 'modules' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Modules</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(selectableModules.map((m) => m.id))}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    All
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {selectableModules.map((mod) => {
                  const selected = selectedSet.has(mod.id);
                  const name = `${mod.section === 'reading-writing' ? 'Reading & Writing' : 'Math'} · Module ${mod.moduleNumber}`;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => toggleModule(mod.id)}
                      aria-pressed={selected}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-4 w-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                            selected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <span
                          className={`text-xs font-medium truncate ${
                            selected
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {name}
                        </span>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {mod.questionCount} Qs · {mod.durationMinutes}m
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Timer */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Timer
            </label>
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800"
              role="tablist"
              aria-label="Timer mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={timerMode === 'timed'}
                onClick={() => setTimerMode('timed')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  timerMode === 'timed'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Timed</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={timerMode === 'untimed'}
                onClick={() => setTimerMode('untimed')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  timerMode === 'untimed'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <TimerOff className="h-3.5 w-3.5" />
                <span>Untimed</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {activeModules.length === 0
              ? 'Select 1+ module'
              : `${totalQuestions} Qs · ${timerMode === 'timed' ? `${totalMinutes} min` : 'Untimed'}`}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={starting}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canStart}
              onClick={handleStart}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {starting ? 'Starting...' : 'Start Exam'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
