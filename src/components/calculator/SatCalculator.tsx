import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronsDown,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Keyboard,
  Minus,
  Plus,
  Redo2,
  Settings,
  Table2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { buildModel, type ModelItem } from '../../lib/calc/model.ts';
import { compile, formatNumber, toFraction } from '../../lib/calc/evaluate.ts';
import { parseExpression } from '../../lib/calc/parser.ts';
import {
  intersections,
  keyPoints as computeKeyPoints,
  regress,
  solveEquation,
  type RegressionKind,
  type RegressionResult,
} from '../../lib/calc/analysis.ts';
import { GraphCanvas, type ExtraCurve, type View } from './GraphCanvas.tsx';
import { Keypad, type KeypadTab } from './Keypad.tsx';
import { MathRow, type MathRowHandle } from './MathRow.tsx';
import { TableCard } from './TableCard.tsx';
import { ColorDot, TableGlyph, ValueGlyph, WarningIcon, WaveIcon, ZoomFitIcon } from './icons.tsx';
import { PALETTE, newId, type ExprRow, type Row, type TableRowData } from './types.ts';
import { useHistory } from './useHistory.ts';

const HOME_VIEW: View = { xmin: -10, xmax: 10, ymin: -7, ymax: 7 };
const FUNC_DEF_RE = /^\s*([A-Za-wz])\s*\(\s*[A-Za-z](?:\s*,\s*[A-Za-z])*\s*\)\s*=/;
const BLUE = '#3370d4';
const MATH_FONT = '"Times New Roman", Times, "Liberation Serif", serif';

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
  const [minorGrid, setMinorGrid] = useState(true);
  const [polar, setPolar] = useState(false);
  const [arrows, setArrows] = useState(false);
  const [showXAxis, setShowXAxis] = useState(true);
  const [showYAxis, setShowYAxis] = useState(true);
  const [xStepText, setXStepText] = useState('');
  const [yStepText, setYStepText] = useState('');
  const [moreOptions, setMoreOptions] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const handles = useRef(new Map<string, MathRowHandle>());
  const lastFocused = useRef<string | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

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

  const model = useMemo(() => buildModel(exprRows, angleMode, lists), [exprRows, angleMode, lists]);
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
    const sel = selectedId ? itemById.get(selectedId) : undefined;
    if (scientific || !sel || sel.hidden || !sel.fx || !['explicit-y', 'funcdef'].includes(sel.kind)) return [];
    const pts = computeKeyPoints(sel.fx, view.xmin, view.xmax).map((p) => ({ ...p, color: sel.color }));
    for (const other of model.items) {
      if (other.id === sel.id || other.hidden || !other.fx || !['explicit-y', 'funcdef', 'fit'].includes(other.kind)) continue;
      pts.push(...intersections(sel.fx, other.fx, view.xmin, view.xmax).map((p) => ({ ...p, color: sel.color })));
    }
    return pts.slice(0, 40);
  }, [scientific, selectedId, itemById, model, view.xmin, view.xmax]);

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
    return list;
  }, [tableRows, tableData]);

  // ---- editing helpers -------------------------------------------------------------------------------------
  const nextColor = (list: Row[]) => PALETTE[list.length % PALETTE.length];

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
        cells: [{ x: '', y: '' }, { x: '', y: '' }, { x: '', y: '' }],
        regression: null,
      },
    ]);
    setSelectedId(id);
  };

  const removeRow = (id: string) => {
    history.set((prev) => {
      const next = prev.filter((r) => r.id !== id);
      return next.length ? next : [blankRow()];
    });
    if (selectedId === id) setSelectedId(null);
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
        slider: { min: -10, max: 10, step: 0.1 },
      }));
      // slider rows go right below the expression that needs them? keep simple: at the end
      return [...prev, ...extra];
    });

  const clearAll = () => {
    history.set([blankRow()]);
    setSelectedId(null);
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
    (factor: number) =>
      setView((v) => {
        const cx = (v.xmin + v.xmax) / 2;
        const cy = (v.ymin + v.ymax) / 2;
        return {
          xmin: cx - ((v.xmax - v.xmin) / 2) * factor,
          xmax: cx + ((v.xmax - v.xmin) / 2) * factor,
          ymin: cy - ((v.ymax - v.ymin) / 2) * factor,
          ymax: cy + ((v.ymax - v.ymin) / 2) * factor,
        };
      }),
    []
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
  const resultBox = (content: React.ReactNode) => (
    <div className="flex justify-end pt-0.5">
      <span className="inline-block rounded-[4px] border border-[#dcdcdc] bg-[#f6f6f6] px-2.5 py-0.5 text-[16px] text-[#222] tabular-nums" style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}>
        {content}
      </span>
    </div>
  );

  const renderResult = (item: ModelItem, row: ExprRow) => {
    if (item.kind === 'empty') return null;
    if (item.kind === 'error') {
      return (
        <div className="space-y-1.5 pb-1">
          {item.missing.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[#555]" style={{ fontFamily: 'Arial, "DM Sans", sans-serif' }}>
              add slider:
              {item.missing.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => addSliders([m])}
                  className="min-w-[30px] px-2.5 py-1 rounded-[4px] bg-[#e4e9f1] border border-[#c3ccdb] text-[#1e3a6e] italic hover:bg-[#d6deeb]"
                  style={{ fontFamily: '"Times New Roman", serif', fontSize: 17 }}
                >
                  {m}
                </button>
              ))}
              {item.missing.length > 1 && (
                <button
                  type="button"
                  onClick={() => addSliders(item.missing)}
                  className="px-2.5 py-1 rounded-[4px] bg-[#3e73cc] text-white hover:bg-[#335fae]"
                >
                  all
                </button>
              )}
            </div>
          )}
          {focusedId === row.id && item.missing.length === 0 && item.error && (
            <p className="text-[12px] text-[#b4472f]" style={{ fontFamily: 'Arial, sans-serif' }}>{item.error}</p>
          )}
        </div>
      );
    }
    if (item.kind === 'value' && item.matrix) {
      const m = item.matrix;
      return resultBox(
        <span className="inline-block align-middle" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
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
        </span>
      );
    }
    if (item.kind === 'value' && item.labeled) {
      return resultBox(item.labeled.map(([k, v]) => `${k} = ${formatNumber(v)}`).join('   '));
    }
    if (item.kind === 'points' && item.pointLabel && item.points?.[0]) {
      return resultBox(`= (${formatNumber(item.points[0][0])}, ${formatNumber(item.points[0][1])})`);
    }
    if (item.kind === 'value' && item.list) {
      const shown = item.list.slice(0, 50).map((v) => formatNumber(v)).join(', ');
      return resultBox(<>= [{shown}{item.list.length > 50 ? ', …' : ''}]</>);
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
          = {formatNumber(item.value)}
          {frac && <span className="ml-1.5 text-[#777]">({frac})</span>}
        </>
      );
    }
    if (item.kind === 'vardef' && item.isSlider && item.varName) {
      const range = row.slider ?? { min: -10, max: 10, step: 0.1 };
      const value = item.value ?? 0;
      return (
        <div className="flex items-center gap-2 pb-1 text-[13px] text-[#555]" style={{ fontFamily: 'Arial, sans-serif' }}>
          <input
            type="number"
            aria-label={`${item.varName} minimum`}
            value={range.min}
            onChange={(e) => updateRow(row.id, { slider: { ...range, min: Number(e.target.value) } })}
            className="w-11 bg-transparent text-center tabular-nums focus:outline-none focus:bg-[#eef3fb]"
          />
          <input
            type="range"
            aria-label={`${item.varName} value`}
            min={Math.min(range.min, value)}
            max={Math.max(range.max, value)}
            step={range.step}
            value={value}
            onChange={(e) => updateRow(row.id, { text: `${item.varName} = ${Number(e.target.value)}`, slider: range }, `slider-${row.id}`)}
            className="flex-1"
            style={{ accentColor: row.color }}
          />
          <input
            type="number"
            aria-label={`${item.varName} maximum`}
            value={range.max}
            onChange={(e) => updateRow(row.id, { slider: { ...range, max: Number(e.target.value) } })}
            className="w-11 bg-transparent text-center tabular-nums focus:outline-none focus:bg-[#eef3fb]"
          />
        </div>
      );
    }
    if (item.kind === 'vardef' && item.value !== undefined) return resultBox(<>= {formatNumber(item.value)}</>);
    if (item.kind === 'fit' && item.fit) {
      return (
        <div className="pb-1 text-[14px] text-[#333] space-y-0.5" style={{ fontFamily: 'Arial, sans-serif' }}>
          {Object.entries(item.fit.params).map(([k, v]) => (
            <div key={k}>
              <i style={{ fontFamily: '"Times New Roman", serif' }}>{k}</i> = {fmt(v)}
            </div>
          ))}
          <div className="text-[#777]">R² = {fmt(item.fit.r2)}</div>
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
    Boolean(item && ['explicit-y', 'explicit-x', 'ineq-y', 'relation', 'points', 'funcdef', 'fit', 'polygon', 'plot'].includes(item.kind) && !(item.kind === 'funcdef' && !item.fx));

  const toolbarBtn = 'h-9 w-9 flex items-center justify-center rounded-md text-[#555] hover:bg-black/5 disabled:text-[#b4b4b4] disabled:hover:bg-transparent';

  // ---- list ----------------------------------------------------------------------------------------------------------------------
  const list = (
    <aside
      style={bigFont ? ({ zoom: 1.18 } as React.CSSProperties) : undefined}
      className={`flex flex-col min-h-0 bg-white ${
        scientific
          ? 'flex-1'
          : stacked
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
                  {!scientific && (
                    <button role="menuitem" type="button" className="w-full text-left px-3 py-2 hover:bg-[#ececec] inline-flex items-center gap-2" onClick={() => { setAddMenuOpen(false); addTable(); }}>
                      <Table2 className="h-4 w-4" /> table
                    </button>
                  )}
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
            {!scientific && (
              <button type="button" aria-label="Hide expression list" onClick={() => setListCollapsed(true)} className={toolbarBtn}>
                {stacked ? <ChevronsDown className="h-[26px] w-[26px]" strokeWidth={2.4} /> : <ChevronsLeft className="h-[26px] w-[26px]" strokeWidth={2.4} />}
              </button>
            )}
          </>
        )}
      </div>

      {/* rows */}
      <ol className="relative flex-1 overflow-y-auto overflow-x-hidden bg-white">
        {rows.map((row, idx) => {
          const selected = selectedId === row.id;
          const item = row.type === 'expr' ? itemById.get(row.id) : undefined;
          const hasError = row.type === 'expr' && item?.kind === 'error' && !!row.text.trim();
          const graphable = row.type === 'table' ? true : isGraphable(item);

          const icon = (() => {
            if (editMode) return <ColorDot color={row.color} />;
            if (hasError) return <WarningIcon />;
            if (row.type === 'table') return selected ? <TableGlyph color="#fff" /> : <TableGlyph />;
            if (!graphable) return item && item.kind !== 'empty' && selected ? <ValueGlyph color="#fff" /> : item && item.kind !== 'empty' ? <ValueGlyph /> : null;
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
              className={`group relative flex border-b border-[#d4d4d4] ${selected ? 'ring-1 ring-inset ring-[#3e73cc]' : ''}`}
              onClick={() => setSelectedId(row.id)}
              style={{ minHeight: row.type === 'table' ? 0 : 57 }}
            >
              {/* gutter */}
              <div
                className={`relative w-[38px] shrink-0 flex flex-col items-center pt-6 ${selected ? 'text-white' : 'text-[#808080]'}`}
                style={{ background: selected ? BLUE : 'linear-gradient(#efefef, #e6e6e6)' }}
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
              <div className="flex-1 min-w-0 pl-3.5 pr-12 py-1.5">
                {row.type === 'expr' ? (
                  <>
                    <MathRow
                      value={row.text}
                      userFunctions={userFunctions}
                      focused={focusedId === row.id}
                      ariaLabel={`Expression ${idx + 1}`}
                      large={scientific}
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
                        if (!row.text.trim() && idx === rows.length - 1) return;
                        addExpression(row.id);
                      }}
                      onBackspaceEmpty={() => {
                        if (rows.length <= 1) return;
                        const prev = rows[idx - 1];
                        removeRow(row.id);
                        if (prev?.type === 'expr') pendingFocus.current = prev.id;
                      }}
                      onArrowVertical={(dir) => {
                        for (let j = idx + dir; j >= 0 && j < rows.length; j += dir) {
                          if (rows[j].type === 'expr') {
                            handles.current.get(rows[j].id)?.focus();
                            break;
                          }
                        }
                      }}
                    />
                    {item && renderResult(item, row)}
                  </>
                ) : (
                  <TableCard
                    row={row}
                    number={tableData.get(row.id)?.number ?? 1}
                    fit={tableData.get(row.id)?.fit ?? null}
                    pointCount={tableData.get(row.id)?.xs.length ?? 0}
                    onChange={(patch, group) => updateRow(row.id, patch, group)}
                    onCopyEquation={(text) => addExpression(row.id, text)}
                    onCustomRegression={() => addExpression(row.id, `y_${tableData.get(row.id)?.number ?? 1} ~ m x_${tableData.get(row.id)?.number ?? 1} + b`)}
                    onFocusCell={() => {
                      setSelectedId(row.id);
                      setFocusedId(null);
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
                  className="p-1 text-[#c4c4c4] hover:text-[#7a7a7a]"
                >
                  <X className="h-6 w-6" strokeWidth={3} />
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
            <span className="relative w-[38px] shrink-0" style={{ background: 'linear-gradient(#f3f3f3, #fafafa)' }}>
              <span className="absolute left-1.5 top-1 text-[11px] leading-none text-[#808080] tabular-nums">{rows.length + 1}</span>
            </span>
            <span className="flex-1" />
          </button>
        </li>
      </ol>

      {!scientific && !keypadOpen && (
        <div className="flex items-center h-10 px-1.5 border-t border-[#c3c3c3] bg-gradient-to-b from-[#fbfbfb] to-[#e8e8e8]">
          <button
            type="button"
            aria-label={keypadOpen ? 'Hide keypad' : 'Show keypad'}
            aria-pressed={keypadOpen}
            onClick={() => setKeypadOpen((v) => !v)}
            className={`h-8 w-10 flex items-center justify-center rounded-md ${keypadOpen ? 'bg-[#3e73cc] text-white' : 'text-[#444] hover:bg-black/5'}`}
          >
            <Keyboard className="h-5 w-5" />
          </button>
        </div>
      )}
    </aside>
  );

  // ---- graph ---------------------------------------------------------------------------------------------------------------------
  const gb =
    'flex items-center justify-center text-[#444] bg-gradient-to-b from-[#fdfdfd] to-[#e6e6e6] border border-[#c2c2c2] hover:from-white hover:to-[#efefef]';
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
        <button type="button" aria-label="Graph settings" aria-expanded={wrenchOpen} title="Graph settings" onClick={() => setWrenchOpen((v) => !v)} className={`${gb} h-[46px] w-[46px] rounded-[4px] ${wrenchOpen ? '!from-[#dfe9f8] !to-[#c9daf2]' : ''}`}>
          <Wrench className="h-5 w-5" />
        </button>
        <div className="flex flex-col rounded-[4px] overflow-hidden shadow-sm">
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(0.7)} className={`${gb} h-[44px] w-[46px]`}>
            <Plus className="h-5 w-5" strokeWidth={3} />
          </button>
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1 / 0.7)} className={`${gb} h-[44px] w-[46px] border-t-0`}>
            <Minus className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>
        {(Math.abs(view.xmin - HOME_VIEW.xmin) > 1e-6 || Math.abs(view.xmax - HOME_VIEW.xmax) > 1e-6) && (
          <button type="button" aria-label="Reset view" title="Reset view" onClick={() => { setSquareUnits(true); setView(HOME_VIEW); }} className={`${gb} h-[44px] w-[46px] rounded-[4px]`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z" /></svg>
          </button>
        )}
      </div>

      {wrenchOpen && (
        <div
          role="dialog"
          aria-label="Graph settings"
          className="absolute right-[52px] top-1 bottom-2 z-30 w-[min(293px,calc(100vw-80px))] overflow-y-auto rounded-[3px] border border-[#bdbdbd] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.3)] px-[10px] py-[8px] text-[13.5px] text-[#222]"
          style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}
        >
          <div className="grid grid-cols-2 border border-[#999] rounded-[2px] overflow-hidden mb-2" role="radiogroup" aria-label="Font size">
            <button type="button" role="radio" aria-checked={!bigFont} onClick={() => setBigFont(false)} className={`h-[34px] text-[13px] ${!bigFont ? 'bg-[#555] text-white' : 'bg-white'}`}>A</button>
            <button type="button" role="radio" aria-checked={bigFont} onClick={() => setBigFont(true)} className={`h-[34px] text-[22px] border-l border-[#999] ${bigFont ? 'bg-[#555] text-white' : 'bg-white'}`}>A</button>
          </div>
          <label className="flex items-center gap-2 py-[3px]"><input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} className="h-[18px] w-[18px]" />Reverse contrast</label>
          <label className="flex items-center gap-2 py-[3px] text-[#888]"><input type="checkbox" disabled className="h-[18px] w-[18px]" />Braille Mode</label>
          <hr className="my-2 border-[#ddd]" />
          <div className="grid grid-cols-2 gap-x-2">
            <div>
              <label className="flex items-center gap-2 py-[3px]"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} className="h-[18px] w-[18px]" />Grid</label>
              <div className="flex gap-1.5 mt-1" role="radiogroup" aria-label="Grid type">
                <button type="button" role="radio" aria-checked={!polar} aria-label="Cartesian grid" onClick={() => setPolar(false)} className={`h-[28px] w-[28px] rounded-full ${!polar ? 'ring-2 ring-[#3370d4]' : ''}`} style={{ background: 'repeating-linear-gradient(0deg,#d33 0 2px,#fff 2px 5px),repeating-linear-gradient(90deg,#36c 0 2px,transparent 2px 5px)', backgroundBlendMode: 'multiply' }} />
                <button type="button" role="radio" aria-checked={polar} aria-label="Polar grid" onClick={() => setPolar(true)} className={`h-[28px] w-[28px] rounded-full ${polar ? 'ring-2 ring-[#3370d4]' : ''}`} style={{ background: 'repeating-radial-gradient(circle,#d77 0 1.5px,#fff 1.5px 5px)' }} />
              </div>
            </div>
            <div className="text-[12px] whitespace-nowrap">
              <label className="flex items-center gap-1.5 py-[2px]"><input type="checkbox" checked={showNumbers} onChange={(e) => setShowNumbers(e.target.checked)} className="h-[16px] w-[16px]" />Axis Numbers</label>
              <label className="flex items-center gap-1.5 py-[2px]"><input type="checkbox" checked={minorGrid} onChange={(e) => setMinorGrid(e.target.checked)} className="h-[16px] w-[16px]" />Minor Gridlines</label>
            </div>
          </div>
          <label className="flex items-center gap-2 py-[3px] mt-1"><input type="checkbox" checked={arrows} onChange={(e) => setArrows(e.target.checked)} className="h-[18px] w-[18px]" />Arrows</label>
          <hr className="my-2 border-[#ddd]" />
          {(['x', 'y'] as const).map((ax) => {
            const lo = ax === 'x' ? 'xmin' : 'ymin';
            const hi = ax === 'x' ? 'xmax' : 'ymax';
            const on = ax === 'x' ? showXAxis : showYAxis;
            const stepText = ax === 'x' ? xStepText : yStepText;
            const setStep = ax === 'x' ? setXStepText : setYStepText;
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
                className="w-[64px] border-b border-[#999] text-center text-[14px] outline-none focus:border-[#3370d4] bg-transparent"
                style={{ fontFamily: MATH_FONT }}
              />
            );
            return (
              <div key={ax} className="mb-2">
                <label className="flex items-center gap-2 py-[3px] text-[14.5px]">
                  <input type="checkbox" checked={on} onChange={(e) => (ax === 'x' ? setShowXAxis : setShowYAxis)(e.target.checked)} className="h-[18px] w-[18px]" />
                  {ax.toUpperCase()}-Axis
                </label>
                <div className="flex items-center justify-center gap-1 mt-1 whitespace-nowrap text-[14px]" style={{ fontFamily: MATH_FONT }}>
                  {rangeInput(lo)}<span>≤ <i>{ax}</i> ≤</span>{rangeInput(hi)}
                </div>
                <div className="flex items-center justify-end gap-1 mt-1 text-[14px] text-[#555]">
                  Step:
                  <input aria-label={`${ax} step`} value={stepText} onChange={(e) => setStep(e.target.value)} className="w-[52px] border-b border-[#999] text-center outline-none bg-transparent" />
                </div>
              </div>
            );
          })}
          <button type="button" onClick={() => setMoreOptions((v) => !v)} className="flex items-center gap-2 text-[14.5px] py-1" aria-expanded={moreOptions}>
            <span className="text-[#777] text-[12px]">{moreOptions ? '▼' : '▶'}</span> More Options
          </button>
          {moreOptions && (
            <div className="space-y-2 pt-1">
              <div className="flex border border-[#999] rounded-[2px] overflow-hidden" role="radiogroup" aria-label="Angle unit">
                {(['rad', 'deg'] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={angleMode === m} onClick={() => setAngleMode(m)} className={`flex-1 h-[30px] text-[14px] ${angleMode === m ? 'bg-[#555] text-white' : 'bg-white'}`}>
                    {m === 'rad' ? 'Radians' : 'Degrees'}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={squareUnits} onChange={(e) => setSquareUnits(e.target.checked)} className="h-[16px] w-[16px]" />Square units</label>
              <button type="button" onClick={() => { setSquareUnits(true); setXStepText(''); setYStepText(''); setView(HOME_VIEW); }} className="w-full rounded-[3px] border border-[#bbb] bg-[#f4f4f4] py-1.5 hover:bg-[#eaeaea]">
                Reset view
              </button>
            </div>
          )}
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
          onInsert={(t) => currentHandle()?.insert(t)}
          onBackspace={() => currentHandle()?.backspace()}
          onMove={(d) => currentHandle()?.moveCaret(d)}
          onEnter={() => addExpression(lastFocused.current)}
          onHide={scientific ? undefined : () => setKeypadOpen(false)}
        />
      )}
    </div>
  );
}
