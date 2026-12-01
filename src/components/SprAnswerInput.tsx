import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { validateSprResponse } from '../lib/studentProducedResponse.ts';

const TOOLTIP_GAP = 8;
const VIEWPORT_MARGIN = 12;

const SPR_RULES =
  'Answers can be up to 5 characters, or 6 with a minus sign. If a fraction is too long, divide it and enter the decimal, rounded or cut off. You can leave out the leading zero (.5). No mixed numbers, commas or units.';

/**
 * Answer box for Digital SAT student-produced response (grid-in) questions.
 * The entry rules sit behind an info button; a validation message shows under the box.
 */
export function SprAnswerInput({
  value,
  onChange,
  onSubmit,
  disabled,
  submitLabel = 'Check',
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
  const [rulesPinned, setRulesPinned] = useState(false);
  const [rulesHover, setRulesHover] = useState(false);
  const infoRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number } | null>(null);
  const validation = value ? validateSprResponse(value) : { ok: false };
  const showError = touched && value.length > 0 && !validation.ok;
  const rulesOpen = rulesPinned || rulesHover;

  // The tooltip is portaled to <body> with fixed positioning so scrolling containers can't clip
  // it. It opens above the button, or below when there isn't room above.
  useLayoutEffect(() => {
    if (!rulesOpen) {
      setTooltipPos(null);
      return;
    }
    const place = () => {
      const anchor = infoRef.current?.getBoundingClientRect();
      const tip = tooltipRef.current;
      if (!anchor || !tip) return;
      const { width, height } = tip.getBoundingClientRect();
      const roomAbove = anchor.top - TOOLTIP_GAP - VIEWPORT_MARGIN;
      const top =
        roomAbove >= height || anchor.bottom + TOOLTIP_GAP + height > window.innerHeight - VIEWPORT_MARGIN
          ? Math.max(VIEWPORT_MARGIN, anchor.top - TOOLTIP_GAP - height)
          : anchor.bottom + TOOLTIP_GAP;
      const centered = anchor.left + anchor.width / 2 - width / 2;
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, centered),
        window.innerWidth - VIEWPORT_MARGIN - width
      );
      setTooltipPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [rulesOpen]);

  // Close the pinned tooltip on outside click or Escape.
  useEffect(() => {
    if (!rulesPinned) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!infoRef.current?.contains(target) && !tooltipRef.current?.contains(target)) {
        setRulesPinned(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRulesPinned(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [rulesPinned]);

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="sr-only">
        Your answer
      </label>
      <div className="flex items-center gap-3">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          maxLength={6}
          placeholder="Your answer"
          value={value}
          disabled={disabled}
          aria-invalid={showError || status === 'incorrect'}
          aria-describedby={`${id}-rules${showError ? ` ${id}-error` : ''}`}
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
          className={`min-w-0 flex-1 px-4 py-3 rounded-xl border-2 bg-slate-100 dark:bg-slate-800/70 text-base tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:outline-none focus:bg-white dark:focus:bg-slate-950 disabled:opacity-60 ${
            status === 'correct'
              ? 'border-emerald-500'
              : status === 'incorrect' || showError
              ? 'border-rose-400 focus:border-rose-500'
              : 'border-transparent focus:border-slate-900 dark:focus:border-slate-200'
          }`}
        />

        <div
          ref={infoRef}
          className="relative shrink-0"
          onMouseEnter={() => setRulesHover(true)}
          onMouseLeave={() => setRulesHover(false)}
        >
          <button
            type="button"
            onClick={() => setRulesPinned((p) => !p)}
            onFocus={() => setRulesHover(true)}
            onBlur={() => setRulesHover(false)}
            aria-label="Answer entry rules"
            aria-expanded={rulesOpen}
            aria-controls={`${id}-rules`}
            className={`h-11 w-11 flex items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              rulesOpen ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="h-5 w-5 rounded-full bg-slate-500 dark:bg-slate-400 text-white dark:text-slate-900 text-[12px] font-bold font-serif italic leading-5 text-center">
              i
            </span>
          </button>
          {typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={tooltipRef}
                id={`${id}-rules`}
                role="tooltip"
                style={tooltipPos ? { top: tooltipPos.top, left: tooltipPos.left } : { top: 0, left: 0 }}
                className={`fixed z-[60] w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl px-5 py-4 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 transition-opacity ${
                  rulesOpen && tooltipPos ? 'opacity-100' : 'opacity-0 pointer-events-none invisible'
                }`}
              >
                {SPR_RULES}
              </div>,
              document.body
            )}
        </div>

        {showSubmit && onSubmit && (
          <button
            type="button"
            onClick={onSubmit}
            disabled={disabled || !validation.ok}
            className="shrink-0 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 disabled:opacity-50 text-white dark:text-slate-900 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {submitLabel}
          </button>
        )}
      </div>
      {showError && (
        <p id={`${id}-error`} role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {validation.error}
        </p>
      )}
    </div>
  );
}
