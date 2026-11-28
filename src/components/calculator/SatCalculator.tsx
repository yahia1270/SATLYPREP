import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  ChevronsDown,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Keyboard,
  Minus,
  Plus,
  Redo2,
  Table2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { buildModel, type ModelItem } from '../../lib/calc/model.ts';
import { curvesFrom, findIntersections } from '../../lib/calc/intersect.ts';
import { applyPointAnchors, dragOnCurve, formatPoint, roundToPixel, specialPointsOn, type PointAnchor } from '../../lib/calc/points.ts';
import { compile, formatComplex, formatNumber, groupDigits, toFraction } from '../../lib/calc/evaluate.ts';
import { formatParam } from '../../lib/calc/regression.ts';
import { parseExpression } from '../../lib/calc/parser.ts';
import {
  keyPoints as computeKeyPoints,
  regress,
  solveEquation,
  type KeyPoint,
  type RegressionKind,
  type RegressionResult,
} from '../../lib/calc/analysis.ts';
import { GraphCanvas, type ExtraCurve, type View } from './GraphCanvas.tsx';
import { Keypad, type KeypadTab } from './Keypad.tsx';
import { MathRow, type MathRowHandle } from './MathRow.tsx';
import { TableCard, type TableCardHandle } from './TableCard.tsx';
import { ColorDot, PointDotIcon, RegressionIcon, SliderLoopIcon, SliderPlayIcon, WarningIcon, WaveIcon, ZoomFitIcon, type SliderAnimMode } from './icons.tsx';
import { PALETTE, newId, type ExprRow, type Row, type TableRowData } from './types.ts';
import { useHistory } from './useHistory.ts';

const HOME_VIEW: View = { xmin: -10, xmax: 10, ymin: -7, ymax: 7 };
const FUNC_DEF_RE = /^\s*([A-Za-wz])\s*\(\s*[A-Za-z](?:\s*,\s*[A-Za-z])*\s*\)\s*=/;
const BLUE = '#3370d4';
const MATH_FONT = '"STIX Two Text", "Times New Roman", Times, "Liberation Serif", serif';
const SLIDER_SPEEDS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8] as const;

function formatBoundDisplay(v: number): string {
  const clean = Number.isFinite(v) ? Number(v.toPrecision(7)) : 0;
  return String(clean).replace('-', '−');
}

function tex(src: string): string {
  try {
    return katex.renderToString(src, { throwOnError: false, output: 'html' });
  } catch {
    return src;
  }
}

function toTexVar(name: string): string {
  const idx = name.indexOf('_');
  if (idx < 0) return name === 'theta' ? '\\theta' : name;
  const base = name.slice(0, idx);
  const sub = name.slice(idx + 1);
  const texBase = base === 'theta' ? '\\theta' : base;
  return `${texBase}_{${sub}}`;
}

function toTexVal(val: number): string {
  const s = formatParam(val);
  const m = /^(-?\d+(?:\.\d+)?)e([+-]?\d+)$/i.exec(s);
  if (!m) return s === 'undefined' ? '\\text{undefined}' : s;
  return `${m[1]}\\times 10^{${Number(m[2])}}`;
}

function snapSliderValue(raw: number, min: number, max: number, step?: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const s = step && step > 0 ? step : (hi - lo || 20) / 200;
  const stepped = lo + Math.round((raw - lo) / s) * s;
  const clamped = Math.max(lo, Math.min(hi, stepped));
  return Number(clamped.toPrecision(10));
}

function SliderBoundsEditor({
  varName,
  min,
  max,
  step,
  initialField,
  onCommit,
  onClose,
}: {
  varName: string;
  min: number;
  max: number;
  step?: number;
  initialField: 'min' | 'max' | 'step' | null;
  onCommit: (patch: { min: number; max: number; step?: number }) => void;
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const minRef = useRef<HTMLInputElement | null>(null);
  const maxRef = useRef<HTMLInputElement | null>(null);
  const stepRef = useRef<HTMLInputElement | null>(null);
  const [minDraft, setMinDraft] = useState(() => formatBoundDisplay(min));
  const [maxDraft, setMaxDraft] = useState(() => formatBoundDisplay(max));
  const [stepDraft, setStepDraft] = useState(() => (step && step > 0 ? String(step) : ''));

  const draftsRef = useRef({ minDraft, maxDraft, stepDraft });
  draftsRef.current = { minDraft, maxDraft, stepDraft };

  const commitNow = useCallback(() => {
    const d = draftsRef.current;
    const nextMin = Number(d.minDraft.trim().replace(/−/g, '-'));
    const nextMax = Number(d.maxDraft.trim().replace(/−/g, '-'));
    const trimmedStep = d.stepDraft.trim().replace(/−/g, '-');
    const parsedStep = trimmedStep ? Number(trimmedStep) : NaN;
    onCommit({
      min: Number.isFinite(nextMin) ? nextMin : min,
      max: Number.isFinite(nextMax) ? nextMax : max,
      step: trimmedStep === '' ? undefined : Number.isFinite(parsedStep) && parsedStep > 0 ? parsedStep : step,
    });
  }, [max, min, onCommit, step]);

  useEffect(() => {
    if (!initialField) return;
    const target = initialField === 'max' ? maxRef.current : initialField === 'step' ? stepRef.current : minRef.current;
    if (target) {
      target.focus();
      target.select();
    }
  }, [initialField]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      const rowEl = containerRef.current?.closest('[data-row-id]');
      const insideRow = rowEl ? rowEl.contains(e.target as Node) : containerRef.current?.contains(e.target as Node);
      if (!insideRow) {
        commitNow();
        onClose();
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [commitNow, onClose]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitNow();
      onClose();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => {
        commitNow();
        const nextFocus = e.relatedTarget as Node | null;
        const rowEl = containerRef.current?.closest('[data-row-id]');
        if (nextFocus && rowEl && !rowEl.contains(nextFocus)) {
          onClose();
        }
      }}
      className="flex flex-wrap items-center gap-1.5 pt-1 pb-1.5 text-[15px] text-[#111111]"
    >
      <input
        ref={minRef}
        type="text"
        inputMode="decimal"
        aria-label={`${varName} minimum`}
        value={minDraft}
        onChange={(e) => setMinDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-[46px] border-b border-[#b5b5b5] focus:border-[#3370d4] bg-transparent text-center text-[14.5px] text-[#111111] tabular-nums outline-none pb-0.5"
        style={{ fontFamily: MATH_FONT }}
      />
      <span className="select-none whitespace-nowrap text-[15px]" style={{ fontFamily: MATH_FONT }}>
        ≤ <i>{varName}</i> ≤
      </span>
      <input
        ref={maxRef}
        type="text"
        inputMode="decimal"
        aria-label={`${varName} maximum`}
        value={maxDraft}
        onChange={(e) => setMaxDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-[46px] border-b border-[#b5b5b5] focus:border-[#3370d4] bg-transparent text-center text-[14.5px] text-[#111111] tabular-nums outline-none pb-0.5"
        style={{ fontFamily: MATH_FONT }}
      />
      <span className="ml-2 text-[13.5px] text-[#222222] select-none" style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}>
        Step:
      </span>
      <input
        ref={stepRef}
        type="text"
        inputMode="decimal"
        aria-label={`${varName} step`}
        value={stepDraft}
        onChange={(e) => setStepDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-[46px] border-b border-[#b5b5b5] focus:border-[#3370d4] bg-transparent text-center text-[14.5px] text-[#111111] tabular-nums outline-none pb-0.5"
        style={{ fontFamily: MATH_FONT }}
      />
    </div>
  );
}

function DesmosSlider({
  varName,
  value,
  min,
  max,
  step,
  onChangeValue,
  onOpenBounds,
  onDragEnd,
}: {
  varName: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChangeValue: (next: number) => void;
  onOpenBounds: (field: 'min' | 'max' | 'step' | null) => void;
  onDragEnd?: () => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const span = hi - lo;
  const pct = span > 0 ? Math.max(0, Math.min(100, ((value - lo) / span) * 100)) : 50;

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || span <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onChangeValue(snapSliderValue(lo + ratio * span, lo, hi, step));
  };

  return (
    <div className="flex items-center gap-2.5 pt-0.5 pb-1 select-none">
      <button
        type="button"
        aria-label={`Edit ${varName} minimum (${formatBoundDisplay(min)})`}
        onClick={(e) => {
          e.stopPropagation();
          onOpenBounds('min');
        }}
        className="min-w-[28px] max-w-[44px] truncate shrink-0 bg-transparent text-left text-[13px] text-[#666666] hover:text-[#111111] tabular-nums py-0.5 cursor-pointer"
        style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
      >
        {formatBoundDisplay(min)}
      </button>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`${varName} value`}
        aria-valuemin={lo}
        aria-valuemax={hi}
        aria-valuenow={value}
        className="group/slider relative flex-1 h-[24px] flex items-center cursor-pointer touch-none focus:outline-none"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setDragging(true);
          onDragEnd?.();
          try {
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          } catch {
            // ignore synthetic events
          }
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          setDragging(false);
          onDragEnd?.();
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore synthetic events
          }
        }}
        onPointerCancel={() => {
          setDragging(false);
          onDragEnd?.();
        }}
        onKeyDown={(e) => {
          const s = step && step > 0 ? step : (span || 20) / 100;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChangeValue(snapSliderValue(value + s, lo, hi, s));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChangeValue(snapSliderValue(value - s, lo, hi, s));
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            onChangeValue(snapSliderValue(value + s * 10, lo, hi, s));
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            onChangeValue(snapSliderValue(value - s * 10, lo, hi, s));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onChangeValue(lo);
          } else if (e.key === 'End') {
            e.preventDefault();
            onChangeValue(hi);
          }
        }}
      >
        <div className="w-full h-[4px] rounded-full bg-[#e0e0e0]" />
        <div
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[22px] h-[22px] rounded-full flex items-center justify-center transition-colors ${
            dragging ? 'bg-[#2f72dc]/40' : 'bg-[#2f72dc]/28 group-hover/slider:bg-[#2f72dc]/36'
          }`}
          style={{ left: `${pct}%` }}
        >
          <span className="w-[9px] h-[9px] rounded-full bg-[#2f72dc]" />
        </div>
      </div>
      <button
        type="button"
        aria-label={`Edit ${varName} maximum (${formatBoundDisplay(max)})`}
        onClick={(e) => {
          e.stopPropagation();
          onOpenBounds('max');
        }}
        className="min-w-[28px] max-w-[44px] truncate shrink-0 bg-transparent text-right text-[13px] text-[#666666] hover:text-[#111111] tabular-nums py-0.5 cursor-pointer"
        style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
      >
        {formatBoundDisplay(max)}
      </button>
    </div>
  );
}

function GearIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path fillRule="evenodd" d="M19.4 13a7.7 7.7 0 0 0 0-2l2.1-1.6a.5.5 0 0 0 .1-.6l-2-3.5a.5.5 0 0 0-.6-.2l-2.5 1a7.3 7.3 0 0 0-1.7-1l-.4-2.6a.5.5 0 0 0-.5-.4h-4a.5.5 0 0 0-.5.4l-.4 2.6a7.3 7.3 0 0 0-1.7 1l-2.5-1a.5.5 0 0 0-.6.2l-2 3.5a.5.5 0 0 0 .1.6L4.6 11a7.7 7.7 0 0 0 0 2l-2.1 1.6a.5.5 0 0 0-.1.6l2 3.5c.1.2.4.3.6.2l2.5-1c.5.4 1.1.7 1.7 1l.4 2.6c0 .2.2.4.5.4h4c.2 0 .5-.2.5-.4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1c.2.1.5 0 .6-.2l2-3.5a.5.5 0 0 0-.1-.6zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" />
    </svg>
  );
}

interface SavedState {
  rows: Row[];
  angleMode: 'rad' | 'deg';
}

function blankRow(color = PALETTE[0]): ExprRow {
  return { type: 'expr', id: newId(), text: '', color };
}

/** Reads saved rows, upgrading the two earlier saved formats. */
function loadSaved(storageKey: string): SavedState | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (raw) return JSON.parse(raw) as SavedState;
    if (storageKey !== 'satly-calculator-v3') return null;
    const v2 = window.sessionStorage.getItem('satly-calculator-v2');
    if (v2) {
      const old = JSON.parse(v2) as { rows: Array<Record<string, unknown>>; angleMode?: 'rad' | 'deg' };
      const rows: Row[] = old.rows.map((r) => {
        if (r.type !== 'table') return r as unknown as Row;
        const reg = r.regression;
        return {
          ...(r as unknown as TableRowData),
          regression:
            typeof reg === 'string' && reg !== 'none'
              ? { kind: reg as RegressionKind, color: PALETTE[1], plotResiduals: false }
              : null,
        };
      });
      return { rows, angleMode: old.angleMode ?? 'rad' };
    }
  } catch {
    // ignore corrupt storage
  }
  return null;
}

const fmt = (v: number) => formatNumber(Math.round(v * 1e6) / 1e6, 10);

/** A table cell as a number: plain numbers, fractions (1/2), π, e… */
function evalCell(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return Number(t);
  try {
    const v = compile(parseExpression(t), { angleMode: 'rad', functions: {} })({});
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

interface Props {
  /** "scientific" hides the graph and keeps the keypad open (a list of calculations). */
  variant?: 'graphing' | 'scientific';
  /** Pop Out layout: graph on top, expression list underneath. */
  stacked?: boolean;
}

export function SatCalculator({ variant = 'graphing', stacked = false }: Props) {
  const scientific = variant === 'scientific';
  const storageKey = scientific ? 'satly-calculator-v3-scientific' : 'satly-calculator-v3';
  const saved = useMemo(() => loadSaved(storageKey), [storageKey]);
  const history = useHistory<Row[]>(saved?.rows?.length ? saved.rows : [blankRow()]);
  const rows = history.value;
  const [angleMode, setAngleMode] = useState<'rad' | 'deg'>(saved?.angleMode ?? 'rad');
  const [view, setView] = useState<View>(HOME_VIEW);
  const [squareUnits, setSquareUnits] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showNumbers, setShowNumbers] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(scientific);
  const [keypadTab, setKeypadTab] = useState<KeypadTab>('123');
  const [wrenchOpen, setWrenchOpen] = useState(false);
  const [bigFont, setBigFont] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [brailleMode, setBrailleMode] = useState(false);
  const [complexMode, setComplexMode] = useState(false);
  const [minorGrid, setMinorGrid] = useState(true);
  const [polar, setPolar] = useState(false);
  const [arrows, setArrows] = useState(false);
  const [showXAxis, setShowXAxis] = useState(true);
  const [showYAxis, setShowYAxis] = useState(true);
  const [xLabel, setXLabel] = useState('x');
  const [yLabel, setYLabel] = useState('y');
  const [xScale, setXScale] = useState<'linear' | 'log'>('linear');
  const [yScale, setYScale] = useState<'linear' | 'log'>('linear');
  const [lockViewport, setLockViewport] = useState(false);
  const [xStepText, setXStepText] = useState('');
  const [yStepText, setYStepText] = useState('');
  const [moreOptions, setMoreOptions] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [playingSliders, setPlayingSliders] = useState<Record<string, 1 | -1>>({});
  const [sliderModes, setSliderModes] = useState<Record<string, SliderAnimMode>>({});
  const [sliderSpeeds, setSliderSpeeds] = useState<Record<string, number>>({});
  const [boundsEditing, setBoundsEditing] = useState<{ rowId: string; field: 'min' | 'max' | 'step' | null } | null>(null);
  const [animMenu, setAnimMenu] = useState<{ rowId: string; top: number; arrowTop: number } | null>(null);
  const handles = useRef(new Map<string, MathRowHandle>());
  const tableHandles = useRef(new Map<string, TableCardHandle>());
  const labelInputRefs = useRef(new Map<string, HTMLInputElement>());
  const wrenchPopoverRef = useRef<HTMLDivElement | null>(null);
  const wrenchBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastFocused = useRef<string | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const pendingTableFocus = useRef<string | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const animPopoverRef = useRef<HTMLDivElement | null>(null);
  const sliderJustDraggedRef = useRef(false);
  const markSliderDragged = useCallback(() => {
    sliderJustDraggedRef.current = true;
    window.setTimeout(() => {
      sliderJustDraggedRef.current = false;
    }, 0);
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify({ rows, angleMode } satisfies SavedState));
    } catch {
      // storage unavailable
    }
  }, [rows, angleMode, storageKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!addMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (!addMenuRef.current?.contains(e.target as Node)) setAddMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [addMenuOpen]);

  useEffect(() => {
    if (!animMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (animPopoverRef.current?.contains(target)) return;
      if (target?.closest('[data-slider-anim-btn="true"]')) return;
      setAnimMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAnimMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [animMenu]);

  useEffect(() => {
    if (!wrenchOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (wrenchPopoverRef.current?.contains(target)) return;
      if (wrenchBtnRef.current?.contains(target)) return;
      if (target?.closest('[aria-label="Calculator settings"]')) return;
      setWrenchOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWrenchOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [wrenchOpen]);

  // Focus a freshly added row once it is mounted
  useEffect(() => {
    const id = pendingFocus.current;
    if (id && handles.current.has(id)) {
      pendingFocus.current = null;
      handles.current.get(id)!.focus();
    }
  });

  // ---- derived data ---------------------------------------------------------------------------------
  const exprRows = useMemo(() => rows.filter((r): r is ExprRow => r.type === 'expr'), [rows]);
  const tableRows = useMemo(() => rows.filter((r): r is TableRowData => r.type === 'table'), [rows]);

  const tableData = useMemo(() => {
    const out = new Map<string, { number: number; xs: number[]; ys: number[]; fit: RegressionResult | null }>();
    tableRows.forEach((t, i) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const c of t.cells) {
        const x = evalCell(c.x);
        const y = evalCell(c.y);
        if (x !== null && y !== null) {
          xs.push(x);
          ys.push(y);
        }
      }
      out.set(t.id, { number: i + 1, xs, ys, fit: t.regression ? regress(t.regression.kind, xs, ys) : null });
    });
    return out;
  }, [tableRows]);

  const lists = useMemo(() => {
    const l: Record<string, number[]> = {};
    for (const d of tableData.values()) {
      l[`x_${d.number}`] = d.xs;
      l[`y_${d.number}`] = d.ys;
    }
    return l;
  }, [tableData]);

  const baseModel = useMemo(() => buildModel(exprRows, angleMode, lists, complexMode), [exprRows, angleMode, lists, complexMode]);
  const [plotResidualsMap, setPlotResidualsMap] = useState<Record<string, boolean>>({});

  const extras: ExtraCurve[] = useMemo(() => {
    const list: ExtraCurve[] = [];
    for (const t of tableRows) {
      const d = tableData.get(t.id);
      if (!d) continue;
      if (!t.hidden) list.push({ id: `${t.id}-pts`, color: t.color, points: d.xs.map((x, i) => [x, d.ys[i]]) });
      if (t.regression && d.fit && !t.regression.hidden) {
        list.push({ id: `${t.id}-fit`, color: t.regression.color, fx: d.fit.predict });
        if (t.regression.plotResiduals) {
          list.push({ id: `${t.id}-res`, color: t.regression.color, points: d.xs.map((x, i) => [x, d.fit!.residuals[i]]) });
        }
      }
    }
    for (const item of baseModel.items) {
      if (item.kind === 'fit' && item.fit && !item.hidden && plotResidualsMap[item.id]) {
        const xs =
          (item.fit.indepVar ? lists[item.fit.indepVar] : undefined) ??
          (item.fit.table ? lists[`x_${item.fit.table}`] : undefined);
        if (xs && xs.length > 0 && item.fit.residuals.length > 0) {
          list.push({
            id: `${item.id}-res`,
            color: item.color,
            points: xs.slice(0, item.fit.residuals.length).map((x, i) => [x, item.fit!.residuals[i]]),
          });
        }
      }
    }
    return list;
  }, [tableRows, tableData, baseModel.items, plotResidualsMap, lists]);

  // Automatic intersections. The solver works on a window 3× the viewport, so panning inside it
  // needs no recalculation; leaving it, or zooming a lot, recomputes after a short debounce.
  // Changing an expression or slider value rebuilds the model and recomputes immediately.
  const [isectWin, setIsectWin] = useState<View>(view);
  useEffect(() => {
    const w = isectWin;
    const wx = w.xmax - w.xmin, wy = w.ymax - w.ymin;
    const vx = view.xmax - view.xmin, vy = view.ymax - view.ymin;
    const inside = view.xmin >= w.xmin - wx && view.xmax <= w.xmax + wx && view.ymin >= w.ymin - wy && view.ymax <= w.ymax + wy;
    const zoomOk = vx / wx > 0.35 && vx / wx < 3 && vy / wy > 0.35 && vy / wy < 3;
    if (inside && zoomOk) return;
    const t = window.setTimeout(() => setIsectWin(view), 140);
    return () => window.clearTimeout(t);
  }, [view, isectWin]);
  const isectPoints = useMemo(
    () => (scientific ? [] : findIntersections(curvesFrom(baseModel.items, extras), isectWin).points),
    [scientific, baseModel, extras, isectWin]
  );

  // Curves by id (row ids; table fits use `<row>-fit`): what clicked points are attached to.
  const curveById = useMemo(() => new Map(curvesFrom(baseModel.items, extras).map((c) => [c.id, c])), [baseModel, extras]);
  // Points made by clicking a graph are re-resolved against the CURRENT graphs on every change, so
  // they stay on their parent graph (and at their intersection) as expressions and sliders change.
  const model = useMemo(
    () => (scientific ? baseModel : applyPointAnchors(baseModel, exprRows, curveById, isectWin)),
    [scientific, baseModel, exprRows, curveById, isectWin]
  );
  const itemById = useMemo(() => new Map(model.items.map((i) => [i.id, i])), [model]);
  const userFunctions = useMemo(() => {
    const set = new Set<string>();
    for (const r of exprRows) {
      const m = FUNC_DEF_RE.exec(r.text);
      if (m) set.add(m[1]);
    }
    return set;
  }, [exprRows]);

  const solutions = useMemo(() => {
    const out = new Map<string, number[]>();
    for (const it of model.items) {
      if (it.solveFor === 'x' && it.hxy) out.set(it.id, solveEquation((x) => it.hxy!(x, 0)).slice(0, 8));
    }
    return out;
  }, [model]);

  const keyPts = useMemo(() => {
    if (scientific || !selectedId) return [];
    const sel = itemById.get(selectedId);
    if (sel?.hidden) return [];
    if (sel?.fx && !sel.suppressGraph && ['explicit-y', 'funcdef', 'fit'].includes(sel.kind)) {
      return computeKeyPoints(sel.fx, view.xmin, view.xmax)
        .map((p) => ({ ...p, color: sel.color }))
        .slice(0, 40);
    }
    const curve = curveById.get(selectedId) ?? curveById.get(`${selectedId}-fit`);
    if (!curve) return [];
    return specialPointsOn(curve, view)
      .map((p) => ({
        x: p.x,
        y: p.y,
        kind: (Math.abs(p.y) < 1e-9 ? 'zero' : 'y-intercept') as KeyPoint['kind'],
        color: curve.color,
      }))
      .slice(0, 40);
  }, [scientific, selectedId, itemById, curveById, view]);


  const playingRef = useRef(playingSliders);
  playingRef.current = playingSliders;
  const sliderModesRef = useRef(sliderModes);
  sliderModesRef.current = sliderModes;
  const sliderSpeedsRef = useRef(sliderSpeeds);
  sliderSpeedsRef.current = sliderSpeeds;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const itemByIdRef = useRef(itemById);
  itemByIdRef.current = itemById;

  const hasPlayingSliders = Object.keys(playingSliders).length > 0;
  // `history` is a new object every render; only its stable `set` may be an effect dependency,
  // otherwise the animation loop restarts every frame and the slider crawls.
  const historySet = history.set;
  useEffect(() => {
    if (!hasPlayingSliders) return;
    let raf = 0;
    let lastTime = performance.now();
    const floatValues = new Map<string, number>();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const dirs = { ...playingRef.current };
      let dirsChanged = false;
      const updates = new Map<string, string>();

      for (const id of Object.keys(dirs)) {
        const row = rowsRef.current.find((r): r is ExprRow => r.type === 'expr' && r.id === id);
        const item = itemByIdRef.current.get(id);
        if (!row || !item || item.kind !== 'vardef' || !item.isSlider || !item.varName) {
          delete dirs[id];
          dirsChanged = true;
          continue;
        }
        const range = row.slider ?? { min: -10, max: 10 };
        const lo = Math.min(range.min, range.max);
        const hi = Math.max(range.min, range.max);
        const span = hi - lo;
        if (span <= 0 && (sliderModesRef.current[id] ?? 'bounce') !== 'infinite') continue;

        let cur = floatValues.get(id) ?? item.value ?? lo;
        const speedMult = sliderSpeedsRef.current[id] ?? 1;
        const speed = ((span > 0 ? span : 20) / 4.5) * speedMult;
        let dir = dirs[id];
        const mode = sliderModesRef.current[id] ?? 'bounce';

        if (mode === 'infinite') {
          cur += speed * dt;
          floatValues.set(id, cur);
          const step = range.step && range.step > 0 ? range.step : (span || 20) / 200;
          const rounded = Number((Math.round(cur / step) * step).toPrecision(10));
          updates.set(id, `${item.varName} = ${rounded}`);
          continue;
        }

        cur += (mode === 'bounce' ? dir : 1) * speed * dt;

        if (cur >= hi) {
          if (mode === 'bounce') {
            cur = hi;
            dir = -1;
            dirs[id] = -1;
            dirsChanged = true;
          } else if (mode === 'once') {
            cur = hi;
            delete dirs[id];
            dirsChanged = true;
          } else {
            cur = lo + ((cur - hi) % span);
          }
        } else if (cur <= lo) {
          if (mode === 'bounce') {
            cur = lo;
            dir = 1;
            dirs[id] = 1;
            dirsChanged = true;
          } else {
            cur = hi - ((lo - cur) % span);
          }
        }
        floatValues.set(id, cur);
        const step = range.step && range.step > 0 ? range.step : span / 200;
        const rounded = Number((lo + Math.round((cur - lo) / step) * step).toPrecision(10));
        const clamped = Math.max(lo, Math.min(hi, rounded));
        updates.set(id, `${item.varName} = ${clamped}`);
      }

      if (dirsChanged) {
        setPlayingSliders(dirs);
      }
      if (updates.size > 0) {
        historySet(
          (prev) =>
            prev.map((r) => {
              const nextText = updates.get(r.id);
              return nextText !== undefined && r.type === 'expr' ? { ...r, text: nextText } : r;
            }),
          'slider-anim'
        );
      }
      if (Object.keys(dirs).length > 0) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hasPlayingSliders, historySet]);

  const toggleSliderPlay = (id: string) => {
    const mode = sliderModes[id] ?? 'bounce';
    if (!playingSliders[id] && mode === 'once') {
      const row = rows.find((r): r is ExprRow => r.type === 'expr' && r.id === id);
      const item = itemById.get(id);
      const range = row?.slider ?? { min: -10, max: 10 };
      const lo = Math.min(range.min, range.max);
      const hi = Math.max(range.min, range.max);
      if (item?.varName && item.value !== undefined && item.value >= hi - 1e-9) {
        updateRow(id, { text: `${item.varName} = ${lo}` }, `slider-${id}`);
      }
    }
    setPlayingSliders((prev) => {
      if (prev[id]) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: 1 };
    });
  };

  // ---- editing helpers -------------------------------------------------------------------------------------
  /** The palette colour used by the fewest rows so far (cycles across the 5 colors and repeats after 5). */
  const freshColor = (list: Row[]) => {
    const used = new Map<string, number>();
    for (const r of list) used.set(r.color, (used.get(r.color) ?? 0) + 1);
    return [...PALETTE].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0) || PALETTE.indexOf(a) - PALETTE.indexOf(b))[0];
  };

  const nextColor = (list: Row[]) => freshColor(list);

  const updateRow = (id: string, patch: Partial<ExprRow> | Partial<TableRowData>, group?: string) =>
    history.set((prev) => prev.map((r) => (r.id === id ? ({ ...r, ...patch } as Row) : r)), group);

  const addExpression = (afterId?: string | null, text = '') => {
    const id = newId();
    history.set((prev) => {
      const row: ExprRow = { type: 'expr', id, text, color: nextColor(prev) };
      const idx = afterId ? prev.findIndex((r) => r.id === afterId) : -1;
      return idx < 0 ? [...prev, row] : [...prev.slice(0, idx + 1), row, ...prev.slice(idx + 1)];
    });
    pendingFocus.current = id;
    setSelectedId(id);
    return id;
  };

  const addTable = () => {
    const id = newId();
    history.set((prev) => [
      ...prev,
      {
        type: 'table',
        id,
        color: nextColor(prev),
        cells: [{ x: '', y: '' }, { x: '', y: '' }],
        regression: null,
      },
    ]);
    pendingTableFocus.current = id;
    setFocusedId(null);
    setSelectedId(id);
  };

  /** Replaces an expression row with a Table in place (triggered instantly when typing "table"). */
  const convertRowToTable = (rowId: string) => {
    const id = newId();
    history.set((prev) =>
      prev.map((r) =>
        r.id === rowId
          ? {
              type: 'table',
              id,
              color: r.color,
              cells: [{ x: '', y: '' }, { x: '', y: '' }],
              regression: null,
            }
          : r
      )
    );
    pendingTableFocus.current = id;
    setFocusedId(null);
    setSelectedId(id);
  };

  const moveRowFocus = (fromIdx: number, dir: 1 | -1) => {
    const target = rows[fromIdx + dir];
    if (!target) return;
    setSelectedId(target.id);
    if (target.type === 'expr') {
      handles.current.get(target.id)?.focus();
    } else {
      setFocusedId(null);
      const th = tableHandles.current.get(target.id);
      if (dir === 1) th?.focusTop();
      else th?.focusBottom();
    }
  };

  /**
   * Clicking the import button on a pinned graph point creates a real point expression like "(0, 4)"
   * in the list (or selects the existing point if one already sits at those coordinates).
   */
  const createPoint = (spec: { anchor?: PointAnchor; x: number; y: number }) => {
    const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    const same = model.items.find((it) => it.pointRow && !it.unresolved && it.points?.length === 1 && close(it.points[0][0], spec.x) && close(it.points[0][1], spec.y));
    if (same) {
      setSelectedId(same.id);
      return same.id;
    }
    const id = newId();
    history.set((prev) => {
      const row: ExprRow = { type: 'expr', id, text: formatPoint(spec.x, spec.y), color: freshColor(prev), point: spec.anchor };
      const last = prev[prev.length - 1];
      // an empty trailing row is reused, like Desmos
      if (last && last.type === 'expr' && !last.text.trim() && !last.point) return [...prev.slice(0, -1), { ...row, color: freshColor(prev.slice(0, -1)) }];
      return [...prev, row];
    });
    setSelectedId(id);
    return id;
  };

  /** Dragging a point: stays on its parent graph (or moves freely if it is a plain literal point). */
  const dragPoint = (id: string, wx: number, wy: number, ux: number, uy: number) => {
    const row = rows.find((r): r is ExprRow => r.type === 'expr' && r.id === id);
    if (!row) return;
    if (row.point?.kind === 'curve') {
      const c = curveById.get(row.point.curveId);
      const at = c && dragOnCurve(c, wx, wy, ux, uy);
      if (at) updateRow(id, { text: formatPoint(at.x, at.y), point: { ...row.point, x: at.x, y: at.y } }, `drag-${id}`);
    } else if (!row.point) {
      updateRow(id, { text: formatPoint(roundToPixel(wx, ux), roundToPixel(wy, uy)) }, `drag-${id}`);
    }
  };

  const toggleLabel = (id: string) => {
    const row = rows.find((r): r is ExprRow => r.type === 'expr' && r.id === id);
    if (row) updateRow(id, { label: !row.label });
  };

  const removeRow = (id: string) => {
    history.set((prev) => {
      const next = prev.filter((r) => r.id !== id);
      return next.length ? next : [blankRow()];
    });
    if (selectedId === id) setSelectedId(null);
    if (animMenu?.rowId === id) setAnimMenu(null);
    if (boundsEditing?.rowId === id) setBoundsEditing(null);
  };

  const duplicateRow = (id: string) =>
    history.set((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx < 0) return prev;
      const copy = { ...prev[idx], id: newId() } as Row;
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });

  const addSliders = (names: string[]) =>
    history.set((prev) => {
      const extra: ExprRow[] = names.map((n, i) => ({
        type: 'expr',
        id: newId(),
        text: `${n} = 1`,
        color: PALETTE[(prev.length + i) % PALETTE.length],
        slider: { min: -10, max: 10 },
      }));
      // slider rows go right below the expression that needs them? keep simple: at the end
      return [...prev, ...extra];
    });

  const clearAll = () => {
    history.set([blankRow()]);
    setSelectedId(null);
    setPlayingSliders({});
    setAnimMenu(null);
    setBoundsEditing(null);
    setToast('Graph cleared.');
  };

  // ---- keypad -----------------------------------------------------------------------------------------------------------
  const currentHandle = (): MathRowHandle | null => {
    let id = lastFocused.current;
    if (!id || !handles.current.has(id)) {
      const lastExpr = [...exprRows].reverse()[0];
      id = lastExpr?.id ?? null;
      lastFocused.current = id;
    }
    return id ? handles.current.get(id) ?? null : null;
  };

  const zoom = useCallback(
    (factor: number) => {
      if (lockViewport) return;
      setView((v) => {
        let nextXmin: number, nextXmax: number, nextYmin: number, nextYmax: number;
        if (xScale === 'log') {
          const l0 = Math.log10(Math.max(1e-9, v.xmin));
          const l1 = Math.log10(Math.max(10 ** l0 * 1.1, v.xmax));
          const lc = (l0 + l1) / 2;
          nextXmin = 10 ** (lc - ((l1 - l0) / 2) * factor);
          nextXmax = 10 ** (lc + ((l1 - l0) / 2) * factor);
        } else {
          const cx = (v.xmin + v.xmax) / 2;
          nextXmin = cx - ((v.xmax - v.xmin) / 2) * factor;
          nextXmax = cx + ((v.xmax - v.xmin) / 2) * factor;
        }
        if (yScale === 'log') {
          const l0 = Math.log10(Math.max(1e-9, v.ymin));
          const l1 = Math.log10(Math.max(10 ** l0 * 1.1, v.ymax));
          const lc = (l0 + l1) / 2;
          nextYmin = 10 ** (lc - ((l1 - l0) / 2) * factor);
          nextYmax = 10 ** (lc + ((l1 - l0) / 2) * factor);
        } else {
          const cy = (v.ymin + v.ymax) / 2;
          nextYmin = cy - ((v.ymax - v.ymin) / 2) * factor;
          nextYmax = cy + ((v.ymax - v.ymin) / 2) * factor;
        }
        return { xmin: nextXmin, xmax: nextXmax, ymin: nextYmin, ymax: nextYmax };
      });
    },
    [lockViewport, xScale, yScale]
  );

  const zoomToTable = (id: string) => {
    const d = tableData.get(id);
    if (!d || d.xs.length === 0) return;
    let [x0, x1, y0, y1] = [Math.min(...d.xs), Math.max(...d.xs), Math.min(...d.ys), Math.max(...d.ys)];
    const padX = (x1 - x0 || 2) * 0.15;
    const padY = (y1 - y0 || 2) * 0.15;
    setSquareUnits(false);
    setView({ xmin: x0 - padX, xmax: x1 + padX, ymin: y0 - padY, ymax: y1 + padY });
  };

  // ---- rendering helpers ---------------------------------------------------------------------------------------------
  const resultBox = (content: React.ReactNode, withEquals = false) => (
    <div className="flex items-center justify-end pt-0.5 pb-1">
      {withEquals && (
        <span
          className="mr-2 text-[15px] text-[#555555] leading-none select-none"
          style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
        >
          =
        </span>
      )}
      <span
        className="inline-block rounded-[3px] border border-[#c4c4c4] bg-white px-2.5 py-[2px] text-[15.5px] text-[#111111] tabular-nums leading-[1.35] shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)]"
        style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
      >
        {content}
      </span>
    </div>
  );

  const renderResult = (item: ModelItem, row: ExprRow) => {
    if (item.kind === 'empty') return null;
    if (item.kind === 'error') {
      if (item.missing.length === 0 && item.hint !== 'table') return null;
      return (
        <div className="space-y-1.5 pt-0.5 pb-1.5">
          {item.missing.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#555555]" style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}>
              <span>add slider:</span>
              {item.missing.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addSliders([m]);
                  }}
                  className="min-w-[34px] h-[27px] px-2.5 rounded-[3px] bg-gradient-to-b from-white to-[#f2f2f2] border border-[#c6c6c6] text-[#1f1f1f] italic leading-none flex items-center justify-center hover:from-white hover:to-[#e9e9e9] hover:border-[#a8a8a8] shadow-[0_1px_0_rgba(0,0,0,0.03)]"
                  style={{ fontFamily: MATH_FONT, fontSize: 16 }}
                  dangerouslySetInnerHTML={{ __html: tex(toTexVar(m)) }}
                />
              ))}
              {item.missing.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addSliders(item.missing);
                  }}
                  className="h-[27px] px-3 rounded-[3px] bg-[#2f6fb5] hover:bg-[#275e9c] text-white text-[13px] font-medium leading-none flex items-center justify-center shadow-[0_1px_0_rgba(0,0,0,0.08)]"
                >
                  all
                </button>
              )}
            </div>
          )}
          {item.hint === 'table' && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                addTable();
                removeRow(row.id);
              }}
              className="h-[27px] px-3 rounded-[3px] bg-[#2f6fb5] hover:bg-[#275e9c] text-white text-[13px] font-medium leading-none"
            >
              Add table
            </button>
          )}
        </div>
      );
    }
    if (item.kind === 'value' && item.matrix) {
      const m = item.matrix;
      return resultBox(
        <span className="inline-block align-middle" style={{ fontFamily: '"STIX Two Text", "Times New Roman", Times, serif' }}>
          <table className="border-collapse border-x-2 border-[#555] px-1 text-[16px]">
            <tbody>
              {m.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j} className="px-2 py-0.5 text-right tabular-nums">{formatNumber(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </span>,
        true
      );
    }
    if (item.kind === 'value' && item.labeled) {
      return resultBox(item.labeled.map(([k, v]) => `${k} = ${formatNumber(v)}`).join('   '));
    }
    if (item.kind === 'points' && item.pointLabel && item.points?.[0]) {
      return resultBox(`(${formatNumber(item.points[0][0], 12)}, ${formatNumber(item.points[0][1], 12)})`, true);
    }
    if (item.kind === 'value' && item.list) {
      const shown = item.list.slice(0, 50).map((v) => formatNumber(v, 12)).join(', ');
      return resultBox(`[${shown}${item.list.length > 50 ? ', …' : ''}]`, true);
    }
    if (item.kind === 'value' && item.complex) {
      return resultBox(formatComplex(item.complex[0], item.complex[1], 12), true);
    }
    if (item.kind === 'value' && item.value !== undefined) {
      if (item.op) {
        const v = item.value;
        const truth =
          item.op === '=' ? Math.abs(v) < 1e-9 : item.op === '<' ? v < 0 : item.op === '>' ? v > 0 : item.op === '<=' ? v <= 1e-9 : v >= -1e-9;
        return resultBox(truth ? 'true' : 'false');
      }
      const frac = toFraction(item.value);
      return resultBox(
        <>
          {formatNumber(item.value, 12)}
          {frac && <span className="ml-1.5 text-[#777]">({frac})</span>}
        </>,
        true
      );
    }
    if (item.kind === 'vardef' && item.isSlider && item.varName) {
      const range = row.slider ?? { min: -10, max: 10 };
      const value = item.value ?? 0;
      if (boundsEditing?.rowId === row.id) {
        return (
          <SliderBoundsEditor
            varName={item.varName}
            min={range.min}
            max={range.max}
            step={range.step}
            initialField={boundsEditing.field}
            onCommit={(patch) => updateRow(row.id, { slider: patch })}
            onClose={() => setBoundsEditing((b) => (b?.rowId === row.id ? null : b))}
          />
        );
      }
      return (
        <DesmosSlider
          varName={item.varName}
          value={value}
          min={range.min}
          max={range.max}
          step={range.step}
          onChangeValue={(nextVal) =>
            updateRow(row.id, { text: `${item.varName} = ${nextVal}`, slider: range }, `slider-${row.id}`)
          }
          onOpenBounds={(field) => {
            setSelectedId(row.id);
            setFocusedId(null);
            setBoundsEditing({ rowId: row.id, field });
          }}
          onDragEnd={markSliderDragged}
        />
      );
    }
    if (item.kind === 'vardef' && item.complex) return resultBox(formatComplex(item.complex[0], item.complex[1], 12), true);
    if (item.kind === 'vardef' && item.value !== undefined) return resultBox(formatNumber(item.value, 12), true);
    if (item.kind === 'fit' && item.fit) {
      const fit = item.fit;
      const isPlotActive = Boolean(plotResidualsMap[row.id]);
      const resIdx = fit.residualIndex ?? fit.table ?? 1;
      const paramEntries = Object.entries(fit.params);

      return (
        <div className="pt-1 pb-1.5 text-[14px] text-[#222] select-text space-y-2.5" style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}>
          <div>
            <div className="text-[11px] font-medium tracking-wider text-[#6b6b6b] uppercase">
              REGRESSION PARAMETERS
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-6 gap-y-0.5 text-[16px] text-[#111]">
              {paramEntries.map(([k, v]) => (
                <div
                  key={k}
                  dangerouslySetInnerHTML={{ __html: tex(`${toTexVar(k)} = ${toTexVal(v)}`) }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 items-start">
            <div>
              <div className="text-[11px] font-medium tracking-wider text-[#6b6b6b] uppercase">
                STATISTICS
              </div>
              <div className="mt-0.5 space-y-0.5 text-[15.5px] text-[#222]">
                {fit.r2 !== undefined && (
                  <div dangerouslySetInnerHTML={{ __html: tex(`r^{2} = ${toTexVal(fit.r2)}`) }} />
                )}
                {fit.r !== undefined && (
                  <div dangerouslySetInnerHTML={{ __html: tex(`r = ${toTexVal(fit.r)}`) }} />
                )}
                <div dangerouslySetInnerHTML={{ __html: tex(`RMSE = ${toTexVal(fit.rmse)}`) }} />
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium tracking-wider text-[#6b6b6b] uppercase">
                RESIDUALS
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[15.5px] text-[#222]">
                {fit.isScalar ? (
                  fit.residuals.length === 1 && Math.abs(fit.residuals[0]) > 1e-12 ? (
                    <span dangerouslySetInnerHTML={{ __html: tex(`e_{${resIdx}} = ${toTexVal(fit.residuals[0])}`) }} />
                  ) : (
                    <span dangerouslySetInnerHTML={{ __html: tex(`e_{${resIdx}}`) }} />
                  )
                ) : (
                  <>
                    <span dangerouslySetInnerHTML={{ __html: tex(`e_{${resIdx}}`) }} />
                    <button
                      type="button"
                      aria-pressed={isPlotActive}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlotResidualsMap((prev) => ({ ...prev, [row.id]: !prev[row.id] }));
                      }}
                      className={`px-2.5 py-0.5 rounded border text-[13px] font-medium transition-colors cursor-pointer ${
                        isPlotActive
                          ? 'bg-[#3e73cc] border-[#3e73cc] text-white shadow-sm'
                          : 'bg-[#f1f1f1] border-[#c3c3c3] text-[#222] hover:bg-[#e6e6e6]'
                      }`}
                    >
                      plot
                    </button>
                    {isPlotActive && fit.residuals.length > 0 && (
                      <span className="text-[12px] text-[#666]">
                        (<span dangerouslySetInnerHTML={{ __html: tex(`${toTexVar(fit.indepVar ?? `x_${fit.table ?? 1}`)}, e_{${resIdx}}`) }} />) graphed
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }
    const sols = solutions.get(item.id);
    if (sols) {
      return resultBox(
        sols.length === 0 ? 'no real solution' : sols.map((s) => `x = ${fmt(s)}${toFraction(s) ? ` (${toFraction(s)})` : ''}`).join('    ')
      );
    }
    return null;
  };

  const isGraphable = (item?: ModelItem) =>
    Boolean(
      item &&
        (['explicit-y', 'explicit-x', 'ineq-y', 'relation', 'points', 'funcdef', 'fit', 'polygon', 'plot'].includes(item.kind) ||
          ((item.kind === 'value' || item.kind === 'vardef') && Boolean(item.complex && item.points?.length))) &&
        !(item.kind === 'funcdef' && !item.fx) &&
        !(item.kind === 'fit' && (!item.fx || item.suppressGraph))
    );

  const toolbarBtn = 'h-9 w-9 flex items-center justify-center rounded-md text-[#555] hover:bg-black/5 disabled:text-[#b4b4b4] disabled:hover:bg-transparent';

  // ---- list ----------------------------------------------------------------------------------------------------------------------
  const activeAnimRow = animMenu ? rows.find((r) => r.id === animMenu.rowId) : undefined;
  const activeAnimMode: SliderAnimMode = animMenu ? sliderModes[animMenu.rowId] ?? 'bounce' : 'bounce';
  const activeAnimSpeed = animMenu ? sliderSpeeds[animMenu.rowId] ?? 1 : 1;
  const speedIdx = SLIDER_SPEEDS.indexOf(activeAnimSpeed as (typeof SLIDER_SPEEDS)[number]);

  /** Scientific answers read like Desmos: thin-space digit groups (5 588) and a true minus sign. */
  const sciNumber = (v: number) => groupDigits(formatNumber(v, 12)).replace(/^-/, '−');

  const formatScientificAnswer = (item?: ModelItem): string | null => {
    if (!item || item.kind === 'empty' || item.kind === 'error') return null;
    if (item.kind === 'value' && item.complex) return formatComplex(item.complex[0], item.complex[1], 12);
    if (item.kind === 'value' && item.value !== undefined) {
      if (item.op) {
        const v = item.value;
        const truth =
          item.op === '=' ? Math.abs(v) < 1e-9 : item.op === '<' ? v < 0 : item.op === '>' ? v > 0 : item.op === '<=' ? v <= 1e-9 : v >= -1e-9;
        return truth ? 'true' : 'false';
      }
      return Number.isNaN(item.value) ? null : sciNumber(item.value);
    }
    if (item.kind === 'vardef' && item.complex) return formatComplex(item.complex[0], item.complex[1], 12);
    if (item.kind === 'vardef' && item.value !== undefined) return sciNumber(item.value);
    if (item.kind === 'value' && item.list) return `[${item.list.slice(0, 10).map((v) => formatNumber(v, 8)).join(', ')}]`;
    return null;
  };

  const scientificList = (
    <div
      style={{
        ...(bigFont ? ({ zoom: 1.18 } as React.CSSProperties) : undefined),
        ...(reverse ? { filter: 'invert(1) hue-rotate(180deg)' } : undefined),
      }}
      className="no-scrollbar relative flex-1 min-h-0 flex flex-col bg-white overflow-y-auto overflow-x-hidden"
    >
      <div className="mt-auto">
        {exprRows.length <= 2 && (
          <div
            className="flex items-end justify-end gap-1.5 px-4 pb-2 pt-6 text-right text-[14px] text-[#555555] select-none"
            style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}
          >
            <span className="leading-[1.25]">
              Your answers show
              <br />
              up on this side.
            </span>
            <svg width="16" height="26" viewBox="0 0 16 26" fill="none" stroke="#888888" strokeWidth="1.25" aria-hidden="true" className="mb-0.5 shrink-0">
              <path d="M2 2 C10 5, 11 14, 10 23" />
              <path d="M5.5 19.5 L10 24 L14.5 19.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        )}
        <ol className="flex flex-col">
          {exprRows.map((row, idx) => {
            const item = itemById.get(row.id);
            const active = focusedId === row.id || (!focusedId && (selectedId === row.id || (selectedId === null && idx === exprRows.length - 1)));
            const answer = formatScientificAnswer(item);
            return (
              <li
                key={row.id}
                onClick={() => {
                  setSelectedId(row.id);
                  handles.current.get(row.id)?.focus();
                }}
                className={`flex items-center justify-between gap-4 px-4 py-1.5 min-h-[54px] cursor-text ${
                  active ? 'border-[1.5px] border-[#2f72dc] bg-white z-10' : 'border-t border-[#d8d8d8] bg-white'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <MathRow
                    value={row.text}
                    userFunctions={userFunctions}
                    focused={focusedId === row.id}
                    ariaLabel={`Expression ${idx + 1}`}
                    large
                    groupDigits
                    registerHandle={(h) => {
                      if (h) handles.current.set(row.id, h);
                      else handles.current.delete(row.id);
                    }}
                    onFocus={() => {
                      lastFocused.current = row.id;
                      setFocusedId(row.id);
                      setSelectedId(row.id);
                    }}
                    onBlur={() => setFocusedId((f) => (f === row.id ? null : f))}
                    onChange={(text) => updateRow(row.id, { text }, `expr-${row.id}`)}
                    onEnter={() => {
                      if (!row.text.trim() && idx === exprRows.length - 1) return;
                      if (idx < exprRows.length - 1 && !exprRows[exprRows.length - 1].text.trim()) {
                        handles.current.get(exprRows[exprRows.length - 1].id)?.focus();
                        return;
                      }
                      addExpression(row.id);
                    }}
                    onBackspaceEmpty={() => {
                      if (exprRows.length <= 1) return;
                      const prev = exprRows[idx - 1];
                      removeRow(row.id);
                      if (prev) pendingFocus.current = prev.id;
                    }}
                    onArrowVertical={(dir) => {
                      const target = exprRows[idx + dir];
                      if (target) handles.current.get(target.id)?.focus();
                    }}
                  />
                </div>
                {answer !== null && (
                  <div
                    className="shrink-0 text-[20px] text-[#222222] tabular-nums whitespace-nowrap select-text"
                    style={{ fontFamily: MATH_FONT }}
                  >
                    = {answer}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );

  const list = scientific ? scientificList : (
    <aside
      ref={asideRef}
      style={bigFont ? ({ zoom: 1.18 } as React.CSSProperties) : undefined}
      className={`relative flex flex-col min-h-0 bg-white ${
        stacked
          ? 'h-[52%] shrink-0 border-t border-[#bdbdbd]'
          : 'max-h-[52%] @[480px]:max-h-none @[480px]:w-[58%] @[480px]:min-w-[250px] shrink-0 border-b @[480px]:border-b-0 @[480px]:border-r border-[#bdbdbd]'
      }`}
    >
      {/* toolbar */}
      <div className="relative z-10 flex items-center h-12 px-1.5 border-b border-[#c3c3c3] bg-gradient-to-b from-[#fbfbfb] to-[#e2e2e2] shadow-[0_1px_2px_rgba(0,0,0,0.12)]">
        {editMode ? (
          <>
            <button type="button" onClick={clearAll} className="h-8 px-3 rounded-[4px] bg-[#d9372b] hover:bg-[#bf2e23] text-white text-[14px] font-semibold">
              Delete All
            </button>
            <div className="mx-auto flex items-center">
              <button type="button" aria-label="Undo" disabled={!history.canUndo} onClick={history.undo} className={toolbarBtn}><Undo2 className="h-[22px] w-[22px]" strokeWidth={3} /></button>
              <button type="button" aria-label="Redo" disabled={!history.canRedo} onClick={history.redo} className={toolbarBtn}><Redo2 className="h-[22px] w-[22px]" strokeWidth={3} /></button>
            </div>
            <button type="button" onClick={() => setEditMode(false)} className="h-8 px-4 rounded-[4px] bg-[#3e73cc] hover:bg-[#335fae] text-white text-[14px] font-semibold">
              Done
            </button>
          </>
        ) : (
          <>
            <div className="relative" ref={addMenuRef}>
              <button type="button" aria-label="Add item" aria-expanded={addMenuOpen} onClick={() => setAddMenuOpen((v) => !v)} className={toolbarBtn}>
                <Plus className="h-6 w-6 text-[#444]" strokeWidth={3} />
              </button>
              {addMenuOpen && (
                <div role="menu" className="absolute left-0 top-10 z-30 w-44 rounded-md border border-[#c8c8c8] bg-white shadow-lg py-1 text-[15px]" style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}>
                  <button role="menuitem" type="button" className="w-full text-left px-3 py-2 hover:bg-[#ececec]" onClick={() => { setAddMenuOpen(false); addExpression(lastFocused.current); }}>
                    expression
                  </button>
                  <button role="menuitem" type="button" className="w-full text-left px-3 py-2 hover:bg-[#ececec] inline-flex items-center gap-2" onClick={() => { setAddMenuOpen(false); addTable(); }}>
                    <Table2 className="h-4 w-4" /> table
                  </button>
                </div>
              )}
            </div>
            <div className="mx-auto flex items-center">
              <button type="button" aria-label="Undo" disabled={!history.canUndo} onClick={history.undo} className={toolbarBtn}><Undo2 className="h-[22px] w-[22px]" strokeWidth={3} /></button>
              <button type="button" aria-label="Redo" disabled={!history.canRedo} onClick={history.redo} className={toolbarBtn}><Redo2 className="h-[22px] w-[22px]" strokeWidth={3} /></button>
            </div>
            <button type="button" aria-label="Edit list" title="Edit list" onClick={() => setEditMode(true)} className={toolbarBtn}>
              <GearIcon />
            </button>
            <button type="button" aria-label="Hide expression list" onClick={() => setListCollapsed(true)} className={toolbarBtn}>
              {stacked ? <ChevronsDown className="h-[26px] w-[26px]" strokeWidth={2.4} /> : <ChevronsLeft className="h-[26px] w-[26px]" strokeWidth={2.4} />}
            </button>
          </>
        )}
      </div>

      {/* rows */}
      <ol className={`no-scrollbar relative flex-1 overflow-y-auto overflow-x-hidden bg-white ${!scientific && !keypadOpen ? 'pb-11' : ''}`}>
        {rows.map((row, idx) => {
          const selected = selectedId === row.id;
          const item = row.type === 'expr' ? itemById.get(row.id) : undefined;
          const hasError = row.type === 'expr' && item?.kind === 'error' && !!row.text.trim();
          const isSliderRow = row.type === 'expr' && item?.kind === 'vardef' && Boolean(item.isSlider) && Boolean(item.varName);
          const graphable = row.type === 'table' ? true : isGraphable(item);
          const isPlaying = Boolean(playingSliders[row.id]);
          const loopMode = sliderModes[row.id] ?? 'bounce';
          const iconColor = selected ? '#ffffff' : '#7e7e7e';

          const icon = (() => {
            if (editMode) return <ColorDot color={row.color} />;
            if (hasError) {
              const errMsg = item?.error ?? 'This expression has a problem.';
              return (
                <div className="group/warn relative flex items-center justify-center">
                  <button
                    type="button"
                    aria-label={errMsg}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(row.id);
                    }}
                    className="flex items-center justify-center rounded focus:outline-none cursor-default"
                  >
                    <WarningIcon />
                  </button>
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute top-full left-0 z-40 mt-2 w-max max-w-[235px] opacity-0 transition-opacity duration-100 group-hover/warn:opacity-100"
                  >
                    <div
                      className="relative rounded-[4px] bg-[#111111] px-3 py-2 text-center text-[13px] leading-[1.3] text-white shadow-lg"
                      style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
                    >
                      <span className="absolute -top-[5px] left-[7px] border-x-[5px] border-b-[5px] border-x-transparent border-b-[#111111]" />
                      {errMsg}
                    </div>
                  </div>
                </div>
              );
            }
            if (row.type === 'table') {
              const ptCount = tableData.get(row.id)?.xs.length ?? 0;
              if (!row.regression && ptCount >= 2) {
                return (
                  <div className="group/reg relative flex items-center justify-center">
                    <button
                      type="button"
                      aria-label="Add Regression"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateRow(row.id, { regression: { kind: 'linear', color: '#2d70b3', plotResiduals: false } });
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded hover:bg-black/10"
                    >
                      <RegressionIcon color={iconColor} size={23} />
                    </button>
                    <div
                      role="tooltip"
                      className="pointer-events-none absolute left-full top-1/2 z-30 ml-2 -translate-y-1/2 opacity-0 transition-opacity duration-100 group-hover/reg:opacity-100"
                    >
                      <span
                        className="relative flex items-center whitespace-nowrap rounded bg-[#111111] px-2.5 py-1 text-[13px] text-white shadow-md"
                        style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
                      >
                        <span className="absolute -left-[5px] top-1/2 -translate-y-1/2 border-y-[5px] border-r-[5px] border-y-transparent border-r-[#111111]" />
                        Add Regression
                      </span>
                    </div>
                  </div>
                );
              }
              return null;
            }
            if (isSliderRow) {
              const animOpen = animMenu?.rowId === row.id;
              return (
                <div className="flex flex-col items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={isPlaying ? `Pause ${item?.varName} slider` : `Play ${item?.varName} slider`}
                    aria-pressed={isPlaying}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSliderPlay(row.id);
                    }}
                    className="flex items-center justify-center rounded-full hover:opacity-80"
                  >
                    <SliderPlayIcon playing={isPlaying} color={iconColor} size={28} />
                  </button>
                  <button
                    type="button"
                    data-slider-anim-btn="true"
                    aria-label={`Animation properties for ${item?.varName}`}
                    aria-expanded={animOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (animOpen) {
                        setAnimMenu(null);
                        return;
                      }
                      const asideEl = asideRef.current;
                      const btnRect = e.currentTarget.getBoundingClientRect();
                      const asideRect = asideEl?.getBoundingClientRect();
                      if (!asideRect) {
                        setAnimMenu({ rowId: row.id, top: 80, arrowTop: 22 });
                        return;
                      }
                      const btnCenterY = btnRect.top + btnRect.height / 2 - asideRect.top;
                      const cardHeight = 166;
                      const desiredTop = Math.max(54, Math.min(asideRect.height - cardHeight - 8, btnCenterY - 28));
                      const arrowTop = Math.max(14, Math.min(cardHeight - 24, btnCenterY - desiredTop - 7));
                      setAnimMenu({ rowId: row.id, top: desiredTop, arrowTop });
                    }}
                    className={`w-[26px] h-[26px] rounded-full flex items-center justify-center transition-colors ${
                      animOpen
                        ? selected
                          ? 'bg-white/25'
                          : 'bg-[#cecece]'
                        : 'hover:bg-black/5'
                    }`}
                  >
                    <SliderLoopIcon mode={loopMode} color={iconColor} size={17} />
                  </button>
                </div>
              );
            }
            if (row.type === 'expr' && (item?.pointRow || (row.point && item?.kind === 'points'))) {
              return (
                <button
                  type="button"
                  aria-label={row.hidden ? 'Show on graph' : 'Hide from graph'}
                  aria-pressed={!row.hidden}
                  onClick={(e) => {
                    e.stopPropagation();
                    updateRow(row.id, { hidden: !row.hidden });
                  }}
                  disabled={scientific}
                >
                  <PointDotIcon color={row.color} hidden={row.hidden} />
                </button>
              );
            }
            if (!graphable) return null;
            return (
              <button
                type="button"
                aria-label={row.hidden ? 'Show on graph' : 'Hide from graph'}
                aria-pressed={!row.hidden}
                onClick={(e) => {
                  e.stopPropagation();
                  updateRow(row.id, { hidden: !row.hidden });
                }}
                disabled={scientific}
              >
                <WaveIcon color={row.color} hidden={row.hidden} />
              </button>
            );
          })();

          return (
            <li
              key={row.id}
              data-row-id={row.id}
              className={`group relative flex border-b border-[#dcdcdc] ${selected ? 'ring-1 ring-inset ring-[#3e73cc]' : ''} ${hasError ? 'hover:z-30' : ''}`}
              onClick={() => {
                if (sliderJustDraggedRef.current) return;
                setSelectedId(row.id);
                if (isSliderRow) {
                  setBoundsEditing((b) => (b?.rowId === row.id ? b : { rowId: row.id, field: null }));
                } else {
                  setBoundsEditing(null);
                }
              }}
              style={{ minHeight: row.type === 'table' ? 0 : 57 }}
            >
              {/* gutter */}
              <div
                className={`relative w-[38px] shrink-0 border-r flex flex-col items-center pb-1.5 ${
                  isSliderRow ? 'pt-[18px]' : 'pt-5'
                } ${selected ? 'text-white border-[#3370d4]' : 'text-[#808080] border-[#dcdcdc]'}`}
                style={{ background: selected ? BLUE : 'linear-gradient(#f4f4f4, #eaeaea)' }}
              >
                <span className="absolute left-1.5 top-1 text-[11px] leading-none tabular-nums">{idx + 1}</span>
                {icon}
                {row.type === 'table' && selected && !editMode && (
                  <button
                    type="button"
                    aria-label="Zoom graph to fit table"
                    title="Zoom to fit"
                    onClick={(e) => {
                      e.stopPropagation();
                      zoomToTable(row.id);
                    }}
                    className="absolute bottom-2 left-1/2 -translate-x-1/2"
                  >
                    <ZoomFitIcon />
                  </button>
                )}
              </div>

              {/* content */}
              <div className="flex-1 min-w-0 pl-3.5 pr-3 py-1.5">
                {row.type === 'expr' ? (
                  <>
                    <div className="pr-7">
                      <MathRow
                        value={row.point && item?.points?.[0] ? formatPoint(item.points[0][0], item.points[0][1]) : row.text}
                        userFunctions={userFunctions}
                        focused={focusedId === row.id}
                        ariaLabel={`Expression ${idx + 1}`}
                        large={scientific}
                        compact={isSliderRow}
                        registerHandle={(h) => {
                          if (h) handles.current.set(row.id, h);
                          else handles.current.delete(row.id);
                        }}
                        onFocus={() => {
                          lastFocused.current = row.id;
                          setFocusedId(row.id);
                          setSelectedId(row.id);
                          if (isSliderRow) {
                            setBoundsEditing((b) => (b?.rowId === row.id ? b : { rowId: row.id, field: null }));
                          } else {
                            setBoundsEditing(null);
                          }
                        }}
                        onBlur={() => setFocusedId((f) => (f === row.id ? null : f))}
                        onChange={(text) => {
                          if (!scientific && /^\s*table\s*$/i.test(text)) {
                            convertRowToTable(row.id);
                            return;
                          }
                          updateRow(row.id, { text, point: undefined }, `expr-${row.id}`);
                        }}
                        onEnter={() => {
                          if (!row.text.trim() && idx === rows.length - 1) return;
                          addExpression(row.id);
                        }}
                        onBackspaceEmpty={() => {
                          if (rows.length <= 1) return;
                          const prev = rows[idx - 1];
                          removeRow(row.id);
                          if (prev?.type === 'expr') pendingFocus.current = prev.id;
                          else if (prev?.type === 'table') tableHandles.current.get(prev.id)?.focusBottom();
                        }}
                        onArrowVertical={(dir) => moveRowFocus(idx, dir)}
                      />
                    </div>
                    {!scientific && item?.pointRow && (
                      <div className="mb-0.5 mt-1 flex items-center gap-2 pr-1" onClick={(e) => e.stopPropagation()}>
                        <label
                          className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-[13.5px] text-[#666666] select-none"
                          style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
                        >
                          <span className="relative inline-flex items-center justify-center shrink-0">
                            <input
                              type="checkbox"
                              aria-label="Label"
                              checked={Boolean(row.label)}
                              onChange={() => {
                                const next = !row.label;
                                toggleLabel(row.id);
                                if (next) {
                                  setSelectedId((s) => (s === row.id ? null : s));
                                  requestAnimationFrame(() => labelInputRefs.current.get(row.id)?.focus());
                                }
                              }}
                              className="absolute inset-0 cursor-pointer"
                            />
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none flex h-[16px] w-[16px] items-center justify-center rounded-[3px] border transition-colors ${
                                row.label
                                  ? 'border-[#2563c9] bg-[#2f72dc] text-white'
                                  : 'border-[#a6a6a6] bg-white text-transparent hover:border-[#888888]'
                              } peer-focus-visible:ring-2 peer-focus-visible:ring-[#2f72dc]/40`}
                            >
                            {row.label && (
                              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M2.2 6.3 L4.8 9 L9.8 3.2" />
                              </svg>
                            )}
                          </span>
                          </span>
                          <span>{row.label ? 'Label:' : 'Label'}</span>
                        </label>
                        {row.label && (
                          <input
                            ref={(el) => {
                              if (el) labelInputRefs.current.set(row.id, el);
                              else labelInputRefs.current.delete(row.id);
                            }}
                            type="text"
                            aria-label="Label text"
                            value={row.labelText ?? ''}
                            onChange={(e) => updateRow(row.id, { labelText: e.target.value }, `label-${row.id}`)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId((s) => (s === row.id ? null : s));
                            }}
                            onFocus={() => setSelectedId((s) => (s === row.id ? null : s))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') {
                                e.currentTarget.blur();
                              }
                            }}
                            className="min-w-0 flex-1 border-b-[1.5px] border-[#c4c4c4] focus:border-b-[2px] focus:border-[#2f72dc] bg-transparent pb-[1px] text-[14px] text-[#111111] outline-none"
                            style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}
                          />
                        )}
                      </div>
                    )}
                    {item?.unresolved && (
                      <p role="status" className="pb-1.5 text-[12px] italic text-[#8a6d1f]" style={{ fontFamily: 'Arial, sans-serif' }}>
                        This point is hidden: its graph no longer passes through here.
                      </p>
                    )}
                    {item && renderResult(item, row)}
                  </>
                ) : (
                  <TableCard
                    row={row}
                    number={tableData.get(row.id)?.number ?? 1}
                    fit={tableData.get(row.id)?.fit ?? null}
                    pointCount={tableData.get(row.id)?.xs.length ?? 0}
                    autoFocus={pendingTableFocus.current === row.id}
                    onAutoFocused={() => {
                      if (pendingTableFocus.current === row.id) pendingTableFocus.current = null;
                    }}
                    onChange={(patch, group) => updateRow(row.id, patch, group)}
                    onCopyEquation={(text) => addExpression(row.id, text)}
                    onCustomRegression={() => addExpression(row.id, `y_${tableData.get(row.id)?.number ?? 1} ~ m x_${tableData.get(row.id)?.number ?? 1} + b`)}
                    onFocusCell={() => {
                      setSelectedId(row.id);
                      setFocusedId(null);
                    }}
                    onArrowVertical={(dir) => moveRowFocus(idx, dir)}
                    registerHandle={(h) => {
                      if (h) tableHandles.current.set(row.id, h);
                      else tableHandles.current.delete(row.id);
                    }}
                  />
                )}
              </div>

              {/* delete / duplicate */}
              <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                {editMode && (
                  <button type="button" aria-label={`Duplicate item ${idx + 1}`} onClick={(e) => { e.stopPropagation(); duplicateRow(row.id); }} className="p-1 text-[#8a8a8a] hover:text-[#222]">
                    <Copy className="h-5 w-5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete item ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeRow(row.id);
                  }}
                  className="p-1 text-[#c7c7c7] hover:text-[#7a7a7a]"
                >
                  <X className="h-5 w-5" strokeWidth={2.75} />
                </button>
              </div>
            </li>
          );
        })}
        {/* the always-present blank row below the last item */}
        <li>
          <button
            type="button"
            onClick={() => addExpression(rows[rows.length - 1]?.id)}
            aria-label="Add expression"
            className="flex w-full min-h-[57px] text-left"
          >
            <span
              className="relative w-[38px] shrink-0"
              style={{ background: 'linear-gradient(to bottom, #f4f4f4 0%, rgba(244,244,244,0) 85%)' }}
            >
              <span
                aria-hidden="true"
                className="absolute right-0 top-0 bottom-0 w-px"
                style={{ background: 'linear-gradient(to bottom, #dcdcdc 0%, rgba(220,220,220,0) 85%)' }}
              />
              <span className="absolute left-1.5 top-1 text-[11px] leading-none text-[#888888] tabular-nums">{rows.length + 1}</span>
            </span>
            <span className="flex-1" />
          </button>
        </li>
      </ol>

      {!scientific && !keypadOpen && (
        <button
          type="button"
          aria-label="Show keypad"
          aria-pressed={false}
          onClick={() => setKeypadOpen(true)}
          className="absolute bottom-0 left-3 z-20 h-[31px] px-3 flex items-center gap-1.5 rounded-t-[4px] border border-b-0 border-[#c4c4c4] bg-gradient-to-b from-[#fbfbfb] to-[#e9e9e9] text-[#444] shadow-[0_-1px_3px_rgba(0,0,0,0.06)] hover:from-white hover:to-[#f0f0f0]"
        >
          <Keyboard className="h-[18px] w-[18px]" strokeWidth={1.8} />
          <svg width="8" height="6" viewBox="0 0 8 6" fill="currentColor" aria-hidden="true">
            <path d="M4 0.5 L7.5 5.5 H0.5 Z" />
          </svg>
        </button>
      )}

      {animMenu && activeAnimRow && (
        <div
          ref={animPopoverRef}
          role="dialog"
          aria-label="Animation properties"
          onClick={(e) => e.stopPropagation()}
          className="absolute left-[48px] z-30 w-[176px] rounded-[6px] border border-[#c8c8c8] bg-white px-3.5 py-3 shadow-[0_2px_10px_rgba(0,0,0,0.18)] select-none"
          style={{ top: animMenu.top, fontFamily: 'Arial, "DM Sans", sans-serif' }}
        >
          <span
            aria-hidden="true"
            className="absolute -left-[8px] w-0 h-0 border-y-[7px] border-r-[8px] border-y-transparent border-r-[#c8c8c8]"
            style={{ top: animMenu.arrowTop }}
          />
          <span
            aria-hidden="true"
            className="absolute -left-[6.5px] w-0 h-0 border-y-[6px] border-r-[7px] border-y-transparent border-r-white"
            style={{ top: animMenu.arrowTop + 1 }}
          />
          <div className="text-[15.5px] text-[#555555] mb-2">Animation Mode</div>
          <div className="flex items-center" role="radiogroup" aria-label="Animation Mode">
            {(
              [
                ['bounce', 'Loop Back and Forth'],
                ['repeat', 'Repeat in One Direction'],
                ['once', 'Play Once'],
                ['infinite', 'Play Indefinitely'],
              ] as const
            ).map(([mode, label], i) => {
              const active = activeAnimMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={label}
                  title={label}
                  onClick={() => setSliderModes((prev) => ({ ...prev, [animMenu.rowId]: mode }))}
                  className={`relative h-[31px] flex-1 flex items-center justify-center ${i > 0 ? '-ml-px' : ''} first:rounded-l-[3px] last:rounded-r-[3px] ${
                    active
                      ? 'z-10 border border-[#2f72dc] bg-[#e6f0fc]'
                      : 'border border-[#c4c4c4] bg-white hover:bg-[#f6f6f6]'
                  }`}
                >
                  <SliderLoopIcon mode={mode} color={active ? '#2f72dc' : '#222222'} size={18} />
                </button>
              );
            })}
          </div>
          <div className="text-[15.5px] text-[#555555] mt-3 mb-2">Speed</div>
          <div className="flex items-center justify-between">
            <button
              type="button"
              aria-label="Slower"
              disabled={speedIdx === 0}
              onClick={() => {
                const idx = speedIdx >= 0 ? speedIdx : SLIDER_SPEEDS.indexOf(1);
                const next = SLIDER_SPEEDS[Math.max(0, idx - 1)];
                setSliderSpeeds((prev) => ({ ...prev, [animMenu.rowId]: next }));
              }}
              className="w-[30px] h-[28px] rounded-[3px] border border-[#c6c6c6] bg-gradient-to-b from-white to-[#f2f2f2] flex items-center justify-center text-[#777777] hover:border-[#999999] hover:text-[#222222] disabled:opacity-40"
            >
              <ChevronsLeft className="h-4 w-4" strokeWidth={2.3} />
            </button>
            <span className="text-[14px] text-[#222222] tabular-nums">{activeAnimSpeed}x</span>
            <button
              type="button"
              aria-label="Faster"
              disabled={speedIdx === SLIDER_SPEEDS.length - 1}
              onClick={() => {
                const idx = speedIdx >= 0 ? speedIdx : SLIDER_SPEEDS.indexOf(1);
                const next = SLIDER_SPEEDS[Math.min(SLIDER_SPEEDS.length - 1, idx + 1)];
                setSliderSpeeds((prev) => ({ ...prev, [animMenu.rowId]: next }));
              }}
              className="w-[30px] h-[28px] rounded-[3px] border border-[#c6c6c6] bg-gradient-to-b from-white to-[#f2f2f2] flex items-center justify-center text-[#777777] hover:border-[#999999] hover:text-[#222222] disabled:opacity-40"
            >
              <ChevronsRight className="h-4 w-4" strokeWidth={2.3} />
            </button>
          </div>
        </div>
      )}
    </aside>
  );

  // ---- graph ---------------------------------------------------------------------------------------------------------------------
  const gb =
    'flex items-center justify-center text-[#444] bg-gradient-to-b from-[#fdfdfd] to-[#e6e6e6] border border-[#c2c2c2] hover:from-white hover:to-[#efefef] disabled:opacity-45 disabled:pointer-events-none';
  const viewChanged =
    Math.abs(view.xmin - HOME_VIEW.xmin) > 1e-6 ||
    Math.abs(view.xmax - HOME_VIEW.xmax) > 1e-6 ||
    Math.abs(view.ymin - HOME_VIEW.ymin) > 1e-6 ||
    Math.abs(view.ymax - HOME_VIEW.ymax) > 1e-6 ||
    xScale !== 'linear' ||
    yScale !== 'linear';

  const renderToggleSwitch = (checked: boolean, onChange: () => void, label: string) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-[#a6a6a6]' : 'bg-[#dcdcdc]'
      }`}
    >
      <span
        className={`inline-block h-[22px] w-[22px] rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-transform ${
          checked ? 'translate-x-[15px] bg-[#5e5e5e]' : '-translate-x-[1px] bg-white border border-[#c8c8c8]'
        }`}
      />
    </button>
  );

  const renderCheckbox = (checked: boolean, onChange: (v: boolean) => void, label: React.ReactNode, small = false) => (
    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
      <span className="relative inline-flex items-center justify-center shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          className={`${small ? 'h-[16px] w-[16px]' : 'h-[18px] w-[18px]'} rounded-[3px] border flex items-center justify-center transition-colors ${
            checked ? 'bg-[#2f72dc] border-[#265eb8] text-white' : 'bg-white border-[#a2a2a2]'
          }`}
        >
          {checked && (
            <svg width="11" height="9" viewBox="0 0 11 9" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1.2 4.6 4.1 7.4 9.8 1.4" />
            </svg>
          )}
        </span>
      </span>
      <span>{label}</span>
    </label>
  );

  const scientificWrenchPopover = (
    <div
      ref={wrenchPopoverRef}
      role="dialog"
      aria-label="Calculator settings"
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-[calc(100%+10px)] right-0 z-40 w-[238px] rounded-[5px] border border-[#bdbdbd] bg-white px-3.5 py-3 text-[14px] text-[#222] shadow-[0_3px_12px_rgba(0,0,0,0.22)]"
      style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}
    >
      <span
        aria-hidden="true"
        className="absolute -bottom-[8px] right-[9px] w-0 h-0 border-x-[7px] border-t-[8px] border-x-transparent border-t-[#bdbdbd]"
      />
      <span
        aria-hidden="true"
        className="absolute -bottom-[6.5px] right-[10px] w-0 h-0 border-x-[6px] border-t-[7px] border-x-transparent border-t-white"
      />
      <div className="grid grid-cols-2 border border-[#777] rounded-[3px] overflow-hidden mb-2.5" role="radiogroup" aria-label="Font size">
        <button type="button" role="radio" aria-checked={!bigFont} onClick={() => setBigFont(false)} className={`h-[34px] text-[13px] ${!bigFont ? 'bg-[#555] text-white' : 'bg-white text-[#222]'}`}>A</button>
        <button type="button" role="radio" aria-checked={bigFont} onClick={() => setBigFont(true)} className={`h-[34px] text-[22px] border-l border-[#777] ${bigFont ? 'bg-[#555] text-white' : 'bg-white text-[#222]'}`}>A</button>
      </div>
      <div className="space-y-2 py-0.5">
        <div>{renderCheckbox(reverse, setReverse, 'Reverse Contrast')}</div>
        <div>{renderCheckbox(brailleMode, setBrailleMode, 'Braille Mode')}</div>
      </div>
      <hr className="my-2.5 border-[#e2e2e2]" />
      <div className="flex items-center justify-between py-0.5">
        <span>Complex Mode</span>
        {renderToggleSwitch(complexMode, () => setComplexMode((v) => !v), 'Complex Mode')}
      </div>
    </div>
  );

  const graph = (
    <div className="relative flex-1 min-h-[180px] min-w-0">
      <div className="absolute inset-0" style={reverse ? { filter: 'invert(1) hue-rotate(180deg)' } : undefined}>
      <GraphCanvas
        items={model.items}
        extras={extras}
        view={view}
        onViewChange={setView}
        selectedId={selectedId}
        onSelect={setSelectedId}
        keyPoints={keyPts}
        intersections={isectPoints}
        onCreatePoint={createPoint}
        onDragPoint={dragPoint}
        onToggleLabel={toggleLabel}
        squareUnits={squareUnits}
        showGrid={showGrid}
        showNumbers={showNumbers}
        minorGrid={minorGrid}
        polar={polar}
        arrows={arrows}
        showXAxis={showXAxis}
        showYAxis={showYAxis}
        xStep={Number(xStepText) > 0 ? Number(xStepText) : undefined}
        yStep={Number(yStepText) > 0 ? Number(yStepText) : undefined}
        xLabel={xLabel}
        yLabel={yLabel}
        xScale={xScale}
        yScale={yScale}
        lockViewport={lockViewport}
      />
      </div>
      {listCollapsed && (
        <button
          type="button"
          aria-label="Show expression list"
          onClick={() => setListCollapsed(false)}
          className={`${gb} absolute left-2 top-2 h-10 w-10 rounded-[4px]`}
        >
          {stacked ? <ChevronsDown className="h-6 w-6 rotate-180" /> : <ChevronsRight className="h-6 w-6" />}
        </button>
      )}
      {toast && (
        <div className="absolute left-1/2 top-2 -translate-x-1/2 z-20 rounded-md bg-[#fff2a8] border border-[#e0cf70] px-3 py-1.5 text-[14px] text-[#333] shadow" role="status" style={{ fontFamily: 'Arial, sans-serif' }}>
          {toast}{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              history.undo();
              setToast(null);
            }}
          >
            Undo
          </button>
        </div>
      )}

      <div className="absolute right-2 top-2 flex flex-col items-end gap-2">
        <button
          ref={wrenchBtnRef}
          type="button"
          aria-label="Graph settings"
          aria-expanded={wrenchOpen}
          title="Graph settings"
          onClick={() => setWrenchOpen((v) => !v)}
          className={`${gb} h-[46px] w-[46px] rounded-[4px] ${wrenchOpen ? '!from-[#dfe9f8] !to-[#c9daf2]' : ''}`}
        >
          <Wrench className="h-5 w-5" />
        </button>
        <div className="flex flex-col rounded-[4px] overflow-hidden shadow-sm">
          <button type="button" aria-label="Zoom in" title="Zoom in" disabled={lockViewport} onClick={() => zoom(0.7)} className={`${gb} h-[44px] w-[46px]`}>
            <Plus className="h-5 w-5" strokeWidth={3} />
          </button>
          <button type="button" aria-label="Zoom out" title="Zoom out" disabled={lockViewport} onClick={() => zoom(1 / 0.7)} className={`${gb} h-[44px] w-[46px] border-t-0`}>
            <Minus className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>
        {viewChanged && (
          <button
            type="button"
            aria-label="Reset view"
            title="Reset view"
            disabled={lockViewport}
            onClick={() => {
              setSquareUnits(true);
              setXScale('linear');
              setYScale('linear');
              setView(HOME_VIEW);
            }}
            className={`${gb} h-[44px] w-[46px] rounded-[4px] shadow-sm`}
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z" /></svg>
          </button>
        )}
      </div>

      {wrenchOpen && (
        <div
          ref={wrenchPopoverRef}
          role="dialog"
          aria-label="Graph settings"
          className="absolute right-[56px] top-1.5 max-h-[calc(100%-14px)] z-30 w-[min(300px,calc(100vw-80px))] rounded-[4px] border border-[#bdbdbd] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.28)]"
          style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}
        >
          {/* Right-pointing speech-bubble pointer */}
          <span
            aria-hidden="true"
            className="absolute -right-[8px] top-[15px] w-0 h-0 border-y-[7px] border-l-[8px] border-y-transparent border-l-[#bdbdbd]"
          />
          <span
            aria-hidden="true"
            className="absolute -right-[6.5px] top-[16px] w-0 h-0 border-y-[6px] border-l-[7px] border-y-transparent border-l-white"
          />
          <div className="max-h-[calc(100vh-140px)] overflow-y-auto px-[12px] py-[10px] text-[13.5px] text-[#222]">
            <div className="grid grid-cols-2 border border-[#777] rounded-[3px] overflow-hidden mb-2.5" role="radiogroup" aria-label="Font size">
              <button type="button" role="radio" aria-checked={!bigFont} onClick={() => setBigFont(false)} className={`h-[34px] text-[13px] ${!bigFont ? 'bg-[#555] text-white' : 'bg-white text-[#222]'}`}>A</button>
              <button type="button" role="radio" aria-checked={bigFont} onClick={() => setBigFont(true)} className={`h-[34px] text-[22px] border-l border-[#777] ${bigFont ? 'bg-[#555] text-white' : 'bg-white text-[#222]'}`}>A</button>
            </div>
            <div className="space-y-1.5">
              <div>{renderCheckbox(reverse, setReverse, 'Reverse contrast')}</div>
              <div>{renderCheckbox(brailleMode, setBrailleMode, 'Braille Mode')}</div>
            </div>
            <hr className="my-2.5 border-[#dedede]" />
            <div className="grid grid-cols-[1fr_auto] gap-x-3 items-start">
              <div>
                <div>{renderCheckbox(showGrid, setShowGrid, 'Grid')}</div>
                <div className="flex gap-2 mt-1.5 pl-0.5" role="radiogroup" aria-label="Grid type">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!polar}
                    aria-label="Cartesian grid"
                    onClick={() => setPolar(false)}
                    className={`h-[32px] w-[32px] rounded-full border ${!polar ? 'border-[#555] ring-2 ring-[#555]/40' : 'border-[#bdbdbd]'}`}
                    style={{ background: 'repeating-linear-gradient(0deg,#777 0 1px,#fff 1px 6px),repeating-linear-gradient(90deg,#777 0 1px,transparent 1px 6px)', backgroundBlendMode: 'multiply' }}
                  />
                  <button
                    type="button"
                    role="radio"
                    aria-checked={polar}
                    aria-label="Polar grid"
                    onClick={() => setPolar(true)}
                    className={`h-[32px] w-[32px] rounded-full border ${polar ? 'border-[#555] ring-2 ring-[#555]/40' : 'border-[#bdbdbd]'}`}
                    style={{ background: 'repeating-radial-gradient(circle,#777 0 1px,#fff 1px 5px)' }}
                  />
                </div>
              </div>
              <div className="text-[12.5px] whitespace-nowrap space-y-1.5 pt-0.5">
                <div>{renderCheckbox(showNumbers, setShowNumbers, 'Axis Numbers', true)}</div>
                <div>{renderCheckbox(minorGrid, setMinorGrid, 'Minor Gridlines', true)}</div>
              </div>
            </div>
            <div className="mt-2">{renderCheckbox(arrows, setArrows, 'Arrows')}</div>
            <hr className="my-2.5 border-[#dedede]" />
            {(['x', 'y'] as const).map((ax) => {
              const lo = ax === 'x' ? 'xmin' : 'ymin';
              const hi = ax === 'x' ? 'xmax' : 'ymax';
              const on = ax === 'x' ? showXAxis : showYAxis;
              const stepText = ax === 'x' ? xStepText : yStepText;
              const setStep = ax === 'x' ? setXStepText : setYStepText;
              const labelVal = ax === 'x' ? xLabel : yLabel;
              const setLabelVal = ax === 'x' ? setXLabel : setYLabel;
              const rangeInput = (k: 'xmin' | 'xmax' | 'ymin' | 'ymax') => (
                <input
                  aria-label={`${k}`}
                  inputMode="decimal"
                  key={`${k}-${Number(view[k].toPrecision(6))}`}
                  defaultValue={String(Number(view[k].toPrecision(6))).replace('-', '−')}
                  onBlur={(e) => {
                    const v = Number(e.target.value.replace('−', '-'));
                    if (!Number.isFinite(v)) return;
                    setSquareUnits(false);
                    setView((prev) => ({ ...prev, [k]: v }));
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  className="w-[54px] border-b border-[#b5b5b5] text-center text-[13.5px] tabular-nums outline-none focus:border-[#2f72dc] bg-transparent pb-0.5"
                  style={{ fontFamily: MATH_FONT }}
                />
              );
              return (
                <div key={ax} className="mb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[14px]">
                      {renderCheckbox(on, (v) => (ax === 'x' ? setShowXAxis : setShowYAxis)(v), `${ax.toUpperCase()}-Axis`)}
                    </div>
                    <label className="relative block w-[124px]">
                      <span className="absolute -top-[7px] left-2 bg-white px-1 text-[11px] leading-none text-[#777]">
                        Label
                      </span>
                      <input
                        type="text"
                        aria-label={`${ax.toUpperCase()}-Axis label`}
                        placeholder="Add a label"
                        value={labelVal}
                        onChange={(e) => setLabelVal(e.target.value)}
                        className="w-full h-[30px] rounded-[4px] border border-[#b5b5b5] focus:border-[#2f72dc] px-2 text-[13px] text-[#222] outline-none bg-white"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-1 mt-2 whitespace-nowrap text-[13.5px]" style={{ fontFamily: MATH_FONT }}>
                    {rangeInput(lo)}
                    <span className="text-[13px]">≤ <i>{ax}</i> ≤</span>
                    {rangeInput(hi)}
                    <span className="ml-1.5 text-[12.5px] text-[#555]" style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}>
                      Step:
                    </span>
                    <input
                      aria-label={`${ax} step`}
                      value={stepText}
                      onChange={(e) => setStep(e.target.value)}
                      className="w-[38px] border-b border-[#b5b5b5] focus:border-[#2f72dc] text-center text-[13.5px] outline-none bg-transparent pb-0.5"
                    />
                  </div>
                </div>
              );
            })}

            <button type="button" onClick={() => setMoreOptions((v) => !v)} className="flex items-center gap-1.5 text-[13.5px] py-1 text-[#222]" aria-expanded={moreOptions}>
              <span className="text-[#777] text-[11px]">{moreOptions ? '▼' : '▶'}</span> More Options
            </button>
            {moreOptions && (
              <div className="ml-1.5 border-l border-[#cccccc] pl-2.5 space-y-2 py-1 mt-0.5 mb-2">
                {(['x', 'y'] as const).map((ax) => {
                  const scale = ax === 'x' ? xScale : yScale;
                  const setScale = (next: 'linear' | 'log') => {
                    if (ax === 'x') {
                      setXScale(next);
                      if (next === 'log') {
                        setSquareUnits(false);
                        setView((v) => (v.xmin <= 0 || v.xmax <= 0 ? { ...v, xmin: 0.1, xmax: 100 } : v));
                      }
                    } else {
                      setYScale(next);
                      if (next === 'log') {
                        setSquareUnits(false);
                        setView((v) => (v.ymin <= 0 || v.ymax <= 0 ? { ...v, ymin: 0.1, ymax: 100 } : v));
                      }
                    }
                  };
                  return (
                    <div key={ax} className="flex items-center gap-2">
                      <span className="text-[13px] text-[#222] w-[46px] shrink-0">{ax.toUpperCase()}-Axis:</span>
                      <div className="flex flex-1 rounded-[3px] overflow-hidden" role="radiogroup" aria-label={`${ax.toUpperCase()}-Axis scale`}>
                        {(['linear', 'log'] as const).map((mode, idx) => {
                          const active = scale === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => setScale(mode)}
                              className={`h-[26px] px-2.5 text-[12.5px] ${idx === 0 ? 'rounded-l-[3px]' : '-ml-px rounded-r-[3px]'} ${
                                active
                                  ? 'relative z-10 border border-[#2f72dc] bg-[#e6f0fc] text-[#2f72dc]'
                                  : 'border border-[#bdbdbd] bg-white text-[#222] hover:bg-[#f6f6f6]'
                              }`}
                            >
                              {mode === 'linear' ? 'Linear' : 'Logarithmic'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-1.5 pt-0.5">
                  {renderCheckbox(lockViewport, setLockViewport, 'Lock Viewport', true)}
                  <span
                    title="Prevents panning and zooming the graph viewport"
                    className="inline-flex h-[15px] w-[15px] items-center justify-center rounded-full bg-[#8c8c8c] text-[10px] font-bold text-white select-none"
                  >
                    ?
                  </span>
                </div>
              </div>
            )}

            <hr className="my-2 border-[#dedede]" />
            <div className="py-1">
              <div className="flex items-center justify-between">
                <span className="text-[14px] text-[#222]">Complex Mode</span>
                {renderToggleSwitch(complexMode, () => setComplexMode((v) => !v), 'Complex Mode')}
              </div>
              {complexMode && (
                <div className="mt-1.5 text-[12.5px] leading-[1.45] text-[#666]">
                  <div>
                    Hint: try writing <span style={{ fontFamily: MATH_FONT }}><i>i</i><sup>2</sup></span> or{' '}
                    <span style={{ fontFamily: MATH_FONT }}>√<span className="border-t border-[#666] px-0.5">−4</span></span> .
                  </div>
                  <div>Note: complex values will be plotted as (real, imag)</div>
                </div>
              )}
            </div>

            <div className="mt-2 grid grid-cols-2 border border-[#777] rounded-[3px] overflow-hidden" role="radiogroup" aria-label="Angle unit">
              {(['rad', 'deg'] as const).map((m, idx) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={angleMode === m}
                  onClick={() => setAngleMode(m)}
                  className={`h-[32px] text-[13.5px] ${idx === 1 ? 'border-l border-[#777]' : ''} ${
                    angleMode === m ? 'bg-[#555] text-white' : 'bg-white text-[#222]'
                  }`}
                >
                  {m === 'rad' ? 'Radians' : 'Degrees'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="@container relative flex flex-col h-full min-h-0 bg-white text-[#222] overflow-hidden"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          const k = e.key.toLowerCase();
          if (k === 'z' && !e.shiftKey) {
            e.preventDefault();
            history.undo();
          } else if ((k === 'z' && e.shiftKey) || k === 'y') {
            e.preventDefault();
            history.redo();
          }
        }
      }}
    >
      <div className={`flex-1 min-h-0 flex ${stacked ? 'flex-col-reverse' : 'flex-col @[480px]:flex-row'}`}>
        {!listCollapsed && list}
        {!scientific && graph}
      </div>
      {keypadOpen && (
        <Keypad
          tab={keypadTab}
          onTab={setKeypadTab}
          scientific={scientific}
          angleMode={angleMode}
          onAngleMode={setAngleMode}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          onClearAll={() => {
            const fresh = blankRow();
            history.set([fresh]);
            setSelectedId(fresh.id);
            pendingFocus.current = fresh.id;
          }}
          wrenchOpen={wrenchOpen}
          onToggleWrench={() => setWrenchOpen((v) => !v)}
          wrenchPopover={scientific ? scientificWrenchPopover : undefined}
          onInsert={(t) => currentHandle()?.insert(t)}
          onBackspace={() => currentHandle()?.backspace()}
          onMove={(d) => currentHandle()?.moveCaret(d)}
          onEnter={() => {
            const targetId = lastFocused.current ?? exprRows[exprRows.length - 1]?.id ?? null;
            if (scientific && targetId) {
              const idx = exprRows.findIndex((r) => r.id === targetId);
              if (idx >= 0) {
                const row = exprRows[idx];
                if (!row.text.trim() && idx === exprRows.length - 1) return;
                if (idx < exprRows.length - 1 && !exprRows[exprRows.length - 1].text.trim()) {
                  const lastId = exprRows[exprRows.length - 1].id;
                  handles.current.get(lastId)?.focus();
                  return;
                }
              }
            }
            addExpression(targetId);
          }}
          onHide={scientific ? undefined : () => setKeypadOpen(false)}
        />
      )}
    </div>
  );
}
