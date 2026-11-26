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
  /** Slightly tighter height for slider rows. */
  compact?: boolean;
  /** Scientific: show long numbers with thin-space grouping (5 555). */
  groupDigits?: boolean;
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
  compact,
  groupDigits,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startScroll: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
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

  // Keep the KaTeX caret visible inside the overflow container when moving with the keyboard or typing
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container || !focused) return;
    if (container.scrollWidth <= container.clientWidth) {
      if (container.scrollLeft !== 0) container.scrollLeft = 0;
      return;
    }
    const caretEl = container.querySelector('.rule') as HTMLElement | null;
    if (!caretEl) return;
    const cRect = container.getBoundingClientRect();
    const kRect = caretEl.getBoundingClientRect();
    const pad = 10;
    if (kRect.right > cRect.right - pad) {
      container.scrollLeft += kRect.right - (cRect.right - pad);
    } else if (kRect.left < cRect.left + pad) {
      container.scrollLeft -= cRect.left + pad - kRect.left;
    }
  }, [value, caret, focused]);

  const html = useMemo(() => {
    if (!value) return '';
    const tex = focused
      ? editingLatex(value, caret, userFunctions, groupDigits)
      : lineToLatex(value, userFunctions, groupDigits) ?? lenientLatex(value, userFunctions, groupDigits);
    return tex ? renderTex(tex) : '';
  }, [value, caret, focused, userFunctions, groupDigits]);

  const fallbackText = value && !html ? value : '';

  const heightCls = large
    ? 'min-h-[44px] leading-[44px] text-[22px]'
    : compact
    ? 'min-h-[34px] leading-[34px] text-[19px]'
    : 'min-h-[40px] leading-[40px] text-[19px]';

  return (
    <div
      className={`relative w-full ${heightCls} cursor-text touch-pan-y select-none`}
      style={{ fontFamily: '"STIX Two Text", "Times New Roman", Times, serif' }}
      onWheel={(e) => {
        const container = scrollRef.current;
        if (!container || container.scrollWidth <= container.clientWidth) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
        if (delta !== 0) {
          container.scrollLeft += delta;
          e.preventDefault();
        }
      }}
      onPointerDown={(e) => {
        const container = scrollRef.current;
        if (!container || container.scrollWidth <= container.clientWidth) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startScroll: container.scrollLeft,
          moved: false,
        };
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current;
        const container = scrollRef.current;
        if (!drag || drag.pointerId !== e.pointerId || !container) return;
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (!drag.moved && Math.abs(dx) > 4 && Math.abs(dx) >= Math.abs(dy)) {
          drag.moved = true;
          try {
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          } catch {
            // ignore synthetic events
          }
        }
        if (drag.moved) {
          container.scrollLeft = drag.startScroll - dx;
        }
      }}
      onPointerUp={(e) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        if (drag.moved) {
          suppressClickRef.current = true;
          setTimeout(() => {
            suppressClickRef.current = false;
          }, 50);
        }
        dragRef.current = null;
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      onMouseDown={(e) => {
        // Clicking the typeset math focuses the row and puts the cursor at the end.
        if (e.target !== inputRef.current) {
          e.preventDefault();
          setSelection(inputRef.current?.value.length ?? 0);
        }
      }}
    >
      <div
        ref={scrollRef}
        className={`calc-math ${blink ? '' : 'calc-math-nocaret'} no-scrollbar overflow-x-auto overflow-y-hidden whitespace-nowrap`}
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
        onFocus={(e) => {
          if (suppressClickRef.current) {
            e.currentTarget.blur();
            return;
          }
          onFocus();
          syncCaret();
        }}
        onBlur={onBlur}
        onSelect={syncCaret}
        onClick={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            return;
          }
          syncCaret();
        }}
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
