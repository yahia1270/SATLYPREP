import React, { useEffect, useMemo } from 'react';
import katex from 'katex';
import { BookOpen, X } from 'lucide-react';

/**
 * SAT Math reference sheet: the standard area, volume, triangle and
 * angle facts students are given on test day. Figures are drawn inline
 * as SVG so they follow the current text color in light and dark mode.
 */

function Tex({ children }: { children: string }) {
  const html = useMemo(
    () => katex.renderToString(children, { throwOnError: false, displayMode: false }),
    [children],
  );
  return <span className="text-[15px]" dangerouslySetInnerHTML={{ __html: html }} />;
}

const svgProps = {
  width: 140,
  height: 96,
  viewBox: '0 0 140 96',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  className: 'text-slate-700 dark:text-slate-300',
  'aria-hidden': true,
} as const;

const label = { fill: 'currentColor', stroke: 'none', fontSize: 12, fontStyle: 'italic' as const };

function Circle() {
  return (
    <svg {...svgProps}>
      <circle cx="70" cy="48" r="38" />
      <circle cx="70" cy="48" r="1.8" fill="currentColor" />
      <line x1="70" y1="48" x2="108" y2="48" />
      <text x="86" y="43" {...label}>r</text>
    </svg>
  );
}

function Rect() {
  return (
    <svg {...svgProps}>
      <rect x="20" y="22" width="100" height="52" />
      <text x="66" y="90" {...label}>ℓ</text>
      <text x="125" y="52" {...label}>w</text>
    </svg>
  );
}

function Triangle() {
  return (
    <svg {...svgProps}>
      <polygon points="15,78 125,78 85,14" />
      <line x1="85" y1="14" x2="85" y2="78" strokeDasharray="4 3" />
      <polyline points="85,70 93,70 93,78" strokeWidth="1" />
      <text x="70" y="92" {...label}>b</text>
      <text x="74" y="50" {...label}>h</text>
    </svg>
  );
}

function RightTriangle() {
  return (
    <svg {...svgProps}>
      <polygon points="25,80 115,80 25,16" />
      <polyline points="25,70 35,70 35,80" strokeWidth="1" />
      <text x="12" y="52" {...label}>a</text>
      <text x="68" y="93" {...label}>b</text>
      <text x="74" y="44" {...label}>c</text>
    </svg>
  );
}

function Special3060() {
  return (
    <svg {...svgProps}>
      <polygon points="20,80 120,80 20,22" />
      <polyline points="20,71 29,71 29,80" strokeWidth="1" />
      <text x="4" y="55" {...label} fontSize="11">x</text>
      <text x="58" y="93" {...label} fontSize="11">x√3</text>
      <text x="74" y="46" {...label} fontSize="11">2x</text>
      <text x="23" y="44" {...label} fontStyle="normal" fontSize="10">60°</text>
      <text x="86" y="77" {...label} fontStyle="normal" fontSize="10">30°</text>
    </svg>
  );
}

function Special45() {
  return (
    <svg {...svgProps}>
      <polygon points="30,82 100,82 30,12" />
      <polyline points="30,73 39,73 39,82" strokeWidth="1" />
      <text x="14" y="50" {...label} fontSize="11">s</text>
      <text x="62" y="94" {...label} fontSize="11">s</text>
      <text x="70" y="44" {...label} fontSize="11">s√2</text>
      <text x="33" y="34" {...label} fontStyle="normal" fontSize="10">45°</text>
      <text x="72" y="79" {...label} fontStyle="normal" fontSize="10">45°</text>
    </svg>
  );
}

function Box() {
  return (
    <svg {...svgProps}>
      <polygon points="20,36 92,36 92,84 20,84" />
      <polyline points="20,36 44,16 116,16 92,36" />
      <polyline points="116,16 116,64 92,84" />
      <polyline points="20,84 44,64 44,16" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="44" y1="64" x2="116" y2="64" strokeDasharray="3 3" strokeWidth="1" />
      <text x="54" y="95" {...label}>ℓ</text>
      <text x="108" y="82" {...label}>w</text>
      <text x="8" y="63" {...label}>h</text>
    </svg>
  );
}

function Cylinder() {
  return (
    <svg {...svgProps}>
      <ellipse cx="70" cy="18" rx="34" ry="9" />
      <circle cx="70" cy="18" r="1.5" fill="currentColor" />
      <path d="M36 18 V78 A34 9 0 0 0 104 78 V18" />
      <path d="M36 78 A34 9 0 0 1 104 78" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="70" y1="18" x2="104" y2="18" />
      <text x="84" y="7" {...label} fontSize="11">r</text>
      <text x="110" y="52" {...label}>h</text>
    </svg>
  );
}

function Sphere() {
  return (
    <svg {...svgProps}>
      <circle cx="70" cy="48" r="38" />
      <path d="M32 48 A38 10 0 0 0 108 48" />
      <path d="M32 48 A38 10 0 0 1 108 48" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="70" y1="48" x2="108" y2="48" />
      <text x="88" y="38" {...label}>r</text>
    </svg>
  );
}

function Cone() {
  return (
    <svg {...svgProps}>
      <path d="M70 8 L36 78 A34 9 0 0 0 104 78 Z" />
      <path d="M36 78 A34 9 0 0 1 104 78" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="70" y1="8" x2="70" y2="78" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="70" y1="78" x2="104" y2="78" />
      <text x="84" y="94" {...label} fontSize="11">r</text>
      <text x="74" y="48" {...label}>h</text>
    </svg>
  );
}

function Pyramid() {
  // Rectangular base drawn in perspective, apex above the base center.
  return (
    <svg {...svgProps}>
      <polyline points="20,80 92,80 120,62" />
      <polyline points="20,80 48,62 120,62" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="70" y1="8" x2="20" y2="80" />
      <line x1="70" y1="8" x2="92" y2="80" />
      <line x1="70" y1="8" x2="120" y2="62" />
      <line x1="70" y1="8" x2="48" y2="62" strokeDasharray="3 3" strokeWidth="1" />
      <line x1="70" y1="8" x2="70" y2="71" strokeDasharray="3 3" strokeWidth="1" />
      <text x="54" y="93" {...label}>ℓ</text>
      <text x="110" y="80" {...label}>w</text>
      <text x="74" y="50" {...label}>h</text>
    </svg>
  );
}

interface Entry {
  figure: React.ReactNode;
  formulas: string[];
  caption?: string;
}

const ENTRIES: Entry[] = [
  { figure: <Circle />, formulas: ['A = \\pi r^2', 'C = 2\\pi r'] },
  { figure: <Rect />, formulas: ['A = \\ell w'] },
  { figure: <Triangle />, formulas: ['A = \\tfrac{1}{2}bh'] },
  { figure: <RightTriangle />, formulas: ['c^2 = a^2 + b^2'] },
  { figure: <Special3060 />, formulas: [], caption: '30°-60°-90° triangle' },
  { figure: <Special45 />, formulas: [], caption: '45°-45°-90° triangle' },
  { figure: <Box />, formulas: ['V = \\ell w h'] },
  { figure: <Cylinder />, formulas: ['V = \\pi r^2 h'] },
  { figure: <Sphere />, formulas: ['V = \\tfrac{4}{3}\\pi r^3'] },
  { figure: <Cone />, formulas: ['V = \\tfrac{1}{3}\\pi r^2 h'] },
  { figure: <Pyramid />, formulas: ['V = \\tfrac{1}{3}\\ell w h'] },
];

const FACTS = [
  'A full circle measures 360 degrees of arc.',
  'A full circle measures 2\\pi radians of arc.',
  'The interior angles of any triangle add up to 180 degrees.',
];

function Fact({ text }: { text: string }) {
  // Render inline math segments (here only "2\pi") with KaTeX.
  const parts = text.split(/(2\\pi)/);
  return (
    <li className="leading-relaxed">
      {parts.map((p, i) => (p === '2\\pi' ? <Tex key={i}>{p}</Tex> : <span key={i}>{p}</span>))}
    </li>
  );
}

export function MathReferenceSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="math-ref-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 id="math-ref-title" className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Reference Sheet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reference sheet"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5 text-slate-800 dark:text-slate-200">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-3 gap-y-5">
            {ENTRIES.map((e, i) => (
              <div key={i} className="flex flex-col items-center text-center gap-1.5">
                {e.figure}
                {e.formulas.map((f) => (
                  <Tex key={f}>{f}</Tex>
                ))}
                {e.caption && (
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{e.caption}</span>
                )}
              </div>
            ))}
          </div>

          <ul className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-sm list-disc pl-5">
            {FACTS.map((f) => (
              <Fact key={f} text={f} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Toolbar button matching the Calculator button styling. */
export function ReferenceSheetButton({
  active,
  onClick,
  size = 'sm',
  shortcut,
}: {
  active: boolean;
  onClick: () => void;
  size?: 'sm' | 'md';
  shortcut?: string;
}) {
  const sizing = size === 'md' ? 'px-3.5 py-2 gap-2' : 'px-3 py-1.5 gap-1.5';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={`Open math reference sheet${shortcut ? ` (${shortcut})` : ''}`}
      className={`inline-flex items-center rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${sizing} ${
        active
          ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
      }`}
    >
      <BookOpen className={size === 'md' ? 'h-4 w-4 text-blue-600 dark:text-blue-400' : 'h-3.5 w-3.5'} />
      <span className={size === 'md' ? '' : 'hidden sm:inline'}>Reference</span>
    </button>
  );
}
