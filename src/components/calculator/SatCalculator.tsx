import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  ChevronsLeft,
  ChevronsRight,
  CornerDownLeft,
  Delete,
  Home,
  Keyboard,
  Minus,
  Plus,
  Table2,
  Wrench,
  X,
} from 'lucide-react';
import { buildModel, type ExpressionInput, type ModelItem } from '../../lib/calc/model.ts';
import { formatNumber, toFraction } from '../../lib/calc/evaluate.ts';
import {
  intersections,
  keyPoints as computeKeyPoints,
  regress,
  solveEquation,
  type RegressionKind,
} from '../../lib/calc/analysis.ts';
import { lineToLatex } from '../../lib/calc/latex.ts';
import { GraphCanvas, type ExtraCurve, type View } from './GraphCanvas.tsx';

const COLORS = ['#c84b3f', '#2f6fb5', '#3a8f4a', '#6346a8', '#f07f1f', '#111111'];
const STORAGE_KEY = 'satly-calculator-v2';
const LEGACY_STORAGE_KEY = 'satly-calculator-v1';
const HOME_VIEW: View = { xmin: -10, xmax: 10, ymin: -7, ymax: 7 };
const FUNC_DEF_RE = /^\s*([A-Za-wz])\s*\(\s*[A-Za-z](?:\s*,\s*[A-Za-z])*\s*\)\s*=/;

let idCounter = 0;
const newId = () => `e${Date.now().toString(36)}${(idCounter++).toString(36)}`;

interface TableCell {
  x: string;
  y: string;
}
interface ExprRow extends ExpressionInput {
  type: 'expr';
}
interface TableRowItem {
  type: 'table';
  id: string;
  color: string;
  hidden?: boolean;
  cells: TableCell[];
  regression: RegressionKind | 'none';
}
type Row = ExprRow | TableRowItem;

interface SavedState {
  rows: Row[];
  angleMode: 'rad' | 'deg';
}

function loadSaved(): SavedState | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as SavedState;
    // migrate the first version (separate table tab)
    const legacy = window.sessionStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacy) return null;
    const old = JSON.parse(legacy) as {
      expressions?: ExpressionInput[];
      angleMode?: 'rad' | 'deg';
      table?: TableCell[];
      regression?: RegressionKind | 'none';
    };
    const rows: Row[] = (old.expressions ?? []).map((e) => ({ ...e, type: 'expr' as const }));
    if (old.table?.some((c) => c.x || c.y)) {
      rows.push({ type: 'table', id: newId(), color: COLORS[5], cells: old.table, regression: old.regression ?? 'none' });
    }
    return { rows, angleMode: old.angleMode ?? 'rad' };
  } catch {
    return null;
  }
}

const fmt = (v: number) => formatNumber(Math.round(v * 1e6) / 1e6, 10);

function renderTex(tex: string): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode: false, output: 'html' });
  } catch {
    return '';
  }
}

// Keypad layout: [inserted text, label]
const KEYS_LEFT: Array<[string, string]> = [
  ['x', 'x'], ['y', 'y'], ['^2', 'a²'], ['^', 'aᵇ'],
  ['(', '('], [')', ')'], ['<', '<'], ['>', '>'],
  ['|', '|a|'], [',', ','], ['<=', '≤'], ['>=', '≥'],
  ['sqrt(', '√'], ['pi', 'π'], ['=', '='], ['!', '!'],
];
const KEYS_NUM: Array<[string, string]> = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['/', '÷'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['*', '×'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['-', '−'],
  ['0', '0'], ['.', '.'], ['=', '='], ['+', '+'],
];
const FUNCTION_KEYS: Array<[string, string]> = [
  ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['arcsin(', 'sin⁻¹'], ['arccos(', 'cos⁻¹'], ['arctan(', 'tan⁻¹'],
  ['ln(', 'ln'], ['log(', 'log'], ['exp(', 'exp'], ['abs(', 'abs'], ['round(', 'round'], ['nCr(', 'nCr'],
  ['mean(', 'mean'], ['median(', 'median'], ['stdev(', 'stdev'], ['stdevp(', 'stdevp'], ['min(', 'min'], ['max(', 'max'],
];

/**
 * SatlyPrep's own graphing calculator, laid out like the calculators students meet on test day:
 * an expression list on the left (typeset math, colored toggles, result boxes, sliders, tables),
 * the graph on the right with floating zoom controls, and a keypad drawer at the bottom.
 */
export function SatCalculator() {
  const saved = useMemo(loadSaved, []);
  const [rows, setRows] = useState<Row[]>(() =>
    saved?.rows?.length ? saved.rows : [{ type: 'expr', id: newId(), text: '', color: COLORS[0] }]
  );
  const [angleMode, setAngleMode] = useState<'rad' | 'deg'>(saved?.angleMode ?? 'rad');
  const [view, setView] = useState<View>(HOME_VIEW);
  const [squareUnits, setSquareUnits] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [functionsOpen, setFunctionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const lastFocused = useRef<string | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ rows, angleMode } satisfies SavedState));
    } catch {
      // storage unavailable
    }
  }, [rows, angleMode]);

  const exprRows = useMemo(() => rows.filter((r): r is ExprRow => r.type === 'expr'), [rows]);
  const model = useMemo(() => buildModel(exprRows, angleMode), [exprRows, angleMode]);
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
    if (!sel || sel.hidden || !sel.fx || !['explicit-y', 'funcdef'].includes(sel.kind)) return [];
    const pts = computeKeyPoints(sel.fx, view.xmin, view.xmax).map((p) => ({ ...p, color: sel.color }));
    for (const other of model.items) {
      if (other.id === sel.id || other.hidden || !other.fx || !['explicit-y', 'funcdef'].includes(other.kind)) continue;
      pts.push(...intersections(sel.fx, other.fx, view.xmin, view.xmax).map((p) => ({ ...p, color: sel.color })));
    }
    return pts.slice(0, 40);
  }, [selectedId, itemById, model, view.xmin, view.xmax]);

  // Tables → points + regression curves
  const tableResults = useMemo(() => {
    const out = new Map<string, { xs: number[]; ys: number[]; fit: ReturnType<typeof regress> }>();
    for (const r of rows) {
      if (r.type !== 'table') continue;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const c of r.cells) {
        const x = Number(c.x);
        const y = Number(c.y);
        if (c.x.trim() !== '' && c.y.trim() !== '' && Number.isFinite(x) && Number.isFinite(y)) {
          xs.push(x);
          ys.push(y);
        }
      }
      out.set(r.id, { xs, ys, fit: r.regression === 'none' ? null : regress(r.regression, xs, ys) });
    }
    return out;
  }, [rows]);
  const extras: ExtraCurve[] = useMemo(() => {
    const list: ExtraCurve[] = [];
    for (const r of rows) {
      if (r.type !== 'table' || r.hidden) continue;
      const t = tableResults.get(r.id);
      if (!t) continue;
      list.push({ id: `${r.id}-pts`, color: r.color, points: t.xs.map((x, i) => [x, t.ys[i]]) });
      if (t.fit) list.push({ id: `${r.id}-fit`, color: r.color, fx: t.fit.predict });
    }
    return list;
  }, [rows, tableResults]);

  // ---- row editing ----------------------------------------------------------------------
  const nextColor = (list: Row[]) => COLORS[list.length % COLORS.length];
  const updateExpr = (id: string, patch: Partial<ExprRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id && r.type === 'expr' ? { ...r, ...patch } : r)));
  const updateTable = (id: string, patch: Partial<TableRowItem>) =>
    setRows((prev) => prev.map((r) => (r.id === id && r.type === 'table' ? { ...r, ...patch } : r)));
  const toggleHidden = (id: string) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, hidden: !r.hidden } : r)));

  const focusRow = (id: string, caretToEnd = true) =>
    requestAnimationFrame(() => {
      const el = inputRefs.current.get(id);
      if (!el) return;
      el.focus();
      if (caretToEnd) el.setSelectionRange(el.value.length, el.value.length);
    });

  const addExpression = (afterId?: string, text = '') => {
    const id = newId();
    setRows((prev) => {
      const next: ExprRow = { type: 'expr', id, text, color: nextColor(prev) };
      if (!afterId) return [...prev, next];
      const idx = prev.findIndex((r) => r.id === afterId);
      return [...prev.slice(0, idx + 1), next, ...prev.slice(idx + 1)];
    });
    focusRow(id);
    return id;
  };
  const addTable = () => {
    setRows((prev) => [
      ...prev,
      {
        type: 'table',
        id: newId(),
        color: nextColor(prev),
        cells: Array.from({ length: 5 }, () => ({ x: '', y: '' })),
        regression: 'none',
      },
    ]);
  };
  const removeRow = (id: string) => {
    setRows((prev) => {
      const next = prev.filter((r) => r.id !== id);
      return next.length ? next : [{ type: 'expr', id: newId(), text: '', color: COLORS[0] }];
    });
    if (selectedId === id) setSelectedId(null);
  };
  const addSlider = (name: string) =>
    setRows((prev) => [
      ...prev,
      { type: 'expr', id: newId(), text: `${name} = 1`, color: nextColor(prev), slider: { min: -10, max: 10, step: 0.1 } },
    ]);

  // ---- keypad -----------------------------------------------------------------------------
  const targetInput = () => {
    const id = lastFocused.current;
    const el = id ? inputRefs.current.get(id) : undefined;
    return id && el ? { id, el } : null;
  };
  const insertText = (text: string) => {
    let t = targetInput();
    if (!t) {
      const firstExpr = rows.find((r) => r.type === 'expr');
      if (!firstExpr) return;
      lastFocused.current = firstExpr.id;
      t = targetInput();
      if (!t) return;
    }
    const { id, el } = t;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const value = el.value.slice(0, start) + text + el.value.slice(end);
    updateExpr(id, { text: value });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };
  const moveCaret = (delta: number) => {
    const t = targetInput();
    if (!t) return;
    const pos = Math.max(0, Math.min(t.el.value.length, (t.el.selectionStart ?? 0) + delta));
    t.el.focus();
    t.el.setSelectionRange(pos, pos);
  };
  const backspace = () => {
    const t = targetInput();
    if (!t) return;
    const start = t.el.selectionStart ?? t.el.value.length;
    const end = t.el.selectionEnd ?? start;
    if (start === end && start === 0) return;
    const from = start === end ? start - 1 : start;
    updateExpr(t.id, { text: t.el.value.slice(0, from) + t.el.value.slice(end) });
    requestAnimationFrame(() => {
      t.el.focus();
      t.el.setSelectionRange(from, from);
    });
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

  // ---- rendering helpers ----------------------------------------------------------------------
  const resultBox = (content: React.ReactNode) => (
    <div className="flex justify-end">
      <span className="inline-block rounded-md bg-[#f2f2f2] px-2 py-0.5 text-[15px] text-[#222] tabular-nums">{content}</span>
    </div>
  );

  const renderResult = (item: ModelItem, row: ExprRow) => {
    if (item.kind === 'empty') return null;
    if (item.kind === 'error') {
      return (
        <div className="space-y-1 pt-1">
          <p className="text-[12px] text-[#b4472f]">{item.error}</p>
          {item.missing.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-[12px] text-[#666]">
              add slider:
              {item.missing.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => addSlider(m)}
                  className="px-2 py-0.5 rounded border border-[#c8c8c8] bg-white font-semibold text-[#2f6fb5] hover:bg-[#f2f6fc]"
                >
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>
      );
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
        <div className="flex items-center gap-2 pt-1 text-[12px] text-[#777]">
          <input
            type="number"
            aria-label={`${item.varName} minimum`}
            value={range.min}
            onChange={(e) => updateExpr(row.id, { slider: { ...range, min: Number(e.target.value) } })}
            className="w-10 bg-transparent text-center tabular-nums focus:outline-none focus:bg-white"
          />
          <input
            type="range"
            aria-label={`${item.varName} value`}
            min={Math.min(range.min, value)}
            max={Math.max(range.max, value)}
            step={range.step}
            value={value}
            onChange={(e) => updateExpr(row.id, { text: `${item.varName} = ${Number(e.target.value)}`, slider: range })}
            className="flex-1"
            style={{ accentColor: row.color }}
          />
          <input
            type="number"
            aria-label={`${item.varName} maximum`}
            value={range.max}
            onChange={(e) => updateExpr(row.id, { slider: { ...range, max: Number(e.target.value) } })}
            className="w-10 bg-transparent text-center tabular-nums focus:outline-none focus:bg-white"
          />
        </div>
      );
    }
    if (item.kind === 'vardef' && item.value !== undefined) return resultBox(<>= {formatNumber(item.value)}</>);
    const sols = solutions.get(item.id);
    if (sols) {
      return resultBox(
        sols.length === 0
          ? 'no real solution'
          : sols.map((s) => `x = ${fmt(s)}${toFraction(s) ? ` (${toFraction(s)})` : ''}`).join('   ')
      );
    }
    return null;
  };

  const isGraphable = (item?: ModelItem) =>
    Boolean(item && ['explicit-y', 'explicit-x', 'ineq-y', 'relation', 'points', 'funcdef'].includes(item.kind) && !(item.kind === 'funcdef' && !item.fx));

  const ColorToggle = ({ row, active }: { row: Row; active: boolean }) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        toggleHidden(row.id);
      }}
      disabled={!active}
      aria-label={row.hidden ? 'Show on graph' : 'Hide from graph'}
      aria-pressed={!row.hidden}
      className="h-[26px] w-[26px] rounded-full border-[2.5px] flex items-center justify-center disabled:cursor-default"
      style={{
        borderColor: active ? row.color : 'transparent',
        background: active && !row.hidden ? row.color : 'transparent',
      }}
    >
      {active && !row.hidden && <span className="h-2 w-2 rounded-full bg-white" />}
    </button>
  );

  return (
    <div className="@container relative flex flex-col h-full min-h-0 bg-white text-[#222]" style={{ fontFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif' }}>
      <div className="flex-1 min-h-0 flex flex-col @[640px]:flex-row">
        {/* ---- Expression list ---- */}
        {!listCollapsed && (
          <aside className="flex flex-col min-h-0 max-h-[48%] @[640px]:max-h-none @[640px]:w-[340px] @[640px]:shrink-0 border-b @[640px]:border-b-0 @[640px]:border-r border-[#d6d6d6] bg-white">
            <div className="relative flex items-center gap-1 h-10 px-1.5 bg-[#f4f4f4] border-b border-[#d6d6d6]">
              <button
                type="button"
                aria-label="Add item"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen((v) => !v)}
                className="h-8 w-8 flex items-center justify-center rounded hover:bg-[#e6e6e6] text-[#333]"
              >
                <Plus className="h-5 w-5" />
              </button>
              {addMenuOpen && (
                <div className="absolute left-1.5 top-10 z-20 w-44 rounded-md border border-[#d6d6d6] bg-white shadow-lg py-1 text-sm">
                  <button type="button" className="w-full text-left px-3 py-2 hover:bg-[#f2f6fc]" onClick={() => { setAddMenuOpen(false); addExpression(); }}>
                    Expression
                  </button>
                  <button type="button" className="w-full text-left px-3 py-2 hover:bg-[#f2f6fc] inline-flex items-center gap-2" onClick={() => { setAddMenuOpen(false); addTable(); }}>
                    <Table2 className="h-4 w-4" /> Table
                  </button>
                </div>
              )}
              <span className="ml-1 text-[12px] font-semibold text-[#666]">{angleMode === 'deg' ? 'Degrees' : 'Radians'}</span>
              <button
                type="button"
                aria-label="Hide expression list"
                onClick={() => setListCollapsed(true)}
                className="ml-auto h-8 w-8 flex items-center justify-center rounded hover:bg-[#e6e6e6] text-[#555]"
              >
                <ChevronsLeft className="h-5 w-5" />
              </button>
            </div>

            <ol className="flex-1 overflow-y-auto overflow-x-hidden">
              {rows.map((row, idx) => {
                const selected = selectedId === row.id;
                const gutter = (
                  <div
                    className={`w-[52px] shrink-0 flex flex-col items-center pt-1 pb-2 gap-1 border-r border-[#e1e1e1] ${selected ? 'bg-[#eaf1fb]' : 'bg-[#f7f7f7]'}`}
                    style={selected ? { boxShadow: `inset 3px 0 0 ${row.color}` } : undefined}
                  >
                    <span className="self-start pl-1.5 text-[10px] leading-none text-[#8a8a8a] tabular-nums">{idx + 1}</span>
                    <ColorToggle row={row} active={row.type === 'table' || isGraphable(itemById.get(row.id))} />
                  </div>
                );
                const deleteBtn = (
                  <button
                    type="button"
                    aria-label={`Delete item ${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeRow(row.id);
                    }}
                    className="absolute right-1.5 top-1.5 p-1 rounded text-[#999] hover:text-[#222] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                );

                if (row.type === 'table') {
                  const t = tableResults.get(row.id);
                  return (
                    <li key={row.id} className="group relative flex overflow-hidden border-b border-[#e1e1e1]" onClick={() => setSelectedId(row.id)}>
                      {gutter}
                      <div className="flex-1 min-w-0 px-3 py-2.5 space-y-2 text-[14px]">
                        <table className="border-collapse">
                          <thead>
                            <tr>
                              <th className="w-24 border border-[#d6d6d6] bg-[#f2f2f2] px-2 py-1 font-normal italic">x<sub>1</sub></th>
                              <th className="w-24 border border-[#d6d6d6] bg-[#f2f2f2] px-2 py-1 font-normal italic">y<sub>1</sub></th>
                            </tr>
                          </thead>
                          <tbody>
                            {row.cells.map((cell, i) => (
                              <tr key={i}>
                                {(['x', 'y'] as const).map((col) => (
                                  <td key={col} className="border border-[#d6d6d6] p-0">
                                    <input
                                      inputMode="decimal"
                                      aria-label={`Row ${i + 1} ${col}`}
                                      value={cell[col]}
                                      onChange={(e) =>
                                        updateTable(row.id, {
                                          cells: row.cells.map((c, j) => (j === i ? { ...c, [col]: e.target.value } : c)),
                                        })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && i === row.cells.length - 1) {
                                          updateTable(row.id, { cells: [...row.cells, { x: '', y: '' }] });
                                        }
                                      }}
                                      className="w-24 px-2 py-1 bg-white text-center tabular-nums focus:outline-none focus:bg-[#f2f6fc]"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <div className="flex flex-wrap items-center gap-2 text-[12px]">
                          <button type="button" onClick={() => updateTable(row.id, { cells: [...row.cells, { x: '', y: '' }] })} className="font-semibold text-[#2f6fb5]">
                            + row
                          </button>
                          <label className="inline-flex items-center gap-1 text-[#555]">
                            Fit
                            <select
                              value={row.regression}
                              onChange={(e) => updateTable(row.id, { regression: e.target.value as TableRowItem['regression'] })}
                              className="rounded border border-[#d6d6d6] bg-white px-1 py-0.5"
                            >
                              <option value="none">none</option>
                              <option value="linear">y₁ ~ mx₁ + b</option>
                              <option value="quadratic">y₁ ~ ax₁² + bx₁ + c</option>
                              <option value="exponential">y₁ ~ a·bˣ¹</option>
                            </select>
                          </label>
                        </div>
                        {row.regression !== 'none' && (
                          <div className="rounded-md bg-[#f2f2f2] px-2.5 py-1.5 text-[13px] tabular-nums space-y-0.5">
                            {t?.fit ? (
                              <>
                                <div className="font-semibold">{t.fit.equation}</div>
                                <div className="text-[#555]">
                                  {Object.entries(t.fit.params).map(([k, v]) => `${k} = ${fmt(v)}`).join('   ')}
                                </div>
                                <div className="text-[#555]">r² = {fmt(t.fit.r2)}</div>
                              </>
                            ) : (
                              <span className="text-[#777]">
                                Enter at least {row.regression === 'quadratic' ? 3 : 2} points
                                {row.regression === 'exponential' ? ' with positive y' : ''}.
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      {deleteBtn}
                    </li>
                  );
                }

                const item = itemById.get(row.id);
                const editing = focusedId === row.id || !row.text.trim();
                const tex = !editing ? lineToLatex(row.text, userFunctions) : null;
                return (
                  <li
                    key={row.id}
                    className="group relative flex overflow-hidden border-b border-[#e1e1e1] min-h-[58px]"
                    onClick={() => setSelectedId(row.id)}
                  >
                    {gutter}
                    <div className="flex-1 min-w-0 px-3 py-2.5 pr-8">
                      <input
                        ref={(el) => {
                          if (el) inputRefs.current.set(row.id, el);
                          else inputRefs.current.delete(row.id);
                        }}
                        value={row.text}
                        spellCheck={false}
                        autoComplete="off"
                        aria-label={`Expression ${idx + 1}`}
                        onFocus={() => {
                          lastFocused.current = row.id;
                          setFocusedId(row.id);
                          setSelectedId(row.id);
                        }}
                        onBlur={() => setFocusedId((f) => (f === row.id ? null : f))}
                        onChange={(e) => updateExpr(row.id, { text: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addExpression(row.id);
                          } else if (e.key === 'Backspace' && row.text === '' && rows.length > 1) {
                            e.preventDefault();
                            const prev = rows[idx - 1];
                            removeRow(row.id);
                            if (prev?.type === 'expr') focusRow(prev.id);
                          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                            const dir = e.key === 'ArrowDown' ? 1 : -1;
                            for (let j = idx + dir; j >= 0 && j < rows.length; j += dir) {
                              if (rows[j].type === 'expr') {
                                e.preventDefault();
                                focusRow(rows[j].id);
                                break;
                              }
                            }
                          }
                        }}
                        className={`w-full bg-transparent text-[18px] leading-8 focus:outline-none ${tex ? 'sr-only' : ''}`}
                        style={{ fontFamily: '"Times New Roman", Times, serif' }}
                      />
                      {tex && (
                        <button
                          type="button"
                          aria-hidden="true"
                          tabIndex={-1}
                          onClick={() => focusRow(row.id)}
                          className="block w-full text-left text-[18px] leading-8 overflow-x-auto whitespace-nowrap cursor-text"
                          dangerouslySetInnerHTML={{ __html: renderTex(tex) }}
                        />
                      )}
                      {item && renderResult(item, row)}
                    </div>
                    {deleteBtn}
                  </li>
                );
              })}
              {/* clicking the empty area below adds a new expression, like a blank row */}
              <li>
                <button
                  type="button"
                  onClick={() => addExpression()}
                  className="flex w-full min-h-[58px] border-b border-[#e1e1e1] text-left"
                  aria-label="Add expression"
                >
                  <span className="w-[52px] shrink-0 bg-[#f7f7f7] border-r border-[#e1e1e1] pt-1 pl-1.5 text-[10px] text-[#8a8a8a]">
                    {rows.length + 1}
                  </span>
                  <span className="flex-1" />
                </button>
              </li>
              {selectedId && keyPts.length > 0 && (
                <li className="px-3 py-2 text-[11px] text-[#777]">
                  Gray dots are zeros, max/min, the y-intercept and intersections — click one to see its
                  coordinates, or click a curve to trace it.
                </li>
              )}
            </ol>

            <div className="flex items-center h-10 px-1.5 bg-[#f4f4f4] border-t border-[#d6d6d6]">
              <button
                type="button"
                aria-label={keypadOpen ? 'Hide keypad' : 'Show keypad'}
                aria-pressed={keypadOpen}
                onClick={() => setKeypadOpen((v) => !v)}
                className={`h-8 px-2 inline-flex items-center gap-1.5 rounded text-[12px] font-semibold ${keypadOpen ? 'bg-[#2f6fb5] text-white' : 'text-[#333] hover:bg-[#e6e6e6]'}`}
              >
                <Keyboard className="h-4 w-4" /> Keypad
              </button>
            </div>
          </aside>
        )}

        {/* ---- Graph ---- */}
        <div className="relative flex-1 min-h-[220px] min-w-0">
          <GraphCanvas
            items={model.items}
            extras={extras}
            view={view}
            onViewChange={setView}
            selectedId={selectedId}
            onSelect={setSelectedId}
            keyPoints={keyPts}
            squareUnits={squareUnits}
          />
          {listCollapsed && (
            <button
              type="button"
              aria-label="Show expression list"
              onClick={() => setListCollapsed(false)}
              className="absolute left-2 top-2 h-9 w-9 flex items-center justify-center rounded-md bg-white border border-[#d6d6d6] shadow-sm text-[#333]"
            >
              <ChevronsRight className="h-5 w-5" />
            </button>
          )}
          <div className="absolute right-2 top-2 flex flex-col gap-1.5">
            {[
              { label: 'Graph settings', icon: <Wrench className="h-4 w-4" />, onClick: () => setSettingsOpen((v) => !v), active: settingsOpen },
              { label: 'Zoom in', icon: <Plus className="h-4 w-4" />, onClick: () => zoom(0.7) },
              { label: 'Zoom out', icon: <Minus className="h-4 w-4" />, onClick: () => zoom(1 / 0.7) },
              { label: 'Default view', icon: <Home className="h-4 w-4" />, onClick: () => { setSquareUnits(true); setView(HOME_VIEW); } },
            ].map((b, i) => (
              <button
                key={b.label}
                type="button"
                aria-label={b.label}
                title={b.label}
                onClick={b.onClick}
                className={`h-9 w-9 flex items-center justify-center rounded-md border shadow-sm ${i === 0 ? 'mb-1.5' : ''} ${b.active ? 'bg-[#2f6fb5] border-[#2f6fb5] text-white' : 'bg-white border-[#d6d6d6] text-[#333] hover:bg-[#f4f4f4]'}`}
              >
                {b.icon}
              </button>
            ))}
          </div>
          {settingsOpen && (
            <div className="absolute right-14 top-2 z-20 w-64 rounded-md border border-[#d6d6d6] bg-white shadow-lg p-3 space-y-3 text-[13px]">
              <div className="flex rounded-md border border-[#d6d6d6] overflow-hidden" role="radiogroup" aria-label="Angle unit">
                {(['rad', 'deg'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={angleMode === m}
                    onClick={() => setAngleMode(m)}
                    className={`flex-1 py-1.5 font-semibold ${angleMode === m ? 'bg-[#2f6fb5] text-white' : 'bg-white text-[#333]'}`}
                  >
                    {m === 'rad' ? 'Radians' : 'Degrees'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['xmin', 'xmax', 'ymin', 'ymax'] as const).map((k) => (
                  <label key={k} className="space-y-0.5">
                    <span className="block text-[11px] text-[#777]">{k.replace('min', ' min').replace('max', ' max')}</span>
                    <input
                      type="number"
                      value={Number(view[k].toPrecision(6))}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (!Number.isFinite(v)) return;
                        setSquareUnits(false);
                        setView((prev) => ({ ...prev, [k]: v }));
                      }}
                      className="w-full rounded border border-[#d6d6d6] px-2 py-1 tabular-nums"
                    />
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-[#777]">Changing the window lets x and y use different scales. Home resets it.</p>
            </div>
          )}
        </div>
      </div>

      {/* ---- Keypad drawer ---- */}
      {keypadOpen && (
        <div className="relative border-t border-[#c8c8c8] bg-[#dfe1e4] px-2 py-2" onMouseDown={(e) => e.preventDefault()}>
          {functionsOpen && (
            <div className="absolute bottom-full right-2 mb-1 z-20 grid grid-cols-6 gap-1 rounded-md border border-[#c8c8c8] bg-white p-2 shadow-lg">
              {FUNCTION_KEYS.map(([ins, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    insertText(ins);
                    setFunctionsOpen(false);
                  }}
                  className="px-2 py-1.5 rounded text-[13px] hover:bg-[#f2f6fc]"
                  style={{ fontFamily: '"Times New Roman", Times, serif' }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-3 justify-center">
            <div className="grid grid-cols-4 gap-1">
              {KEYS_LEFT.map(([ins, label]) => (
                <KeyButton key={label} onClick={() => insertText(ins)} serif>
                  {label}
                </KeyButton>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {KEYS_NUM.map(([ins, label], i) => (
                <KeyButton key={`${label}${i}`} onClick={() => insertText(ins)} light={/[0-9.]/.test(label)}>
                  {label}
                </KeyButton>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1 content-start">
              <KeyButton onClick={() => setFunctionsOpen((v) => !v)} wide>
                functions
              </KeyButton>
              <KeyButton onClick={() => moveCaret(-1)} aria-label="Move cursor left">←</KeyButton>
              <KeyButton onClick={() => moveCaret(1)} aria-label="Move cursor right">→</KeyButton>
              <KeyButton onClick={backspace} aria-label="Backspace">
                <Delete className="h-4 w-4 mx-auto" />
              </KeyButton>
              <KeyButton
                onClick={() => {
                  const t = targetInput();
                  addExpression(t?.id);
                }}
                aria-label="New expression"
                accent
              >
                <CornerDownLeft className="h-4 w-4 mx-auto" />
              </KeyButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KeyButton({
  children,
  onClick,
  serif,
  light,
  wide,
  accent,
  ...rest
}: {
  children: React.ReactNode;
  onClick: () => void;
  serif?: boolean;
  light?: boolean;
  wide?: boolean;
  accent?: boolean;
  'aria-label'?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...rest}
      className={`h-10 min-w-[2.75rem] px-2 rounded-md text-[16px] shadow-[0_1px_0_rgba(0,0,0,0.25)] active:translate-y-px ${
        wide ? 'col-span-2 text-[13px] font-semibold' : ''
      } ${accent ? 'bg-[#2f6fb5] text-white' : light ? 'bg-white text-[#222]' : 'bg-[#f4f5f6] text-[#222]'}`}
      style={serif ? { fontFamily: '"Times New Roman", Times, serif', fontStyle: 'italic' } : undefined}
    >
      {children}
    </button>
  );
}
