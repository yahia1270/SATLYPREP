import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { editingLatex, lenientLatex, lineToLatex } from '../../lib/calc/latex.ts';
import { BUILTIN_FUNCTIONS } from '../../lib/calc/parser.ts';

/** Names treated as one unit by the cursor and backspace (sin, sqrt, arcsin, …). */
const ATOMS = Object.keys(BUILTIN_FUNCTIONS)
  .filter((n) => n.length > 1)
  .sort((a, b) => b.length - a.length);

/** Length of the atom that starts at `pos` (dir 1) or ends at `pos` (dir -1); otherwise 1. */
function stepSize(value: string, pos: number, dir: 1 | -1): number {
  for (const name of ATOMS) {
    const start = dir === 1 ? pos : pos - name.length;
    if (start >= 0 && value.slice(start, start + name.length).toLowerCase() === name.toLowerCase()) return name.length;
  }
  return 1;
}

function renderTex(tex: string): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode: false, output: 'html' });
  } catch {
    return '';
  }
}

/** Opening pairs auto-closed while typing, like the on-screen math editors students know. */
const CLOSERS: Record<string, string> = { '(': ')', '[': ']' };

export interface MathRowHandle {
  focus: () => void;
  insert: (text: string) => void;
  moveCaret: (delta: number) => void;
  backspace: () => void;
}

interface Props {
  value: string;
  userFunctions: Set<string>;
  focused: boolean;
  ariaLabel: string;
  onChange: (next: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onArrowVertical: (dir: 1 | -1) => void;
  registerHandle: (h: MathRowHandle | null) => void;
  /** Smaller type for the scientific calculator's single line. */
  large?: boolean;
}

/**
 * One typeset expression. The text the student types lives in a transparent <input> (so editing,
 * selection, copy/paste and the physical keyboard all work), and a KaTeX rendering of that text —
 * with the cursor drawn inside the math — is shown on top.
 */
export function MathRow({
  value,
  userFunctions,
  focused,
  ariaLabel,
  onChange,
  onFocus,
  onBlur,
  onEnter,
  onBackspaceEmpty,
  onArrowVertical,
  registerHandle,
  large,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [caret, setCaret] = useState(value.length);
  const [blink, setBlink] = useState(true);

  const syncCaret = () => {
    const el = inputRef.current;
    if (el) setCaret(el.selectionStart ?? el.value.length);
  };

  /**
   * Cursor position to apply once React has written the new value into the input. Setting it
   * in a layout effect (not a later animation frame) means the next keystroke, even a very fast
   * one, always lands in the right place.
   */
  const pendingSel = useRef<number | null>(null);

  const setSelection = (pos: number) => {
    pendingSel.current = pos;
    const el = inputRef.current;
    if (el) {
      el.focus();
      const clamped = Math.min(pos, el.value.length);
      el.setSelectionRange(clamped, clamped);
      setCaret(clamped);
    }
  };

  useLayoutEffect(() => {
    const pos = pendingSel.current;
    const el = inputRef.current;
    if (pos === null || !el) return;
    pendingSel.current = null;
    if (document.activeElement !== el) el.focus();
    const clamped = Math.min(pos, el.value.length);
    el.setSelectionRange(clamped, clamped);
    setCaret(clamped);
  });

  const apply = (next: string, pos: number) => {
    onChange(next);
    setSelection(pos);
  };

  useLayoutEffect(() => {
    registerHandle({
      focus: () => setSelection(inputRef.current?.value.length ?? 0),
      insert: (text) => {
        const el = inputRef.current;
        if (!el) return;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? start;
        // function names and roots open a pair: sin( → sin(|)
        const open = text.endsWith('(') ? '(' : null;
        const full = open ? text + ')' : text;
        apply(el.value.slice(0, start) + full + el.value.slice(end), start + (open ? text.length : full.length));
      },
      moveCaret: (delta) => {
        const el = inputRef.current;
        if (!el) return;
        const from = el.selectionStart ?? 0;
        const dir = delta < 0 ? -1 : 1;
        const pos = Math.max(0, Math.min(el.value.length, from + dir * stepSize(el.value, from, dir)));
        setSelection(pos);
      },
      backspace: () => {
        const el = inputRef.current;
        if (!el) return;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? start;
        if (start === end && start === 0) return;
        const from = start === end ? start - stepSize(el.value, start, -1) : start;
        const pairClosed = start === end && CLOSERS[el.value[from]] === el.value[end];
        apply(el.value.slice(0, from) + el.value.slice(pairClosed ? end + 1 : end), from);
      },
    });
    return () => registerHandle(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registerHandle]);

  // Blink the caret only while focused
  useEffect(() => {
    if (!focused) return;
    setBlink(true);
    const t = setInterval(() => setBlink((b) => !b), 530);
    return () => clearInterval(t);
  }, [focused, value, caret]);

  const html = useMemo(() => {
    if (!value) return '';
    const tex = focused
      ? editingLatex(value, caret, userFunctions)
      : lineToLatex(value, userFunctions) ?? lenientLatex(value, userFunctions);
    return tex ? renderTex(tex) : '';
  }, [value, caret, focused, userFunctions]);

  const fallbackText = value && !html ? value : '';

  return (
    <div
      className={`relative w-full ${large ? 'min-h-[44px] text-[22px]' : 'min-h-[40px] text-[19px]'} leading-[40px] cursor-text`}
      style={{ fontFamily: '"Times New Roman", Times, serif' }}
      onMouseDown={(e) => {
        // Clicking the typeset math focuses the row and puts the cursor at the end.
        if (e.target !== inputRef.current) {
          e.preventDefault();
          setSelection(inputRef.current?.value.length ?? 0);
        }
      }}
    >
      <div
        className={`calc-math ${blink ? '' : 'calc-math-nocaret'} overflow-x-auto overflow-y-hidden whitespace-nowrap`}
        aria-hidden="true"
      >
        {html ? (
          <span dangerouslySetInnerHTML={{ __html: html }} />
        ) : fallbackText ? (
          <span className="italic">{fallbackText}</span>
        ) : focused ? (
          <span className="inline-block h-[1.15em] w-[2px] translate-y-[3px] bg-[#2f6fb5]" style={{ opacity: blink ? 1 : 0 }} />
        ) : null}
      </div>
      <input
        ref={inputRef}
        value={value}
        aria-label={ariaLabel}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        inputMode="text"
        onFocus={() => {
          onFocus();
          syncCaret();
        }}
        onBlur={onBlur}
        onSelect={syncCaret}
        onClick={syncCaret}
        onKeyUp={syncCaret}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
        }}
        onKeyDown={(e) => {
          const el = e.currentTarget;
          const start = el.selectionStart ?? el.value.length;
          const end = el.selectionEnd ?? start;
          if (e.key === 'Enter') {
            e.preventDefault();
            onEnter();
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            onArrowVertical(e.key === 'ArrowDown' ? 1 : -1);
          } else if (e.key === 'Backspace' && el.value === '') {
            e.preventDefault();
            onBackspaceEmpty();
          } else if (e.key in CLOSERS && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            const sel = el.value.slice(start, end);
            apply(el.value.slice(0, start) + e.key + sel + CLOSERS[e.key] + el.value.slice(end), start + 1 + (sel ? sel.length + 1 : 0));
          } else if ((e.key === ')' || e.key === ']') && el.value[start] === e.key && start === end) {
            e.preventDefault(); // type over the auto-inserted closer
            setSelection(start + 1);
          } else if (e.key === 'Backspace' && start === end && start > 0 && CLOSERS[el.value[start - 1]] === el.value[start]) {
            e.preventDefault(); // delete an empty pair together
            apply(el.value.slice(0, start - 1) + el.value.slice(start + 1), start - 1);
          } else if (e.key === 'Backspace' && start === end && start > 0 && stepSize(el.value, start, -1) > 1) {
            e.preventDefault(); // delete a whole function name (sin, sqrt, …)
            const n = stepSize(el.value, start, -1);
            apply(el.value.slice(0, start - n) + el.value.slice(start), start - n);
          } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && start === end && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
            const dir = e.key === 'ArrowLeft' ? -1 : 1;
            const n = stepSize(el.value, start, dir);
            if (n > 1) {
              e.preventDefault();
              setSelection(start + dir * n);
            }
          }
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-text"
        style={{ fontSize: 16, caretColor: 'transparent' }}
      />
    </div>
  );
}
