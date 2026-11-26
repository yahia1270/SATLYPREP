import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModelItem } from '../../lib/calc/model.ts';
import type { KeyPoint } from '../../lib/calc/analysis.ts';
import { formatNumber } from '../../lib/calc/evaluate.ts';
import { curvesFrom, intersectionKeys, snapValue, type Curve, type Intersection } from '../../lib/calc/intersect.ts';
import { intersectionAnchor, nearestOnCurve, roundedCurvePoint, specialPointsOn, type PointAnchor, type Probe } from '../../lib/calc/points.ts';

export interface View {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export interface ExtraCurve {
  id: string;
  color: string;
  fx?: (x: number) => number;
  points?: Array<[number, number]>;
}

interface Props {
  items: ModelItem[];
  extras: ExtraCurve[];
  view: View;
  onViewChange: (v: View) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  keyPoints: Array<KeyPoint & { color: string }>;
  /** Automatically detected intersections of the plotted graphs (graph coordinates). */
  intersections?: Intersection[];
  /** Click on a graph: make a real point expression (exact intersection / special point / on-curve). */
  onCreatePoint?: (spec: { anchor?: PointAnchor; x: number; y: number }) => unknown;
  /** Dragging a point row: world position of the pointer and world units per pixel. */
  onDragPoint?: (id: string, wx: number, wy: number, ux: number, uy: number) => void;
  /** The Label option of the selected point. */
  onToggleLabel?: (id: string) => void;
  showGrid?: boolean;
  showNumbers?: boolean;
  minorGrid?: boolean;
  polar?: boolean;
  arrows?: boolean;
  showXAxis?: boolean;
  showYAxis?: boolean;
  xStep?: number;
  yStep?: number;
  xLabel?: string;
  yLabel?: string;
  xScale?: 'linear' | 'log';
  yScale?: 'linear' | 'log';
  lockViewport?: boolean;
  /** Keep 1 unit the same length on both axes (circles look round) as the panel resizes. */
  squareUnits?: boolean;
}

const NO_INTERSECTIONS: Intersection[] = [];
/** Label text: exact for integers and short decimals, otherwise 6 significant digits. */
const fmtCoord = (v: number) => formatNumber(v, 6);
/** Screen-reader text keeps more precision. */
const fmtCoordLong = (v: number) => formatNumber(v, 10);

const fmt4 = (v: number) => formatNumber(Math.round(v * 10000) / 10000, 8);

/** "Nice" grid step (1, 2 or 5 × 10^n) so roughly `target` lines fit across `range`. */
function withAlphaCss(hex: string, a: number): string {
  const [r, g, b] = withAlpha(hex, a);
  return `rgba(${r},${g},${b},${a})`;
}

function niceStep(range: number, target: number): number {
  const raw = range / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}

function withAlpha(hex: string, alpha: number): [number, number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), Math.round(alpha * 255)];
}

type Box = [number, number, number, number];
const boxHit = (r: Box, q: Box) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1];
const MATH_FONT_FAMILY = '"STIX Two Text", "Times New Roman", Times, serif';
const TIP_FONT = `16px ${MATH_FONT_FAMILY}`;
const LABEL_FONT = `15px ${MATH_FONT_FAMILY}`;
/** "(4.38, 1.62)": exact for integers and short decimals, otherwise 6 significant digits. */
const coordText = (x: number, y: number) => `(${fmtCoord(x)}, ${fmtCoord(y)})`;

function boxSize(ctx: CanvasRenderingContext2D, text: string, withIcon: boolean): { w: number; h: number } {
  ctx.font = TIP_FONT;
  return { w: ctx.measureText(text).width + 16 + (withIcon ? 22 : 0), h: 30 };
}

/** The white coordinate tooltip. Returns the icon's hit rectangle (or a zero box when no icon). */
function drawCoordBox(
  ctx: CanvasRenderingContext2D,
  r: Box,
  text: string,
  o: { selected: boolean; color: string; icon: 'import' | 'label' | null; checked?: boolean }
): Box {
  const [x0, y0, x1, y1] = r;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 1;
  ctx.beginPath();
  ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 5);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 5);
  ctx.lineWidth = o.selected ? 1.5 : 1;
  ctx.strokeStyle = o.selected ? o.color : '#cfcfcf';
  ctx.stroke();
  ctx.font = TIP_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1a1a1a';
  ctx.fillText(text, x0 + 8, (y0 + y1) / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  if (!o.icon) return [0, 0, 0, 0];
  const ix = x1 - 22, iy = (y0 + y1) / 2 - 7;
  if (o.icon === 'import') {
    // Desmos "edit / import as equation" box with pencil entering top-right
    ctx.fillStyle = '#8b8b8b';
    ctx.beginPath();
    ctx.roundRect(ix, iy + 1.5, 12.5, 12.5, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ix + 2.5, iy + 5.8); ctx.lineTo(ix + 7.2, iy + 5.8);
    ctx.moveTo(ix + 2.5, iy + 8.8); ctx.lineTo(ix + 7.2, iy + 8.8);
    ctx.moveTo(ix + 2.5, iy + 11.4); ctx.lineTo(ix + 9.2, iy + 11.4);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ix + 14.5, iy - 0.5); ctx.lineTo(ix + 7.5, iy + 6.5);
    ctx.stroke();
    ctx.strokeStyle = '#8b8b8b';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(ix + 14.5, iy - 0.5); ctx.lineTo(ix + 7.5, iy + 6.5);
    ctx.stroke();
    ctx.lineCap = 'butt';
    return [ix - 4, iy - 4, ix + 18, iy + 18];
  }
  // small square glyph at the right: "label" toggle (selected point row)
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#7a7a7a';
  ctx.beginPath();
  ctx.roundRect(ix, iy, 14, 14, 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ix + 3.5, iy + 5); ctx.lineTo(ix + 10.5, iy + 5);
  ctx.moveTo(ix + 3.5, iy + 9); ctx.lineTo(ix + 8.5, iy + 9);
  ctx.stroke();
  return [ix - 3, iy - 3, ix + 17, iy + 17];
}

export function GraphCanvas({
  items,
  extras,
  view,
  onViewChange,
  selectedId,
  onSelect,
  keyPoints,
  intersections = NO_INTERSECTIONS,
  onCreatePoint,
  onDragPoint,
  onToggleLabel,
  squareUnits = true,
  showGrid = true,
  showNumbers = true,
  minorGrid = true,
  polar = false,
  arrows = false,
  showXAxis = true,
  showYAxis = true,
  xStep,
  yStep,
  xLabel = '',
  yLabel = '',
  xScale = 'linear',
  yScale = 'linear',
  lockViewport = false,
}: Props) {
  type PinnedPoi = { x: number; y: number; curveId: string; anchor?: PointAnchor };
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 400, h: 300 });
  // Active trace readout along a curve (shown ONLY while holding click / dragging along a curve).
  const [trace, setTrace] = useState<Probe | null>(null);
  // Clicked intersection / key-point dots on the currently selected curve (multiple can stay visible).
  const [pinnedPois, setPinnedPois] = useState<PinnedPoi[]>([]);
  // Hovered intersection / key-point dot on the currently selected curve.
  const [hoverPoi, setHoverPoi] = useState<PinnedPoi | null>(null);
  const [hoverInteractive, setHoverInteractive] = useState(false);
  const hoverRef = useRef<HTMLCanvasElement | null>(null);
  const tipIconRef = useRef<{ id: string; rect: [number, number, number, number] } | null>(null);
  const poiIconRefs = useRef<Array<{ poi: PinnedPoi; rect: Box }>>([]);
  const pointDrag = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const specialsCache = useRef(new WeakMap<Curve, { view: View; pts: Array<{ x: number; y: number }> }>());
  const touchRef = useRef(false);
  const selectedPoint = items.find((it) => it.id === selectedId && it.kind === 'points' && it.pointRow && !it.unresolved && it.points?.length === 1);
  const selectedPointText = selectedPoint?.points ? `(${fmtCoordLong(selectedPoint.points[0][0])}, ${fmtCoordLong(selectedPoint.points[0][1])})` : '';
  const isectKeys = useMemo(() => intersectionKeys(intersections), [intersections]);
  /** Every plotted graph as a curve (hidden ones are skipped): what the pointer can land on. */
  const curves = useMemo(() => curvesFrom(items, extras), [items, extras]);
  const selectedCurve = useMemo(
    () => (selectedId ? curves.find((c) => c.id === selectedId || c.id === `${selectedId}-fit`) ?? null : null),
    [curves, selectedId]
  );
  const curveRowId = (curveId: string) => (curveId.endsWith('-fit') ? curveId.slice(0, -4) : curveId);

  useEffect(() => {
    setPinnedPois((cur) => (selectedCurve ? cur.filter((p) => p.curveId === selectedCurve.id) : []));
    setHoverPoi((cur) => (cur && selectedCurve && cur.curveId === selectedCurve.id ? cur : null));
  }, [selectedCurve]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(50, Math.floor(r.width)), h: Math.max(50, Math.floor(r.height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);


  // Equal scale on both axes: adjust the y-range around its center to match the x scale.
  useEffect(() => {
    if (!squareUnits || xScale === 'log' || yScale === 'log' || size.w < 60 || size.h < 60) return;
    const unitsPerPx = (view.xmax - view.xmin) / size.w;
    const wantYr = unitsPerPx * size.h;
    const yr = view.ymax - view.ymin;
    if (Math.abs(yr - wantYr) / wantYr > 0.01) {
      const cy = (view.ymax + view.ymin) / 2;
      onViewChange({ ...view, ymin: cy - wantYr / 2, ymax: cy + wantYr / 2 });
    }
  }, [size, view, squareUnits, xScale, yScale, onViewChange]);

  // Wheel zoom needs a non-passive native listener so the page doesn't scroll.
  const wheelState = useRef({ view, size, onViewChange, lockViewport, xScale, yScale });
  wheelState.current = { view, size, onViewChange, lockViewport, xScale, yScale };
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view: v, size: sz, onViewChange: change, lockViewport: locked, xScale: xsMode, yScale: ysMode } = wheelState.current;
      if (locked) return;
      const r = canvas.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const factor = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0018);
      let nextXmin: number, nextXmax: number, nextYmin: number, nextYmax: number;
      if (xsMode === 'log') {
        const l0 = Math.log10(Math.max(1e-9, v.xmin));
        const l1 = Math.log10(Math.max(10 ** l0 * 1.1, v.xmax));
        const lw = l0 + (px / sz.w) * (l1 - l0);
        nextXmin = 10 ** (lw - (lw - l0) * factor);
        nextXmax = 10 ** (lw + (l1 - lw) * factor);
      } else {
        const wx = v.xmin + (px / sz.w) * (v.xmax - v.xmin);
        nextXmin = wx - (wx - v.xmin) * factor;
        nextXmax = wx + (v.xmax - wx) * factor;
      }
      if (ysMode === 'log') {
        const l0 = Math.log10(Math.max(1e-9, v.ymin));
        const l1 = Math.log10(Math.max(10 ** l0 * 1.1, v.ymax));
        const lw = l1 - (py / sz.h) * (l1 - l0);
        nextYmin = 10 ** (lw - (lw - l0) * factor);
        nextYmax = 10 ** (lw + (l1 - lw) * factor);
      } else {
        const wy = v.ymax - (py / sz.h) * (v.ymax - v.ymin);
        nextYmin = wy - (wy - v.ymin) * factor;
        nextYmax = wy + (v.ymax - wy) * factor;
      }
      change({ xmin: nextXmin, xmax: nextXmax, ymin: nextYmin, ymax: nextYmax });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const xLog = xScale === 'log';
  const yLog = yScale === 'log';
  const lxMin = xLog ? Math.log10(Math.max(1e-9, view.xmin)) : 0;
  const lxMax = xLog ? Math.log10(Math.max(10 ** lxMin * 1.1, view.xmax)) : 1;
  const lyMin = yLog ? Math.log10(Math.max(1e-9, view.ymin)) : 0;
  const lyMax = yLog ? Math.log10(Math.max(10 ** lyMin * 1.1, view.ymax)) : 1;

  const toPx = useCallback(
    (x: number, y: number): [number, number] => [
      xLog
        ? x <= 0
          ? -1e5
          : ((Math.log10(x) - lxMin) / (lxMax - lxMin)) * size.w
        : ((x - view.xmin) / (view.xmax - view.xmin)) * size.w,
      yLog
        ? y <= 0
          ? 1e5
          : ((lyMax - Math.log10(y)) / (lyMax - lyMin)) * size.h
        : ((view.ymax - y) / (view.ymax - view.ymin)) * size.h,
    ],
    [size, view, xLog, yLog, lxMin, lxMax, lyMin, lyMax]
  );
  const toWorld = useCallback(
    (px: number, py: number): [number, number] => [
      xLog ? 10 ** (lxMin + (px / size.w) * (lxMax - lxMin)) : view.xmin + (px / size.w) * (view.xmax - view.xmin),
      yLog ? 10 ** (lyMax - (py / size.h) * (lyMax - lyMin)) : view.ymax - (py / size.h) * (view.ymax - view.ymin),
    ],
    [size, view, xLog, yLog, lxMin, lxMax, lyMin, lyMax]
  );

  // ---- drawing ---------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { w, h } = size;
    const xr = view.xmax - view.xmin;
    const yr = view.ymax - view.ymin;
    const X = (x: number) =>
      xLog ? (x <= 0 ? -1e5 : ((Math.log10(x) - lxMin) / (lxMax - lxMin)) * w) : ((x - view.xmin) / xr) * w;
    const Y = (y: number) =>
      yLog ? (y <= 0 ? 1e5 : ((lyMax - Math.log10(y)) / (lyMax - lyMin)) * h) : ((view.ymax - y) / yr) * h;
    const invX = (px: number) => (xLog ? 10 ** (lxMin + (px / w) * (lxMax - lxMin)) : view.xmin + (px / w) * xr);
    const invY = (py: number) => (yLog ? 10 ** (lyMax - (py / h) * (lyMax - lyMin)) : view.ymax - (py / h) * yr);
    const clampPx = (v: number) => Math.max(-1e5, Math.min(1e5, v));

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // grid
    const xs = xStep && xStep > 0 && xr / xStep < 200 ? xStep : niceStep(xr, Math.max(4, w / 90));
    const ys = yStep && yStep > 0 && yr / yStep < 200 ? yStep : niceStep(yr, Math.max(4, h / 90));
    const drawGrid = (step: number, ystep: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (xLog) {
        const k0 = Math.floor(lxMin);
        const k1 = Math.ceil(lxMax);
        const isMinor = step < xs;
        for (let k = k0; k <= k1; k++) {
          const base = 10 ** k;
          if (!isMinor) {
            const px = Math.round(X(base)) + 0.5;
            if (px >= 0 && px <= w) { ctx.moveTo(px, 0); ctx.lineTo(px, h); }
          } else {
            for (let m = 2; m <= 9; m++) {
              const px = Math.round(X(m * base)) + 0.5;
              if (px >= 0 && px <= w) { ctx.moveTo(px, 0); ctx.lineTo(px, h); }
            }
          }
        }
      } else {
        for (let gx = Math.ceil(view.xmin / step) * step; gx <= view.xmax; gx += step) {
          const px = Math.round(X(gx)) + 0.5;
          ctx.moveTo(px, 0);
          ctx.lineTo(px, h);
        }
      }
      if (yLog) {
        const k0 = Math.floor(lyMin);
        const k1 = Math.ceil(lyMax);
        const isMinor = ystep < ys;
        for (let k = k0; k <= k1; k++) {
          const base = 10 ** k;
          if (!isMinor) {
            const py = Math.round(Y(base)) + 0.5;
            if (py >= 0 && py <= h) { ctx.moveTo(0, py); ctx.lineTo(w, py); }
          } else {
            for (let m = 2; m <= 9; m++) {
              const py = Math.round(Y(m * base)) + 0.5;
              if (py >= 0 && py <= h) { ctx.moveTo(0, py); ctx.lineTo(w, py); }
            }
          }
        }
      } else {
        for (let gy = Math.ceil(view.ymin / ystep) * ystep; gy <= view.ymax; gy += ystep) {
          const py = Math.round(Y(gy)) + 0.5;
          ctx.moveTo(0, py);
          ctx.lineTo(w, py);
        }
      }
      ctx.stroke();
    };
    if (showGrid && polar) {
      const cx = X(0);
      const cy = Y(0);
      const unitPx = w / xr;
      const maxR = Math.hypot(Math.max(Math.abs(cx), Math.abs(w - cx)), Math.max(Math.abs(cy), Math.abs(h - cy)));
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#c8c8c8';
      ctx.beginPath();
      for (let r = xs; r * unitPx < maxR; r += xs) {
        ctx.moveTo(cx + r * unitPx, cy);
        ctx.arc(cx, cy, r * unitPx, 0, Math.PI * 2);
      }
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI) / 12;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * maxR, cy - Math.sin(a) * maxR);
      }
      ctx.stroke();
    } else if (showGrid) {
      if (minorGrid) drawGrid(xs / 5, ys / 5, '#ebebeb');
      drawGrid(xs, ys, '#c8c8c8');
    }

    // axes
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const ax = xLog ? -1 : X(0);
    const ay = yLog ? h + 1 : Y(0);
    if (showYAxis && ax >= 0 && ax <= w) {
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax, h);
    }
    if (showXAxis && ay >= 0 && ay <= h) {
      ctx.moveTo(0, ay);
      ctx.lineTo(w, ay);
    }
    ctx.stroke();
    if (arrows) {
      ctx.fillStyle = '#000000';
      const tri = (x: number, y: number, dx: number, dy: number) => {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - dx * 9 - dy * 4, y - dy * 9 + dx * 4);
        ctx.lineTo(x - dx * 9 + dy * 4, y - dy * 9 - dx * 4);
        ctx.fill();
      };
      if (showXAxis && ay >= 0 && ay <= h) {
        tri(w - 1, ay, 1, 0);
        tri(1, ay, -1, 0);
      }
      if (showYAxis && ax >= 0 && ax <= w) {
        tri(ax, 1, 0, -1);
        tri(ax, h - 1, 0, 1);
      }
    }

    // axis numbers
    ctx.font = '13px Arial, "DM Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.lineJoin = 'round';
    /** Text with a white halo so it stays readable over grid lines and curves. */
    const haloText = (t: string, x: number, y: number) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeText(t, x, y);
      ctx.fillStyle = '#000000';
      ctx.fillText(t, x, y);
    };
    const labelY = yLog ? h - 6 : Math.min(h - 4, Math.max(12, ay + 13));
    ctx.textAlign = 'center';
    if (xLog) {
      for (let k = Math.floor(lxMin); showNumbers && k <= Math.ceil(lxMax); k++) {
        const val = 10 ** k;
        const t = formatNumber(val, 6);
        const tx = X(val);
        const tw = ctx.measureText(t).width;
        if (tx - tw / 2 < 2 || tx + tw / 2 > w - 2) continue;
        haloText(t, tx, labelY);
      }
    } else {
      for (let gx = Math.ceil(view.xmin / xs) * xs; showNumbers && gx <= view.xmax; gx += xs) {
        if (Math.abs(gx) < xs / 2) continue;
        const t = formatNumber(Number(gx.toPrecision(10)), 6);
        const tx = X(gx);
        const tw = ctx.measureText(t).width;
        if (tx - tw / 2 < 2 || tx + tw / 2 > w - 2) continue; // would be cut off at the edge
        haloText(t, tx, labelY);
      }
    }
    ctx.textAlign = 'right';
    const labelX = xLog ? 36 : Math.min(w - 4, Math.max(28, ax - 4));
    if (yLog) {
      for (let k = Math.floor(lyMin); showNumbers && k <= Math.ceil(lyMax); k++) {
        const val = 10 ** k;
        const t = formatNumber(val, 6);
        const ty = Y(val) + 4;
        if (ty - 10 < 2 || ty > h - 2) continue;
        haloText(t, labelX, ty);
      }
    } else {
      for (let gy = Math.ceil(view.ymin / ys) * ys; showNumbers && gy <= view.ymax; gy += ys) {
        if (Math.abs(gy) < ys / 2) continue;
        const t = formatNumber(Number(gy.toPrecision(10)), 6);
        const ty = Y(gy) + 4;
        if (ty - 10 < 2 || ty > h - 2) continue;
        haloText(t, labelX, ty);
      }
    }
    if (showNumbers && !xLog && !yLog && ax >= 0 && ax <= w && ay >= 0 && ay <= h) {
      ctx.textAlign = 'right';
      haloText('0', ax - 4, ay + 13);
    }

    // custom axis labels
    if (showXAxis && xLabel.trim()) {
      ctx.save();
      ctx.font = 'italic 16px "STIX Two Text", "Times New Roman", Times, serif';
      ctx.textAlign = 'right';
      const xlY = yLog ? h - 20 : ay >= 0 && ay <= h ? Math.min(h - 6, ay + 16) : h - 8;
      haloText(xLabel.trim(), w - 10, xlY);
      ctx.restore();
    }
    if (showYAxis && yLabel.trim()) {
      ctx.save();
      ctx.font = 'italic 16px "STIX Two Text", "Times New Roman", Times, serif';
      ctx.textAlign = 'left';
      const ylX = xLog ? 10 : ax >= 0 && ax <= w ? Math.min(w - 24, Math.max(8, ax + 8)) : 10;
      haloText(yLabel.trim(), ylX, 18);
      ctx.restore();
    }

    const visible = items.filter((it) => !it.hidden);

    // implicit relations and inequality shading (sampled on a coarse grid, scaled up)
    const CELL = 4;
    const cols = Math.ceil(w / CELL) + 1;
    const rows = Math.ceil(h / CELL) + 1;
    for (const it of visible) {
      if (it.kind !== 'relation' || !it.hxy) continue;
      const H = new Float64Array(cols * rows);
      for (let j = 0; j < rows; j++) {
        const wy = invY(j * CELL);
        for (let i = 0; i < cols; i++) {
          H[j * cols + i] = it.hxy(invX(i * CELL), wy);
        }
      }
      if (it.op && it.op !== '=') {
        const want = it.op === '<' || it.op === '<=' ? -1 : 1;
        const off = document.createElement('canvas');
        off.width = cols;
        off.height = rows;
        const octx = off.getContext('2d')!;
        const img = octx.createImageData(cols, rows);
        const [r, g, b, a] = withAlpha(it.color, 0.22);
        for (let k = 0; k < cols * rows; k++) {
          const v = H[k];
          if (Number.isFinite(v) && Math.sign(v) === want) {
            img.data[k * 4] = r;
            img.data[k * 4 + 1] = g;
            img.data[k * 4 + 2] = b;
            img.data[k * 4 + 3] = a;
          }
        }
        octx.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(off, 0, 0, cols * CELL, rows * CELL);
      }
      // contour H = 0 (marching squares)
      ctx.strokeStyle = it.color;
      ctx.lineWidth = selectedId === it.id ? 4.25 : 3.75;
      ctx.setLineDash(it.strict ? [7, 5] : []);
      ctx.beginPath();
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const a0 = H[j * cols + i];
          const b0 = H[j * cols + i + 1];
          const c0 = H[(j + 1) * cols + i + 1];
          const d0 = H[(j + 1) * cols + i];
          if (![a0, b0, c0, d0].every(Number.isFinite)) continue;
          const idx = (a0 > 0 ? 8 : 0) | (b0 > 0 ? 4 : 0) | (c0 > 0 ? 2 : 0) | (d0 > 0 ? 1 : 0);
          if (idx === 0 || idx === 15) continue;
          // skip discontinuities (e.g. tan): a real zero crossing has small values nearby
          const mx = Math.max(Math.abs(a0), Math.abs(b0), Math.abs(c0), Math.abs(d0));
          const cx = invX((i + 0.5) * CELL);
          const cy = invY((j + 0.5) * CELL);
          const center = it.hxy(cx, cy);
          if (Math.abs(center) > mx * 1.5) continue;
          const x0 = i * CELL;
          const y0 = j * CELL;
          const lerp = (p: number, q: number) => (p === q ? 0.5 : p / (p - q));
          const top: [number, number] = [x0 + lerp(a0, b0) * CELL, y0];
          const right: [number, number] = [x0 + CELL, y0 + lerp(b0, c0) * CELL];
          const bottom: [number, number] = [x0 + lerp(d0, c0) * CELL, y0 + CELL];
          const left: [number, number] = [x0, y0 + lerp(a0, d0) * CELL];
          const seg = (p: [number, number], q: [number, number]) => {
            ctx.moveTo(p[0], p[1]);
            ctx.lineTo(q[0], q[1]);
          };
          switch (idx) {
            case 1: case 14: seg(left, bottom); break;
            case 2: case 13: seg(bottom, right); break;
            case 3: case 12: seg(left, right); break;
            case 4: case 11: seg(top, right); break;
            case 6: case 9: seg(top, bottom); break;
            case 7: case 8: seg(left, top); break;
            case 5:
              if (center > 0) { seg(left, top); seg(bottom, right); } else { seg(top, right); seg(left, bottom); }
              break;
            case 10:
              if (center > 0) { seg(top, right); seg(left, bottom); } else { seg(left, top); seg(bottom, right); }
              break;
          }
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // explicit y = f(x), shaded inequalities, extras (regression curves)
    const plotFx = (f: (x: number) => number, color: string, width: number, dashed = false, shade?: 'above' | 'below') => {
      const pts: Array<[number, number] | null> = [];
      let prev: number | null = null;
      for (let px = 0; px <= w; px += 1) {
        const wx = invX(px);
        const v = f(wx);
        if (!Number.isFinite(v) || (yLog && v <= 0)) {
          pts.push(null);
          prev = null;
          continue;
        }
        const py = Y(v);
        if (prev !== null && Math.abs(py - prev) > h / 3) {
          // possible asymptote: is the midpoint between the two values?
          const mid = f(invX(px - 0.5));
          const my = Y(mid);
          if (!Number.isFinite(mid) || (yLog && mid <= 0) || my < Math.min(py, prev) - 2 || my > Math.max(py, prev) + 2) pts.push(null);
        }
        pts.push([px, clampPx(py)]);
        prev = py;
      }
      if (shade) {
        ctx.fillStyle = `${color}38`;
        let run: Array<[number, number]> = [];
        const flush = () => {
          if (run.length > 1) {
            ctx.beginPath();
            ctx.moveTo(run[0][0], shade === 'above' ? 0 : h);
            for (const [qx, qy] of run) ctx.lineTo(qx, qy);
            ctx.lineTo(run[run.length - 1][0], shade === 'above' ? 0 : h);
            ctx.closePath();
            ctx.fill();
          }
          run = [];
        };
        for (const p of pts) (p ? run.push(p) : flush());
        flush();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed ? [7, 5] : []);
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        if (!p) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
        pen = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    const plotFy = (f: (y: number) => number, color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let pen = false;
      let prev: number | null = null;
      for (let py = 0; py <= h; py += 1) {
        const v = f(invY(py));
        if (!Number.isFinite(v) || (xLog && v <= 0)) {
          pen = false;
          prev = null;
          continue;
        }
        const px = clampPx(X(v));
        if (prev !== null && Math.abs(px - prev) > w / 3) pen = false;
        if (pen) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
        pen = true;
        prev = px;
      }
      ctx.stroke();
    };

    for (const it of visible) {
      const width = selectedId === it.id ? 4.25 : 3.75;
      if ((it.kind === 'explicit-y' || it.kind === 'funcdef' || it.kind === 'fit') && it.fx) plotFx(it.fx, it.color, width);
      if (it.kind === 'ineq-y' && it.fx) plotFx(it.fx, it.color, width, it.strict, it.shade);
      if (it.kind === 'explicit-x' && it.fy) plotFy(it.fy, it.color, width);
    }
    for (const e of extras) if (e.fx) plotFx(e.fx, e.color, 3.75);

    // polygons and data plots
    for (const it of visible) {
      if (it.kind === 'polygon' && it.polygon) {
        ctx.beginPath();
        it.polygon.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
        ctx.closePath();
        const [r, g, b] = withAlpha(it.color, 0.4);
        ctx.fillStyle = `rgba(${r},${g},${b},0.4)`;
        ctx.fill();
        ctx.strokeStyle = it.color;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (it.kind === 'plot' && it.plot && it.plot.values.length) {
        const v = [...it.plot.values].sort((a, b) => a - b);
        const q = (p: number) => {
          const pos = p * (v.length - 1);
          const lo = Math.floor(pos);
          return v[lo] + (pos - lo) * ((v[Math.min(lo + 1, v.length - 1)] ?? v[lo]) - v[lo]);
        };
        ctx.strokeStyle = it.color;
        ctx.fillStyle = it.color;
        ctx.lineWidth = 2;
        if (it.plot.type === 'boxplot') {
          const base = Y(0) - 16;
          const top = base - 28;
          const mid = (base + top) / 2;
          ctx.beginPath();
          ctx.moveTo(X(v[0]), mid); ctx.lineTo(X(q(0.25)), mid);
          ctx.moveTo(X(q(0.75)), mid); ctx.lineTo(X(v[v.length - 1]), mid);
          ctx.moveTo(X(v[0]), base - 6); ctx.lineTo(X(v[0]), top + 6);
          ctx.moveTo(X(v[v.length - 1]), base - 6); ctx.lineTo(X(v[v.length - 1]), top + 6);
          ctx.stroke();
          ctx.fillStyle = withAlphaCss(it.color, 0.2);
          ctx.fillRect(X(q(0.25)), top, X(q(0.75)) - X(q(0.25)), base - top);
          ctx.strokeRect(X(q(0.25)), top, X(q(0.75)) - X(q(0.25)), base - top);
          ctx.beginPath();
          ctx.moveTo(X(q(0.5)), top); ctx.lineTo(X(q(0.5)), base);
          ctx.stroke();
        } else if (it.plot.type === 'dotplot') {
          const counts = new Map<number, number>();
          for (const x of v) {
            const key = Math.round(x * 1e6) / 1e6;
            const c = counts.get(key) ?? 0;
            counts.set(key, c + 1);
            ctx.beginPath();
            ctx.arc(X(key), Y(0) - 8 - c * 13, 5.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          const lo = v[0], hi = v[v.length - 1];
          const bins = Math.max(1, Math.ceil(1 + Math.log2(v.length)));
          const bw = hi === lo ? 1 : (hi - lo) / bins;
          const counts = new Array(bins).fill(0);
          for (const x of v) counts[Math.min(bins - 1, Math.floor((x - lo) / bw))]++;
          ctx.fillStyle = withAlphaCss(it.color, 0.4);
          counts.forEach((c, i) => {
            const x0 = X(lo + i * bw), x1 = X(lo + (i + 1) * bw);
            ctx.fillRect(x0, Y(c), x1 - x0, Y(0) - Y(c));
            ctx.strokeRect(x0, Y(c), x1 - x0, Y(0) - Y(c));
          });
        }
      }
    }

    // ---- intersection markers & key points: shown ONLY for the currently selected curve ----
    const activeIsects = selectedCurve
      ? intersections
          .map((p, i) => ({ p, key: isectKeys[i], px: X(p.x), py: Y(p.y) }))
          .filter(
            (m) =>
              m.p.ids.includes(selectedCurve.id) &&
              Number.isFinite(m.px) &&
              Number.isFinite(m.py) &&
              m.px > -20 &&
              m.px < w + 20 &&
              m.py > -20 &&
              m.py < h + 20
          )
      : [];
    const hasActiveIsectAt = (x: number, y: number) =>
      activeIsects.some(
        (m) => Math.abs(m.p.x - x) < 1e-7 * Math.max(1, Math.abs(x)) && Math.abs(m.p.y - y) < 1e-7 * Math.max(1, Math.abs(y))
      );

    // key points of the selected graph (grey dots: axis crossings, vertices)
    if (selectedCurve) {
      for (const k of keyPoints) {
        if (hasActiveIsectAt(k.x, k.y)) continue;
        const [px, py] = [X(k.x), Y(k.y)];
        if (px < -10 || px > w + 10 || py < -10 || py > h + 10) continue;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.fillStyle = '#9b9b9b';
        ctx.beginPath();
        ctx.arc(px, py, 4.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const m of activeIsects) {
      ctx.beginPath();
      ctx.arc(m.px, m.py, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(m.px, m.py, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#6b6b6b';
      ctx.fill();
    }

    // points
    const drawPoint = (x: number, y: number, color: string, label?: string) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const [px, py] = [X(x), Y(y)];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fill();
      if (label) {
        ctx.font = '13px "DM Sans", ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.strokeText(label, px + 9, py - 8);
        ctx.fillStyle = '#333333';
        ctx.fillText(label, px + 9, py - 8);
      }
    };
    /** A point row's dot: coloured, white ring, halo when selected. */
    const drawDot = (x: number, y: number, color: string, selected: boolean) => {
      const [px, py] = [X(x), Y(y)];
      if (selected) {
        ctx.beginPath();
        ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fillStyle = withAlphaCss(color, 0.25);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    };
    /** Boxes/labels to lay out after everything else so they never hide each other. */
    const coordLabels: Array<{ x: number; y: number; color: string; selected: boolean; id?: string; boxed: boolean; labelText?: string }> = [];
    for (const it of visible) {
      if (it.kind === 'points' && it.points && it.showLabel !== undefined) {
        // point rows (Desmos style): dot only; coordinates appear when selected or Label is on
        for (const [x, y] of it.points) {
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const sel = selectedId === it.id;
          drawDot(x, y, it.color, sel);
          if (sel) coordLabels.push({ x, y, color: it.color, selected: true, id: it.id, boxed: true, labelText: it.labelText });
          else if (it.showLabel) coordLabels.push({ x, y, color: it.color, selected: false, id: it.id, boxed: false, labelText: it.labelText });
        }
      } else if ((it.kind === 'points' || ((it.kind === 'value' || it.kind === 'vardef') && it.complex)) && it.points) {
        for (const [x, y] of it.points) {
          drawPoint(x, y, it.color, `(${fmt4(x)}, ${fmt4(y)})`);
        }
      }
    }
    for (const e of extras) for (const [x, y] of e.points ?? []) drawPoint(x, y, e.color);

    // ---- coordinate labels and tooltips: one layout pass, no overlaps where avoidable ----
    tipIconRef.current = null;
    poiIconRefs.current = [];
    const markerBoxes = activeIsects.map((m) => [m.px - 9, m.py - 9, m.px + 9, m.py + 9] as Box);
    const placed: Box[] = [];
    const layout = (px: number, py: number, bw: number, bh: number, order: 'below' | 'above'): Box => {
      const below: Array<[number, number]> = [[-bw - 8, 10], [10, 10], [-bw - 8, -10 - bh], [10, -10 - bh], [-bw / 2, 16], [-bw / 2, -16 - bh], [14, -bh / 2], [-14 - bw, -bh / 2]];
      const above: Array<[number, number]> = [[10, -10 - bh], [-10 - bw, -10 - bh], [10, 10], [-10 - bw, 10], [-bw / 2, -16 - bh], [-bw / 2, 16], [14, -bh / 2], [-14 - bw, -bh / 2]];
      let fallback: Box | null = null;
      for (const [ox, oy] of order === 'below' ? below : above) {
        const r: Box = [px + ox, py + oy, px + ox + bw, py + oy + bh];
        if (!(r[0] >= 4 && r[1] >= 4 && r[2] <= w - 4 && r[3] <= h - 4)) continue;
        fallback ??= r;
        if (placed.some((q) => boxHit(r, q))) continue;
        if (markerBoxes.some((q) => boxHit(r, q) && !(Math.abs((q[0] + q[2]) / 2 - px) < 1 && Math.abs((q[1] + q[3]) / 2 - py) < 1))) continue;
        return r;
      }
      return fallback ?? [Math.min(Math.max(4, px + 10), Math.max(4, w - bw - 4)), Math.min(Math.max(4, py - 10 - bh), Math.max(4, h - bh - 4)), 0, 0].map((v, i, arr) => (i === 2 ? arr[0] + bw : i === 3 ? arr[1] + bh : v)) as Box;
    };
    // selected points first (their tooltip must be readable), then permanent labels
    const ordered = [...coordLabels].sort((a, b) => Number(b.selected) - Number(a.selected));
    for (const c of ordered) {
      const px = X(c.x), py = Y(c.y);
      if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
      const customLabel = c.labelText?.trim();
      const text = c.boxed ? coordText(c.x, c.y) : customLabel || coordText(c.x, c.y);
      if (c.boxed) {
        const { w: bw, h: bh } = boxSize(ctx, text, true);
        const r = layout(px, py, bw, bh, 'below');
        placed.push(r);
        const iconRect = drawCoordBox(ctx, r, text, { selected: true, color: c.color, icon: 'label' });
        if (c.id) tipIconRef.current = { id: c.id, rect: iconRect };
      } else {
        // a permanent label: plain text with a white halo in the point's color, like Desmos
        ctx.font = customLabel ? '15px Arial, "DM Sans", ui-sans-serif, system-ui, sans-serif' : LABEL_FONT;
        const tw = ctx.measureText(text).width;
        const r = layout(px, py, tw + 4, 20, 'above');
        placed.push(r);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(text, r[0] + 2, r[1] + 15);
        ctx.fillStyle = c.color;
        ctx.fillText(text, r[0] + 2, r[1] + 15);
      }
    }
    if (selectedCurve) {
      for (const poi of pinnedPois) {
        if (poi.curveId !== selectedCurve.id) continue;
        const px = X(poi.x);
        const py = Y(poi.y);
        if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#000000';
        ctx.fill();
        const text = coordText(poi.x, poi.y);
        const { w: bw, h: bh } = boxSize(ctx, text, true);
        const r = layout(px, py, bw, bh, 'above');
        placed.push(r);
        const iconRect = drawCoordBox(ctx, r, text, { selected: false, color: '#cfcfcf', icon: 'import' });
        poiIconRefs.current.push({ poi, rect: iconRect });
      }
    }
  }, [intersections, isectKeys, items, extras, view, size, selectedId, selectedCurve, pinnedPois, keyPoints, showGrid, showNumbers, minorGrid, polar, arrows, showXAxis, showYAxis, xStep, yStep, xLabel, yLabel, xScale, yScale, xLog, yLog, lxMin, lxMax, lyMin, lyMax]);

  // ---- active hold-trace & POI-hover overlay ----------------------------------------------------
  useEffect(() => {
    const canvas = hoverRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const hoveredDot =
      hoverPoi &&
      !pinnedPois.some((p) => p.curveId === hoverPoi.curveId && Math.abs(p.x - hoverPoi.x) < 1e-9 && Math.abs(p.y - hoverPoi.y) < 1e-9)
        ? hoverPoi
        : null;
    const active = trace ?? hoveredDot;
    if (!active) return;
    const [px, py] = toPx(active.x, active.y);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = trace ? '#000000' : '#4a4a4a';
    ctx.fill();
    const text = coordText(active.x, active.y);
    const { w: bw, h: bh } = boxSize(ctx, text, false);
    const cands: Array<[number, number]> = [[10, -10 - bh], [-bw - 10, -10 - bh], [10, 10], [-bw - 10, 10]];
    let r: Box = [px + cands[0][0], py + cands[0][1], px + cands[0][0] + bw, py + cands[0][1] + bh];
    for (const [ox, oy] of cands) {
      const q: Box = [px + ox, py + oy, px + ox + bw, py + oy + bh];
      if (q[0] >= 4 && q[1] >= 4 && q[2] <= size.w - 4 && q[3] <= size.h - 4) { r = q; break; }
    }
    drawCoordBox(ctx, r, text, { selected: false, color: '#000000', icon: null });
  }, [trace, hoverPoi, pinnedPois, size, view, toPx]);

  // ---- interaction ------------------------------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const pinchStart = useRef<{ dist: number; view: View; cx: number; cy: number } | null>(null);
  const traceSession = useRef<{
    curve: Curve;
    timer: number | null;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    active: boolean;
  } | null>(null);

  const localXY = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const zoomAt = (px: number, py: number, factor: number, base: View = view) => {
    if (lockViewport) return;
    let nextXmin: number, nextXmax: number, nextYmin: number, nextYmax: number;
    if (xLog) {
      const l0 = Math.log10(Math.max(1e-9, base.xmin));
      const l1 = Math.log10(Math.max(10 ** l0 * 1.1, base.xmax));
      const lw = l0 + (px / size.w) * (l1 - l0);
      nextXmin = 10 ** (lw - (lw - l0) * factor);
      nextXmax = 10 ** (lw + (l1 - lw) * factor);
    } else {
      const wx = base.xmin + (px / size.w) * (base.xmax - base.xmin);
      nextXmin = wx - (wx - base.xmin) * factor;
      nextXmax = wx + (base.xmax - wx) * factor;
    }
    if (yLog) {
      const l0 = Math.log10(Math.max(1e-9, base.ymin));
      const l1 = Math.log10(Math.max(10 ** l0 * 1.1, base.ymax));
      const lw = l1 - (py / size.h) * (l1 - l0);
      nextYmin = 10 ** (lw - (lw - l0) * factor);
      nextYmax = 10 ** (lw + (l1 - lw) * factor);
    } else {
      const wy = base.ymax - (py / size.h) * (base.ymax - base.ymin);
      nextYmin = wy - (wy - base.ymin) * factor;
      nextYmax = wy + (base.ymax - wy) * factor;
    }
    onViewChange({ xmin: nextXmin, xmax: nextXmax, ymin: nextYmin, ymax: nextYmax });
  };

  /** Special points of a curve (axis crossings, vertices), found lazily and cached per curve. */
  const specialsFor = (c: Curve) => {
    const hit = specialsCache.current.get(c);
    const spanX = view.xmax - view.xmin;
    const fresh =
      hit &&
      Math.abs((hit.view.xmax - hit.view.xmin) / spanX - 1) < 0.5 &&
      Math.abs((hit.view.xmin + hit.view.xmax) / 2 - (view.xmin + view.xmax) / 2) < 0.4 * spanX &&
      Math.abs((hit.view.ymin + hit.view.ymax) / 2 - (view.ymin + view.ymax) / 2) < 0.4 * (view.ymax - view.ymin);
    if (hit && fresh) return hit.pts;
    const pts = specialPointsOn(c, view);
    specialsCache.current.set(c, { view, pts });
    return pts;
  };

  /** Existing explicit point row near (px, py). */
  const findPointRowUnder = (px: number, py: number): { id: string; x: number; y: number; draggable: boolean } | null => {
    let best: { id: string; x: number; y: number; draggable: boolean; dist: number } | null = null;
    for (const it of items) {
      if (it.hidden || it.kind !== 'points' || !it.pointRow || it.unresolved || it.points?.length !== 1) continue;
      const [x, y] = it.points[0];
      const [qx, qy] = toPx(x, y);
      const d = Math.hypot(qx - px, qy - py);
      if (d <= 12 && (!best || d < best.dist)) best = { id: it.id, x, y, draggable: Boolean(it.draggable), dist: d };
    }
    return best;
  };

  /** Grey intersection / key-point dot on the currently selected curve near (px, py). */
  const findPoiUnder = (px: number, py: number): PinnedPoi | null => {
    if (!selectedCurve) return null;
    let bestIsect: { item: Intersection; dist: number } | null = null;
    for (const p of intersections) {
      if (!p.ids.includes(selectedCurve.id)) continue;
      const [qx, qy] = toPx(p.x, p.y);
      const d = Math.hypot(qx - px, qy - py);
      if (d <= 12 && (!bestIsect || d < bestIsect.dist)) bestIsect = { item: p, dist: d };
    }
    if (bestIsect) {
      return {
        x: bestIsect.item.x,
        y: bestIsect.item.y,
        curveId: selectedCurve.id,
        anchor: intersectionAnchor(bestIsect.item, intersections),
      };
    }
    let bestKey: { x: number; y: number; dist: number } | null = null;
    for (const k of keyPoints) {
      const [qx, qy] = toPx(k.x, k.y);
      const d = Math.hypot(qx - px, qy - py);
      if (d <= 12 && (!bestKey || d < bestKey.dist)) bestKey = { x: k.x, y: k.y, dist: d };
    }
    return bestKey
      ? {
          x: bestKey.x,
          y: bestKey.y,
          curveId: selectedCurve.id,
          anchor: { kind: 'curve', curveId: selectedCurve.id, x: bestKey.x, y: bestKey.y },
        }
      : null;
  };

  /** Nearest graphed curve within reachPx (prefers the already-selected curve near crossings). */
  const findCurveUnder = (px: number, py: number, reachPx = 12): Curve | null => {
    if (xLog || yLog || size.w < 10 || size.h < 10) return null;
    const [wx, wy] = toWorld(px, py);
    const ux = (view.xmax - view.xmin) / size.w;
    const uy = (view.ymax - view.ymin) / size.h;
    let hit: { c: Curve; distPx: number } | null = null;
    let selectedHitDist = Infinity;
    for (const c of curves) {
      const r = nearestOnCurve(c, wx, wy, ux, uy, reachPx);
      if (!r) continue;
      if (selectedCurve && c.id === selectedCurve.id) selectedHitDist = r.distPx;
      if (!hit || r.distPx < hit.distPx) hit = { c, distPx: r.distPx };
    }
    if (selectedCurve && selectedHitDist <= reachPx && (!hit || selectedHitDist <= hit.distPx + 3)) {
      return selectedCurve;
    }
    return hit ? hit.c : null;
  };

  /** Nearest point along a specific curve while holding click (snapping onto intersections & key points). */
  const tracePointOnCurve = (c: Curve, px: number, py: number): Probe | null => {
    if (xLog || yLog || size.w < 10 || size.h < 10) return null;
    const [wx, wy] = toWorld(px, py);
    const ux = (view.xmax - view.xmin) / size.w;
    const uy = (view.ymax - view.ymin) / size.h;
    const hit = nearestOnCurve(c, wx, wy, ux, uy, 36);
    if (!hit) return null;

    let bi = -1;
    let bd = 11;
    intersections.forEach((p, i) => {
      if (!p.ids.includes(c.id)) return;
      const [qx, qy] = toPx(p.x, p.y);
      const d = Math.hypot(qx - px, qy - py);
      if (d < bd) { bd = d; bi = i; }
    });
    if (bi >= 0) {
      const p = intersections[bi];
      return { kind: 'intersection', x: p.x, y: p.y, distPx: bd };
    }

    let sp: { x: number; y: number } | null = null;
    let sd = 11;
    for (const s of specialsFor(c)) {
      const [qx, qy] = toPx(s.x, s.y);
      const d = Math.hypot(qx - px, qy - py);
      if (d < sd) { sd = d; sp = s; }
    }
    if (sp) {
      const ref = Math.max(1, Math.abs(sp.x), Math.abs(sp.y));
      return { kind: 'special', x: snapValue(sp.x, ref), y: snapValue(sp.y, ref), distPx: sd };
    }

    const r = roundedCurvePoint(c, hit.x, hit.y, ux, uy);
    return { kind: 'curve', x: r.x, y: r.y, distPx: hit.distPx };
  };

  const sameProbe = (a: Probe | null, b: Probe | null) =>
    a === b || (!!a && !!b && a.kind === b.kind && a.x === b.x && a.y === b.y && a.rowId === b.rowId);

  const findPoiIconUnder = (px: number, py: number) =>
    poiIconRefs.current.find(({ rect }) => px >= rect[0] && px <= rect[2] && py >= rect[1] && py <= rect[3]);

  const handleClick = (px: number, py: number) => {
    // the little icon on the selected point's tooltip turns its permanent label on/off
    const tip = tipIconRef.current;
    if (tip && px >= tip.rect[0] && px <= tip.rect[2] && py >= tip.rect[1] && py <= tip.rect[3]) {
      onToggleLabel?.(tip.id);
      return;
    }
    const poiIcon = findPoiIconUnder(px, py);
    if (poiIcon) {
      const { poi } = poiIcon;
      setPinnedPois((cur) => cur.filter((p) => !(p.curveId === poi.curveId && Math.abs(p.x - poi.x) < 1e-9 && Math.abs(p.y - poi.y) < 1e-9)));
      setHoverPoi(null);
      onCreatePoint?.({ anchor: poi.anchor, x: poi.x, y: poi.y });
      return;
    }
    const pt = findPointRowUnder(px, py);
    if (pt) {
      setPinnedPois([]);
      onSelect(pt.id);
      return;
    }
    const poi = findPoiUnder(px, py);
    if (poi) {
      setPinnedPois((cur) => {
        const exists = cur.some((p) => p.curveId === poi.curveId && Math.abs(p.x - poi.x) < 1e-9 && Math.abs(p.y - poi.y) < 1e-9);
        return exists
          ? cur.filter((p) => !(p.curveId === poi.curveId && Math.abs(p.x - poi.x) < 1e-9 && Math.abs(p.y - poi.y) < 1e-9))
          : [...cur, poi];
      });
      return;
    }
    const curve = findCurveUnder(px, py);
    if (curve) {
      setPinnedPois([]);
      onSelect(curveRowId(curve.id));
      return;
    }
    setPinnedPois([]);
    onSelect(null); // clicking empty graph deselects
  };

  return (
    <div
      ref={wrapRef}
      className="relative w-full h-full overflow-hidden touch-none select-none"
      data-intersections={JSON.stringify(intersections.map((p) => [p.x, p.y, p.ids.length, p.tangent]))}
      data-view={JSON.stringify([view.xmin, view.xmax, view.ymin, view.ymax])}
      data-probe={
        trace
          ? JSON.stringify([trace.kind, trace.x, trace.y])
          : pinnedPois.length
            ? JSON.stringify(['poi', pinnedPois[pinnedPois.length - 1].x, pinnedPois[pinnedPois.length - 1].y])
            : hoverPoi
              ? JSON.stringify(['poi', hoverPoi.x, hoverPoi.y])
              : ''
      }
    >
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h, cursor: hoverInteractive ? 'pointer' : undefined }}
        className="block cursor-grab active:cursor-grabbing"
        role="img"
        aria-label="Graph"
        onPointerDown={(e) => {
          try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic / non-active pointer */ }
          const p = localXY(e);
          pointers.current.set(e.pointerId, p);
          touchRef.current = e.pointerType === 'touch';
          if (pointers.current.size === 1) {
            if (traceSession.current?.timer !== null && traceSession.current?.timer !== undefined) {
              window.clearTimeout(traceSession.current.timer);
            }
            traceSession.current = null;
            const tip = tipIconRef.current;
            const onTipIcon = tip && p.x >= tip.rect[0] && p.x <= tip.rect[2] && p.y >= tip.rect[1] && p.y <= tip.rect[3];
            if (onTipIcon || findPoiIconUnder(p.x, p.y)) {
              dragStart.current = { ...p, view, moved: false };
              pointDrag.current = null;
              return;
            }
            const pt = findPointRowUnder(p.x, p.y);
            if (pt?.draggable) {
              pointDrag.current = { id: pt.id, x: p.x, y: p.y, moved: false };
              dragStart.current = null;
              return;
            }
            if (pt) {
              dragStart.current = { ...p, view, moved: false };
              pointDrag.current = null;
              return;
            }
            const poi = findPoiUnder(p.x, p.y);
            const hitCurve = (poi ? selectedCurve : null) ?? findCurveUnder(p.x, p.y);
            if (hitCurve) {
              const timer = window.setTimeout(() => {
                const ts = traceSession.current;
                if (!ts || ts.curve.id !== hitCurve.id) return;
                ts.active = true;
                ts.timer = null;
                setHoverPoi(null);
                const next = tracePointOnCurve(ts.curve, ts.curX, ts.curY);
                if (next) setTrace(next);
              }, 180);
              traceSession.current = { curve: hitCurve, timer, startX: p.x, startY: p.y, curX: p.x, curY: p.y, active: false };
              dragStart.current = null;
              pointDrag.current = null;
            } else {
              dragStart.current = { ...p, view, moved: false };
              pointDrag.current = null;
            }
          } else if (pointers.current.size === 2) {
            if (traceSession.current?.timer !== null && traceSession.current?.timer !== undefined) {
              window.clearTimeout(traceSession.current.timer);
            }
            traceSession.current = null;
            setTrace(null);
            const [a, b] = [...pointers.current.values()];
            pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), view, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
            dragStart.current = null;
            pointDrag.current = null;
          }
        }}
        onPointerMove={(e) => {
          const p = localXY(e);
          if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p);
          if (pinchStart.current && pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist > 0) zoomAt(pinchStart.current.cx, pinchStart.current.cy, pinchStart.current.dist / dist, pinchStart.current.view);
            return;
          }
          const pd = pointDrag.current;
          if (pd) {
            if (Math.hypot(p.x - pd.x, p.y - pd.y) > (touchRef.current ? 8 : 3)) pd.moved = true;
            if (pd.moved && onDragPoint) {
              const [wx, wy] = toWorld(p.x, p.y);
              onDragPoint(pd.id, wx, wy, (view.xmax - view.xmin) / size.w, (view.ymax - view.ymin) / size.h);
            }
            return;
          }
          const ts = traceSession.current;
          if (ts) {
            ts.curX = p.x;
            ts.curY = p.y;
            if (!ts.active && Math.hypot(p.x - ts.startX, p.y - ts.startY) > (touchRef.current ? 8 : 4)) {
              if (ts.timer !== null) {
                window.clearTimeout(ts.timer);
                ts.timer = null;
              }
              ts.active = true;
            }
            if (ts.active) {
              setHoverPoi(null);
              const next = tracePointOnCurve(ts.curve, p.x, p.y);
              setTrace((cur) => (sameProbe(cur, next) ? cur : next));
            }
            return;
          }
          const d = dragStart.current;
          if (d) {
            const dx = p.x - d.x;
            const dy = p.y - d.y;
            if (Math.abs(dx) + Math.abs(dy) > (touchRef.current ? 8 : 3)) d.moved = true;
            if (d.moved && !lockViewport) {
              let xmin = d.view.xmin, xmax = d.view.xmax, ymin = d.view.ymin, ymax = d.view.ymax;
              if (xLog) {
                const l0 = Math.log10(Math.max(1e-9, d.view.xmin));
                const l1 = Math.log10(Math.max(10 ** l0 * 1.1, d.view.xmax));
                const shift = ((l1 - l0) / size.w) * dx;
                xmin = 10 ** (l0 - shift);
                xmax = 10 ** (l1 - shift);
              } else {
                const ux = ((d.view.xmax - d.view.xmin) / size.w) * dx;
                xmin = d.view.xmin - ux;
                xmax = d.view.xmax - ux;
              }
              if (yLog) {
                const l0 = Math.log10(Math.max(1e-9, d.view.ymin));
                const l1 = Math.log10(Math.max(10 ** l0 * 1.1, d.view.ymax));
                const shift = ((l1 - l0) / size.h) * dy;
                ymin = 10 ** (l0 + shift);
                ymax = 10 ** (l1 + shift);
              } else {
                const uy = ((d.view.ymax - d.view.ymin) / size.h) * dy;
                ymin = d.view.ymin + uy;
                ymax = d.view.ymax + uy;
              }
              onViewChange({ xmin, xmax, ymin, ymax });
            }
            return;
          }
          // Plain hover: show coordinates only when hovering an intersection/key-point dot of the selected curve.
          if (e.pointerType !== 'touch') {
            const poi = findPoiUnder(p.x, p.y);
            setHoverPoi((cur) =>
              cur === poi ||
              (!!cur && !!poi && cur.curveId === poi.curveId && Math.abs(cur.x - poi.x) < 1e-9 && Math.abs(cur.y - poi.y) < 1e-9)
                ? cur
                : poi
            );
            const interactive = Boolean(poi || findPoiIconUnder(p.x, p.y) || findPointRowUnder(p.x, p.y) || findCurveUnder(p.x, p.y, 10));
            setHoverInteractive((cur) => (cur === interactive ? cur : interactive));
          }
        }}
        onPointerUp={(e) => {
          const p = localXY(e);
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2) pinchStart.current = null;
          const pd = pointDrag.current;
          pointDrag.current = null;
          if (pd) {
            if (!pd.moved) onSelect(pd.id); // a press without movement just selects the point
            return;
          }
          const ts = traceSession.current;
          if (ts) {
            if (ts.timer !== null) window.clearTimeout(ts.timer);
            const wasActive = ts.active;
            const curve = ts.curve;
            traceSession.current = null;
            setTrace(null);
            if (wasActive) {
              onSelect(curveRowId(curve.id));
            } else {
              handleClick(p.x, p.y);
            }
            return;
          }
          const d = dragStart.current;
          dragStart.current = null;
          // only a press that did not move is a click; a pan never creates a point
          if (d && !d.moved) handleClick(p.x, p.y);
        }}
        onPointerLeave={() => {
          setHoverInteractive(false);
          setHoverPoi(null);
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          if (traceSession.current?.timer !== null && traceSession.current?.timer !== undefined) {
            window.clearTimeout(traceSession.current.timer);
          }
          traceSession.current = null;
          setTrace(null);
          setHoverPoi(null);
          dragStart.current = null;
          pinchStart.current = null;
          pointDrag.current = null;
        }}
      />
      <canvas ref={hoverRef} style={{ width: size.w, height: size.h }} className="pointer-events-none absolute left-0 top-0" aria-hidden="true" />
      {(trace || pinnedPois.length > 0 || hoverPoi || selectedPointText) && (
        <div className="sr-only" aria-live="polite">
          {selectedPointText
            ? `Point ${selectedPointText}`
            : trace
              ? `${trace.kind === 'intersection' ? 'Intersection' : 'Point'} (${fmtCoordLong(trace.x)}, ${fmtCoordLong(trace.y)})`
              : pinnedPois.length > 0
                ? `Point (${fmtCoordLong(pinnedPois[pinnedPois.length - 1].x)}, ${fmtCoordLong(pinnedPois[pinnedPois.length - 1].y)})`
                : hoverPoi
                  ? `Point (${fmtCoordLong(hoverPoi.x)}, ${fmtCoordLong(hoverPoi.y)})`
                  : ''}
        </div>
      )}
    </div>
  );
}
