import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Home, Keyboard, Minus, Plus, Settings2, Table2, Trash2, X } from 'lucide-react';
import { buildModel, type ExpressionInput, type ModelItem } from '../../lib/calc/model.ts';
import { formatNumber, toFraction } from '../../lib/calc/evaluate.ts';
import {
  intersections,
  keyPoints as computeKeyPoints,
  regress,
  solveEquation,
  type RegressionKind,
} from '../../lib/calc/analysis.ts';
import { GraphCanvas, type ExtraCurve, type View } from './GraphCanvas.tsx';

const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0f172a', '#0891b2', '#db2777'];
const STORAGE_KEY = 'satly-calculator-v1';
const HOME_VIEW: View = { xmin: -10, xmax: 10, ymin: -7, ymax: 7 };

let idCounter = 0;
const newId = () => `e${Date.now().toString(36)}${(idCounter++).toString(36)}`;

interface TableRow {
  x: string;
  y: string;
}

interface SavedState {
  expressions: ExpressionInput[];
  angleMode: 'rad' | 'deg';
  table: TableRow[];
  regression: RegressionKind | 'none';
}

function loadSaved(): SavedState | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedState) : null;
  } catch {
    return null;
  }
}

const KEYPAD: Array<[string, string]> = [
  ['x', 'x'], ['y', 'y'], ['^', 'x²'], ['sqrt(', '√'], ['pi', 'π'], ['|', '|a|'],
  ['(', '('], [')', ')'], ['<=', '≤'], ['>=', '≥'], ['<', '<'], ['>', '>'],
  ['=', '='], [',', ','], ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['ln(', 'ln'],
  ['log(', 'log'], ['!', '!'], ['mean(', 'mean'], ['median(', 'med'], ['stdev(', 'σ'], ['abs(', 'abs'],
];

const fmt = (v: number) => formatNumber(Math.round(v * 1e6) / 1e6, 10);

/**
 * SatlyPrep's own graphing calculator: graph equations and inequalities, find intercepts,
 * maxima/minima and intersections, solve equations, use sliders, compute statistics and fit
 * regressions — everything a Digital SAT Math student uses a graphing calculator for.
 */
export function SatCalculator() {
  const saved = useMemo(loadSaved, []);
  const [expressions, setExpressions] = useState<ExpressionInput[]>(
    () => saved?.expressions?.length ? saved.expressions : [{ id: newId(), text: '', color: COLORS[0] }]
  );
  const [angleMode, setAngleMode] = useState<'rad' | 'deg'>(saved?.angleMode ?? 'rad');
  const [view, setView] = useState<View>(HOME_VIEW);
  const [squareUnits, setSquareUnits] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'graph' | 'table'>('graph');
  const [showKeys, setShowKeys] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [table, setTable] = useState<TableRow[]>(
    saved?.table?.length ? saved.table : Array.from({ length: 5 }, () => ({ x: '', y: '' }))
  );
  const [regression, setRegression] = useState<RegressionKind | 'none'>(saved?.regression ?? 'none');
  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const lastFocused = useRef<string | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ expressions, angleMode, table, regression } satisfies SavedState)
      );
    } catch {
      // storage unavailable
    }
  }, [expressions, angleMode, table, regression]);

  const model = useMemo(() => buildModel(expressions, angleMode), [expressions, angleMode]);
  const itemById = useMemo(() => new Map(model.items.map((i) => [i.id, i])), [model]);

  // Equation solutions (3x + 5 = 20 → x = 5)
  const solutions = useMemo(() => {
    const out = new Map<string, number[]>();
    for (const it of model.items) {
      if (it.solveFor === 'x' && it.hxy) out.set(it.id, solveEquation((x) => it.hxy!(x, 0)).slice(0, 8));
    }
    return out;
  }, [model]);

  // Key points (zeros, max/min, y-intercept, intersections) for the selected graph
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

  // Table + regression
  const tableData = useMemo(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const r of table) {
      const x = Number(r.x);
      const y = Number(r.y);
      if (r.x.trim() !== '' && r.y.trim() !== '' && Number.isFinite(x) && Number.isFinite(y)) {
        xs.push(x);
        ys.push(y);
      }
    }
    return { xs, ys };
  }, [table]);
  const regressionResult = useMemo(
    () => (regression === 'none' ? null : regress(regression, tableData.xs, tableData.ys)),
    [regression, tableData]
  );
  const extras: ExtraCurve[] = useMemo(() => {
    const list: ExtraCurve[] = [];
    if (tableData.xs.length) {
      list.push({ id: 'table-points', color: '#0f172a', points: tableData.xs.map((x, i) => [x, tableData.ys[i]]) });
    }
    if (regressionResult) list.push({ id: 'regression', color: '#ea580c', fx: regressionResult.predict });
    return list;
  }, [tableData, regressionResult]);

  const update = (id: string, patch: Partial<ExpressionInput>) =>
    setExpressions((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const addExpression = (afterId?: string, text = '') => {
    const id = newId();
    setExpressions((prev) => {
      const color = COLORS[prev.length % COLORS.length];
      const next = { id, text, color };
      if (!afterId) return [...prev, next];
      const idx = prev.findIndex((e) => e.id === afterId);
      return [...prev.slice(0, idx + 1), next, ...prev.slice(idx + 1)];
    });
    requestAnimationFrame(() => inputRefs.current.get(id)?.focus());
    return id;
  };

  const removeExpression = (id: string) => {
    setExpressions((prev) => {
      const next = prev.filter((e) => e.id !== id);
      return next.length ? next : [{ id: newId(), text: '', color: COLORS[0] }];
    });
    if (selectedId === id) setSelectedId(null);
  };

  const addSlider = (name: string) => {
    setExpressions((prev) => [
      ...prev,
      { id: newId(), text: `${name} = 1`, color: COLORS[prev.length % COLORS.length], slider: { min: -10, max: 10, step: 0.1 } },
    ]);
  };

  const insertAtCursor = (text: string) => {
    const id = lastFocused.current ?? expressions[expressions.length - 1]?.id;
    const input = id ? inputRefs.current.get(id) : undefined;
    if (!id || !input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const value = input.value.slice(0, start) + text + input.value.slice(end);
    update(id, { text: value });
    requestAnimationFrame(() => {
      input.focus();
      const pos = start + text.length;
      input.setSelectionRange(pos, pos);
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

  const renderResult = (item: ModelItem, input: ExpressionInput) => {
    if (item.kind === 'empty') return null;
    if (item.kind === 'error') {
      return (
        <div className="space-y-1">
          <p className="text-[11px] text-rose-600">{item.error}</p>
          {item.missing.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {item.missing.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => addSlider(m)}
                  className="px-2 py-0.5 rounded-md border border-blue-300 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                >
                  + slider {m}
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
        return <p className="text-[12px] font-semibold text-slate-600">{truth ? 'true' : 'false'}</p>;
      }
      const frac = toFraction(item.value);
      return (
        <p className="text-right text-[13px] font-mono text-slate-800 tabular-nums">
          = {formatNumber(item.value)}
          {frac && <span className="ml-2 text-slate-500">({frac})</span>}
        </p>
      );
    }
    if (item.kind === 'vardef' && item.isSlider && item.varName) {
      const range = input.slider ?? { min: -10, max: 10, step: 0.1 };
      const value = item.value ?? 0;
      return (
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <input
            type="number"
            aria-label={`${item.varName} slider minimum`}
            value={range.min}
            onChange={(e) => update(input.id, { slider: { ...range, min: Number(e.target.value) } })}
            className="w-12 px-1 py-0.5 rounded border border-slate-200 font-mono"
          />
          <input
            type="range"
            aria-label={`${item.varName} value`}
            min={Math.min(range.min, value)}
            max={Math.max(range.max, value)}
            step={range.step}
            value={value}
            onChange={(e) => update(input.id, { text: `${item.varName} = ${Number(e.target.value)}`, slider: range })}
            className="flex-1 accent-blue-600"
          />
          <input
            type="number"
            aria-label={`${item.varName} slider maximum`}
            value={range.max}
            onChange={(e) => update(input.id, { slider: { ...range, max: Number(e.target.value) } })}
            className="w-12 px-1 py-0.5 rounded border border-slate-200 font-mono"
          />
        </div>
      );
    }
    if (item.kind === 'vardef' && item.value !== undefined) {
      return <p className="text-right text-[13px] font-mono text-slate-800">= {formatNumber(item.value)}</p>;
    }
    const sols = solutions.get(item.id);
    if (sols) {
      return (
        <p className="text-[12px] font-mono text-slate-700">
          {sols.length === 0
            ? 'No real solution found'
            : sols.map((s) => `x = ${fmt(s)}${toFraction(s) ? ` (${toFraction(s)})` : ''}`).join('   ')}
        </p>
      );
    }
    return null;
  };

  return (
    <div className="@container flex flex-col h-full min-h-0 bg-white text-slate-900">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 border-b border-slate-200 bg-slate-50 text-xs">
        <div role="tablist" className="flex rounded-lg border border-slate-200 bg-white p-0.5">
          {(['graph', 'table'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-2.5 py-1 rounded-md font-semibold capitalize ${tab === t ? 'bg-blue-600 text-white' : 'text-slate-600'}`}
            >
              {t === 'table' ? (
                <span className="inline-flex items-center gap-1"><Table2 className="h-3 w-3" /> Table</span>
              ) : (
                'Expressions'
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setAngleMode((m) => (m === 'rad' ? 'deg' : 'rad'))}
          title="Switch between radians and degrees"
          className="px-2 py-1 rounded-md border border-slate-200 bg-white font-mono font-semibold"
        >
          {angleMode === 'rad' ? 'RAD' : 'DEG'}
        </button>
        <button
          type="button"
          aria-pressed={showKeys}
          onClick={() => setShowKeys((v) => !v)}
          title="Symbol keypad"
          className={`p-1.5 rounded-md border ${showKeys ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white'}`}
        >
          <Keyboard className="h-3.5 w-3.5" />
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => zoom(0.7)} aria-label="Zoom in" className="p-1.5 rounded-md border border-slate-200 bg-white"><Plus className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => zoom(1 / 0.7)} aria-label="Zoom out" className="p-1.5 rounded-md border border-slate-200 bg-white"><Minus className="h-3.5 w-3.5" /></button>
          <button
            type="button"
            onClick={() => {
              setSquareUnits(true);
              setView(HOME_VIEW);
            }}
            aria-label="Default view"
            className="p-1.5 rounded-md border border-slate-200 bg-white"
          >
            <Home className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={showSettings}
            onClick={() => setShowSettings((v) => !v)}
            aria-label="Graph window settings"
            className={`p-1.5 rounded-md border ${showSettings ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white'}`}
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-200 bg-white text-[11px]">
          {(['xmin', 'xmax', 'ymin', 'ymax'] as const).map((k) => (
            <label key={k} className="inline-flex items-center gap-1 font-mono">
              {k}
              <input
                type="number"
                value={Number(view[k].toPrecision(6))}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isFinite(v)) return;
                  setSquareUnits(false);
                  setView((prev) => ({ ...prev, [k]: v }));
                }}
                className="w-20 px-1.5 py-0.5 rounded border border-slate-200"
              />
            </label>
          ))}
          <span className="text-slate-500">Editing the window lets x and y use different scales.</span>
          <button type="button" onClick={() => setShowSettings(false)} aria-label="Close settings" className="ml-auto p-1"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col @[620px]:flex-row">
        {/* Left: expressions or table */}
        <div className="flex flex-col min-h-0 max-h-[45%] @[620px]:max-h-none @[620px]:w-[300px] @[620px]:shrink-0 border-b @[620px]:border-b-0 @[620px]:border-r border-slate-200">
          {tab === 'graph' ? (
            <ol className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {expressions.map((input, idx) => {
                const item = itemById.get(input.id);
                const graphable =
                  item && ['explicit-y', 'explicit-x', 'ineq-y', 'relation', 'points', 'funcdef'].includes(item.kind);
                return (
                  <li
                    key={input.id}
                    className={`px-2 py-1.5 ${selectedId === input.id ? 'bg-blue-50/70' : ''}`}
                    onClick={() => setSelectedId(input.id)}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 text-[10px] text-slate-400 tabular-nums">{idx + 1}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          update(input.id, { hidden: !input.hidden });
                        }}
                        aria-label={input.hidden ? 'Show graph' : 'Hide graph'}
                        title={input.hidden ? 'Show graph' : 'Hide graph'}
                        className="shrink-0 h-5 w-5 rounded-full border-2 flex items-center justify-center"
                        style={{
                          borderColor: input.color,
                          background: graphable && !input.hidden ? input.color : 'transparent',
                          opacity: graphable ? 1 : 0.35,
                        }}
                      >
                        {graphable && (input.hidden ? <EyeOff className="h-2.5 w-2.5" style={{ color: input.color }} /> : <Eye className="h-2.5 w-2.5 text-white" />)}
                      </button>
                      <input
                        ref={(el) => {
                          if (el) inputRefs.current.set(input.id, el);
                          else inputRefs.current.delete(input.id);
                        }}
                        value={input.text}
                        spellCheck={false}
                        autoComplete="off"
                        aria-label={`Expression ${idx + 1}`}
                        placeholder={idx === 0 ? 'Type e.g. y = 2x + 1' : ''}
                        onFocus={() => {
                          lastFocused.current = input.id;
                          setSelectedId(input.id);
                        }}
                        onChange={(e) => update(input.id, { text: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addExpression(input.id);
                          } else if (e.key === 'Backspace' && input.text === '' && expressions.length > 1) {
                            e.preventDefault();
                            const prevId = expressions[idx - 1]?.id;
                            removeExpression(input.id);
                            if (prevId) requestAnimationFrame(() => inputRefs.current.get(prevId)?.focus());
                          }
                        }}
                        className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-transparent hover:border-slate-200 focus:border-blue-400 focus:outline-none font-mono text-[14px] bg-transparent"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeExpression(input.id);
                        }}
                        aria-label={`Delete expression ${idx + 1}`}
                        className="shrink-0 p-1 rounded text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {item && <div className="pl-11 pr-1 pt-0.5">{renderResult(item, input)}</div>}
                  </li>
                );
              })}
              <li className="px-2 py-2">
                <button
                  type="button"
                  onClick={() => addExpression()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" /> Add expression
                </button>
              </li>
              {selectedId && keyPts.length > 0 && (
                <li className="px-3 py-2 text-[11px] text-slate-500">
                  Gray dots on the graph are zeros, max/min, the y-intercept and intersections. Click one to
                  see its coordinates; click a curve to trace it.
                </li>
              )}
            </ol>
          ) : (
            <div className="flex-1 overflow-y-auto p-2 space-y-2 text-xs">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-slate-500">
                    <th className="font-semibold text-left px-1">x</th>
                    <th className="font-semibold text-left px-1">y</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {table.map((row, i) => (
                    <tr key={i}>
                      {(['x', 'y'] as const).map((col) => (
                        <td key={col} className="px-1 py-0.5">
                          <input
                            inputMode="decimal"
                            aria-label={`Row ${i + 1} ${col}`}
                            value={row[col]}
                            onChange={(e) => setTable((t) => t.map((r, j) => (j === i ? { ...r, [col]: e.target.value } : r)))}
                            className="w-full px-1.5 py-1 rounded border border-slate-200 font-mono"
                          />
                        </td>
                      ))}
                      <td>
                        <button type="button" aria-label={`Delete row ${i + 1}`} onClick={() => setTable((t) => t.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-600">
                          <X className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" onClick={() => setTable((t) => [...t, { x: '', y: '' }])} className="inline-flex items-center gap-1 font-semibold text-blue-700">
                <Plus className="h-3.5 w-3.5" /> Add row
              </button>
              <label className="block space-y-1 pt-2">
                <span className="font-semibold text-slate-600">Line of best fit</span>
                <select
                  value={regression}
                  onChange={(e) => setRegression(e.target.value as RegressionKind | 'none')}
                  className="w-full px-2 py-1.5 rounded border border-slate-200 bg-white"
                >
                  <option value="none">None</option>
                  <option value="linear">Linear (y = mx + b)</option>
                  <option value="quadratic">Quadratic (y = ax² + bx + c)</option>
                  <option value="exponential">Exponential (y = a·bˣ)</option>
                </select>
              </label>
              {regression !== 'none' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono space-y-0.5">
                  {regressionResult ? (
                    <>
                      <div className="text-slate-900">{regressionResult.equation}</div>
                      {Object.entries(regressionResult.params).map(([k, v]) => (
                        <div key={k} className="text-slate-600">{k} = {fmt(v)}</div>
                      ))}
                      <div className="text-slate-600">r² = {fmt(regressionResult.r2)}</div>
                    </>
                  ) : (
                    <div className="text-slate-500 font-sans">
                      Enter at least {regression === 'quadratic' ? 3 : 2} points
                      {regression === 'exponential' ? ' (y values must be positive)' : ''}.
                    </div>
                  )}
                </div>
              )}
              {tableData.xs.length > 0 && (
                <div className="text-slate-500 font-mono">
                  mean x = {fmt(tableData.xs.reduce((a, b) => a + b, 0) / tableData.xs.length)} · mean y ={' '}
                  {fmt(tableData.ys.reduce((a, b) => a + b, 0) / tableData.ys.length)}
                </div>
              )}
            </div>
          )}

          {showKeys && (
            <div className="grid grid-cols-6 gap-1 p-1.5 border-t border-slate-200 bg-slate-50">
              {KEYPAD.map(([ins, label]) => (
                <button
                  key={label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertAtCursor(ins)}
                  className="py-1.5 rounded-md bg-white border border-slate-200 text-[12px] font-mono hover:bg-blue-50"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: graph */}
        <div className="flex-1 min-h-[200px] min-w-0">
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
        </div>
      </div>
    </div>
  );
}
