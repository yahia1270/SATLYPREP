import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import { ChevronDown, MoreVertical, SquarePen } from 'lucide-react';
import { REGRESSION_LABELS, minPointsFor, type RegressionKind, type RegressionResult } from '../../lib/calc/analysis.ts';
import { WaveIcon, ScatterDotsIcon } from './icons.tsx';
import type { TableRowData, TableCell } from './types.ts';

const KINDS = Object.keys(REGRESSION_LABELS) as RegressionKind[];

function tex(src: string): string {
  try {
    return katex.renderToString(src, { throwOnError: false, output: 'html' });
  } catch {
    return src;
  }
}

/**
 * A menu drawn in the page body (not inside the scrolling expression list, which would clip it),
 * placed under its anchor button and closed when the list scrolls or the window resizes.
 */
function PortalMenu({
  anchor,
  align = 'left',
  width,
  onClose,
  children,
  label,
  role = 'menu',
}: {
  anchor: HTMLElement | null;
  align?: 'left' | 'right';
  width: number;
  onClose: () => void;
  children: React.ReactNode;
  label: string;
  role?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; maxHeight: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, align === 'left' ? r.left : r.right - width));
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    // open upward when there isn't room below (e.g. a table near the bottom of the screen)
    if (below < 280 && above > below) {
      setPos({ bottom: window.innerHeight - r.top + 4, left, maxHeight: Math.max(160, above - 4) });
    } else {
      setPos({ top: r.bottom + 4, left, maxHeight: Math.max(160, below - 4) });
    }
  }, [anchor, align, width]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor?.contains(t)) onClose();
    };
    const onAway = () => onClose();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onAway);
    window.addEventListener('scroll', onAway, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onAway);
      window.removeEventListener('scroll', onAway, true);
    };
  }, [anchor, onClose]);

  if (!pos) return null;
  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className="fixed z-[95] overflow-y-auto rounded-md border border-[#c8c8c8] bg-white shadow-lg py-1 text-[15px]"
      style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width, maxHeight: pos.maxHeight, fontFamily: 'Arial, "DM Sans", sans-serif' }}
    >
      {children}
    </div>,
    document.body
  );
}

export interface TableCardHandle {
  focusTop: () => void;
  focusBottom: () => void;
}

interface Props {
  row: TableRowData;
  /** 1-based table number: the columns are called x₁/y₁, x₂/y₂, … */
  number: number;
  fit: RegressionResult | null;
  pointCount: number;
  onChange: (patch: Partial<TableRowData>, group?: string) => void;
  onCopyEquation: (text: string) => void;
  onCustomRegression: () => void;
  onFocusCell: () => void;
  onArrowVertical?: (dir: 1 | -1) => void;
  registerHandle?: (h: TableCardHandle | null) => void;
  autoFocus?: boolean;
  onAutoFocused?: () => void;
}

/** A table of x/y values (typed like a spreadsheet) with an optional regression underneath. */
export function TableCard({
  row,
  number,
  fit,
  pointCount,
  onChange,
  onCopyEquation,
  onCustomRegression,
  onFocusCell,
  onArrowVertical,
  registerHandle,
  autoFocus,
  onAutoFocused,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const dropdownBtn = useRef<HTMLButtonElement | null>(null);
  const moreBtn = useRef<HTMLButtonElement | null>(null);
  const cellRefs = useRef(new Map<string, HTMLInputElement>());
  const lastRowIdxRef = useRef(Math.max(0, row.cells.length - 1));
  lastRowIdxRef.current = Math.max(0, row.cells.length - 1);

  const focusCell = (r: number, col: 'x' | 'y', caret: 'start' | 'end' | 'preserve' = 'end') =>
    requestAnimationFrame(() => {
      const el = cellRefs.current.get(`${r}:${col}`);
      if (!el) return;
      el.focus();
      if (caret === 'start') el.setSelectionRange(0, 0);
      else if (caret === 'end') el.setSelectionRange(el.value.length, el.value.length);
    });

  useLayoutEffect(() => {
    if (!registerHandle) return;
    registerHandle({
      focusTop: () => focusCell(0, 'x', 'end'),
      focusBottom: () => focusCell(lastRowIdxRef.current, 'x', 'end'),
    });
    return () => registerHandle(null);
  }, [registerHandle]);

  useEffect(() => {
    if (!autoFocus) return;
    focusCell(0, 'x', 'end');
    onAutoFocused?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  const setCell = (r: number, col: 'x' | 'y', value: string) => {
    const cells: TableCell[] = row.cells.map((c, i) => (i === r ? { ...c, [col]: value } : c));
    // Always keep one empty row at the bottom, like a spreadsheet
    const last = cells[cells.length - 1];
    if (last.x.trim() !== '' || last.y.trim() !== '') cells.push({ x: '', y: '' });
    onChange({ cells }, `table-${row.id}`);
  };

  const removeRowIfEmpty = (r: number) => {
    const c = row.cells[r];
    if (row.cells.length > 1 && !c.x.trim() && !c.y.trim()) {
      onChange({ cells: row.cells.filter((_, i) => i !== r) });
      focusCell(Math.max(0, r - 1), 'y');
      return true;
    }
    return false;
  };

  const regression = row.regression;
  const equationTex = fit?.latex ?? '';
  const stat = (label: string, value: number) => `${label}=${Number(value.toPrecision(4))}`;

  const headerCell = 'border-b border-[#9a9a9a] px-2 py-1.5 text-center font-normal text-[19px]';
  const serif = { fontFamily: '"STIX Two Text", "Times New Roman", Times, serif' } as const;

  return (
    <div className="space-y-3" onFocusCapture={onFocusCell}>
      <table className="border-collapse w-full max-w-[290px] table-fixed" style={serif}>
        <thead>
          <tr>
            <th className={`${headerCell} w-[38%] border-r border-[#9a9a9a]`}>
              <i>x</i>
              <sub className="text-[13px]">{number}</sub>
            </th>
            <th className={`${headerCell} w-[38%] border-r border-[#c8c8c8]`}>
              <span className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={row.hidden ? 'Show table points' : 'Hide table points'}
                  aria-pressed={!row.hidden}
                  onClick={() => onChange({ hidden: !row.hidden })}
                >
                  <ScatterDotsIcon color={row.color} hidden={row.hidden} size={26} />
                </button>
                <span>
                  <i>y</i>
                  <sub className="text-[13px]">{number}</sub>
                </span>
              </span>
            </th>
            <th className={`${headerCell} w-[24%]`} aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {row.cells.map((cell, r) => (
            <tr key={r}>
              {(['x', 'y'] as const).map((col) => (
                <td
                  key={col}
                  className={`p-0 ${col === 'x' ? 'border-r border-[#9a9a9a]' : 'border-r border-[#c8c8c8]'} ${
                    r < row.cells.length - 1 ? 'border-b border-[#e4e4e4]' : ''
                  }`}
                >
                  <input
                    ref={(el) => {
                      if (el) cellRefs.current.set(`${r}:${col}`, el);
                      else cellRefs.current.delete(`${r}:${col}`);
                    }}
                    inputMode="decimal"
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={`${col}${number} row ${r + 1}`}
                    value={cell[col]}
                    onChange={(e) => setCell(r, col, e.target.value)}
                    onKeyDown={(e) => {
                      const el = e.currentTarget;
                      const selStart = el.selectionStart ?? 0;
                      const selEnd = el.selectionEnd ?? selStart;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (r + 1 >= row.cells.length) onChange({ cells: [...row.cells, { x: '', y: '' }] });
                        focusCell(r + 1, col, 'end');
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        if (r + 1 < row.cells.length) {
                          focusCell(r + 1, col, 'end');
                        } else if (cell.x.trim() !== '' || cell.y.trim() !== '') {
                          onChange({ cells: [...row.cells, { x: '', y: '' }] });
                          focusCell(r + 1, col, 'end');
                        } else {
                          onArrowVertical?.(1);
                        }
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        if (r > 0) focusCell(r - 1, col, 'end');
                        else onArrowVertical?.(-1);
                      } else if (e.key === 'ArrowRight' && col === 'x' && selStart === el.value.length && selEnd === el.value.length) {
                        e.preventDefault();
                        focusCell(r, 'y', 'start');
                      } else if (e.key === 'ArrowLeft' && col === 'y' && selStart === 0 && selEnd === 0) {
                        e.preventDefault();
                        focusCell(r, 'x', 'end');
                      } else if (e.key === 'Tab' && !e.shiftKey) {
                        e.preventDefault();
                        if (col === 'x') {
                          focusCell(r, 'y', 'end');
                        } else {
                          if (r + 1 >= row.cells.length) onChange({ cells: [...row.cells, { x: '', y: '' }] });
                          focusCell(r + 1, 'x', 'end');
                        }
                      } else if (e.key === 'Tab' && e.shiftKey) {
                        if (col === 'y') {
                          e.preventDefault();
                          focusCell(r, 'x', 'end');
                        } else if (r > 0) {
                          e.preventDefault();
                          focusCell(r - 1, 'y', 'end');
                        }
                      } else if (e.key === 'Backspace' && !cell[col] && col === 'x' && !cell.y) {
                        if (removeRowIfEmpty(r)) e.preventDefault();
                      }
                    }}
                    className="block w-full min-w-0 h-[38px] bg-transparent text-center text-[18px] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#3e73cc] tabular-nums"
                    style={serif}
                  />
                </td>
              ))}
              <td className={r < row.cells.length - 1 ? 'border-b border-[#e4e4e4]' : ''} aria-hidden="true" />
            </tr>
          ))}
        </tbody>
      </table>

      {regression && (
        <div className="relative space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={regression.hidden ? 'Show regression curve' : 'Hide regression curve'}
              aria-pressed={!regression.hidden}
              onClick={() => onChange({ regression: { ...regression, hidden: !regression.hidden } })}
            >
              <WaveIcon color={regression.color} hidden={regression.hidden} size={32} />
            </button>
            <button
              ref={dropdownBtn}
              type="button"
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              onClick={() => {
                setMenuOpen((v) => !v);
                setMoreOpen(false);
              }}
              className="flex min-w-0 flex-1 items-center justify-between gap-2 max-w-[230px] rounded-md border-2 border-[#c3c3c3] bg-white px-3 py-1.5 text-[16px] text-[#222] hover:border-[#9a9a9a]"
              style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
            >
              <span className="truncate">{REGRESSION_LABELS[regression.kind]}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[#444]" />
            </button>
            <button
              ref={moreBtn}
              type="button"
              aria-label="Regression options"
              aria-expanded={moreOpen}
              onClick={() => {
                setMoreOpen((v) => !v);
                setMenuOpen(false);
              }}
              className="shrink-0 p-1 rounded hover:bg-[#ececec] text-[#555]"
            >
              <MoreVertical className="h-5 w-5" />
            </button>

            {menuOpen && (
              <PortalMenu anchor={dropdownBtn.current} width={250} label="Regression model" role="listbox" onClose={() => setMenuOpen(false)}>
                {KINDS.map((k) => (
                  <div key={k} role="option" aria-selected={k === regression.kind}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange({ regression: { ...regression, kind: k } });
                        setMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[#ececec] ${k === regression.kind ? 'bg-[#e4e4e4]' : ''}`}
                    >
                      {REGRESSION_LABELS[k]}
                    </button>
                  </div>
                ))}
                <div className="px-3 py-2 text-[12px] italic text-[#666] border-t border-[#e4e4e4]">
                  Make a custom regression model in a new line using ~.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onCustomRegression();
                    }}
                    className="not-italic text-[#3e73cc] underline"
                  >
                    Learn how
                  </button>
                </div>
              </PortalMenu>
            )}
            {moreOpen && (
              <PortalMenu anchor={moreBtn.current} align="right" width={190} label="Regression options" onClose={() => setMoreOpen(false)}>
                <button
                  type="button"
                  role="menuitem"
                  className="w-full text-left px-3 py-1.5 hover:bg-[#ececec]"
                  onClick={() => {
                    onChange({ regression: { ...regression, hidden: !regression.hidden } });
                    setMoreOpen(false);
                  }}
                >
                  {regression.hidden ? 'Show curve' : 'Hide curve'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="w-full text-left px-3 py-1.5 text-[#b4472f] hover:bg-[#ececec]"
                  onClick={() => {
                    onChange({ regression: null });
                    setMoreOpen(false);
                  }}
                >
                  Remove regression
                </button>
              </PortalMenu>
            )}
          </div>

          {fit ? (
            <div className="text-[#222] space-y-2.5">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] tracking-wide text-[#6b6b6b]" style={{ fontFamily: 'Arial, sans-serif' }}>
                  EQUATION
                  <button
                    type="button"
                    aria-label="Copy equation into a new expression"
                    title="Copy equation into a new expression"
                    onClick={() => onCopyEquation(fit.equation)}
                    className="text-[#555] hover:text-black"
                  >
                    <SquarePen className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="text-[18px] leading-8 overflow-x-auto" dangerouslySetInnerHTML={{ __html: tex(equationTex) }} />
              </div>
              <div className="flex flex-wrap items-start gap-8">
                <div>
                  <div className="text-[11px] tracking-wide text-[#6b6b6b]" style={{ fontFamily: 'Arial, sans-serif' }}>STATISTICS</div>
                  <div className="text-[17px] leading-7">
                    <div dangerouslySetInnerHTML={{ __html: tex(stat('R^{2}', fit.r2)) }} />
                    {fit.r !== undefined && <div dangerouslySetInnerHTML={{ __html: tex(stat('r', fit.r)) }} />}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] tracking-wide text-[#6b6b6b]" style={{ fontFamily: 'Arial, sans-serif' }}>RESIDUALS</div>
                  <div className="flex items-center gap-2 text-[17px]">
                    <span dangerouslySetInnerHTML={{ __html: tex(`e_{${number}}`) }} />
                    <button
                      type="button"
                      aria-pressed={regression.plotResiduals}
                      onClick={() => onChange({ regression: { ...regression, plotResiduals: !regression.plotResiduals } })}
                      className={`px-2.5 py-0.5 rounded border text-[13px] ${
                        regression.plotResiduals ? 'bg-[#3e73cc] border-[#3e73cc] text-white' : 'bg-[#f1f1f1] border-[#c3c3c3] text-[#222] hover:bg-[#e6e6e6]'
                      }`}
                      style={{ fontFamily: 'Arial, sans-serif' }}
                    >
                      plot
                    </button>
                    {regression.plotResiduals && fit.residuals.length > 0 && (
                      <span className="text-[12px] text-[#666]" style={{ fontFamily: 'Arial, sans-serif' }}>
                        points (x{number}, e{number}) graphed
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-[#777]" style={{ fontFamily: 'Arial, sans-serif' }}>
              {pointCount < minPointsFor(regression.kind)
                ? `Enter at least ${minPointsFor(regression.kind)} points to fit a ${REGRESSION_LABELS[regression.kind].toLowerCase()}.`
                : 'This model can’t be fit to these points (try different data or another model).'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

