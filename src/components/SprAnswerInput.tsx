import React, { useId, useState } from 'react';
import { validateSprResponse } from '../lib/studentProducedResponse.ts';

/**
 * Answer box for Digital SAT student-produced response (grid-in) questions.
 * Mirrors the official entry rules and shows a live preview / validation message.
 */
export function SprAnswerInput({
  value,
  onChange,
  onSubmit,
  disabled,
  submitLabel = 'Check Answer',
  showSubmit = true,
  status,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit?: () => void;
  disabled?: boolean;
  submitLabel?: string;
  showSubmit?: boolean;
  status?: 'correct' | 'incorrect' | null;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const validation = value ? validateSprResponse(value) : { ok: false };
  const showError = touched && value.length > 0 && !validation.ok;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
        Your answer
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          maxLength={6}
          value={value}
          disabled={disabled}
          aria-invalid={showError || status === 'incorrect'}
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            setTouched(true);
            onChange(e.target.value.replace(/[^0-9./\-]/g, '').slice(0, 6));
          }}
          onBlur={() => setTouched(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && validation.ok && onSubmit && !disabled) {
              e.preventDefault();
              onSubmit();
            }
          }}
          className={`w-40 px-3 py-2.5 rounded-xl border-2 bg-white dark:bg-slate-950 text-lg font-mono tabular-nums tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            status === 'correct'
              ? 'border-emerald-500'
              : status === 'incorrect' || showError
              ? 'border-rose-400'
              : 'border-slate-300 dark:border-slate-700'
          }`}
        />
        {showSubmit && onSubmit && (
          <button
            type="button"
            onClick={onSubmit}
            disabled={disabled || !validation.ok}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {submitLabel}
          </button>
        )}
      </div>
      <p id={`${id}-help`} className={`text-[11px] ${showError ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {showError
          ? validation.error
          : 'Up to 5 characters (6 with a minus sign). Use a fraction like 7/2 or a decimal like 3.5 — no mixed numbers, commas or units.'}
      </p>
    </div>
  );
}
