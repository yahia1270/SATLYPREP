import React, { useState } from 'react';
import { ChevronDown, Delete, Keyboard, Redo2, Undo2, Volume2, Wrench } from 'lucide-react';

export type KeypadTab = '123' | 'functions' | 'abc';

interface Props {
  tab: KeypadTab;
  onTab: (t: KeypadTab) => void;
  onInsert: (text: string) => void;
  onBackspace: () => void;
  onMove: (delta: number) => void;
  onEnter: () => void;
  onHide?: () => void;
  /** Scientific mode hides graph variables and renders the Desmos Scientific keypad + top bar. */
  scientific?: boolean;
  angleMode?: 'rad' | 'deg';
  onAngleMode?: (m: 'rad' | 'deg') => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onClearAll?: () => void;
  wrenchOpen?: boolean;
  onToggleWrench?: () => void;
  wrenchPopover?: React.ReactNode;
}

const MATH = '"STIX Two Text", "Times New Roman", Times, "Liberation Serif", serif';
const UI_FONT = 'Arial, "Liberation Sans", Helvetica, sans-serif';

type KeyDef = [insert: string, label: React.ReactNode, cls?: string];

const sup = (base: React.ReactNode, s: React.ReactNode) => (
  <span>
    {base}
    <sup className="text-[0.72em]">{s}</sup>
  </span>
);

const nthRootGlyph = (
  <span className="inline-flex items-baseline leading-none">
    <sup className="text-[0.68em] italic -mr-0.5 -translate-y-1">n</sup>
    <span>√</span>
  </span>
);

const fractionGlyph = (
  <span className="inline-flex flex-col items-center leading-none text-[11px]" style={{ fontFamily: MATH }}>
    <i className="border-b border-current px-1 pb-[1px]">a</i>
    <i className="pt-[1px]">b</i>
  </span>
);

const MAIN_LEFT: KeyDef[] = [
  ['x', <i key="x">x</i>], ['y', <i key="y">y</i>], ['^2', <span key="a2"><i>a</i><sup className="text-[0.7em]">2</sup></span>], ['^', <span key="ab"><i>a</i><sup className="text-[0.7em]"><i>b</i></sup></span>],
  ['(', '('], [')', ')'], ['<', '<'], ['>', '>'],
  ['|', <span key="abs">|<i>a</i>|</span>], [',', ','], ['<=', '≤'], ['>=', '≥'],
];
const MAIN_LEFT_LAST: KeyDef[] = [['sqrt(', '√'], ['π', 'π']];

const SCI_MAIN_LEFT: KeyDef[] = [
  ['^2', <span key="a2"><i>a</i><sup className="text-[0.7em]">2</sup></span>],
  ['^', <span key="ab"><i>a</i><sup className="text-[0.7em]"><i>b</i></sup></span>],
  ['|', <span key="abs">|<i>a</i>|</span>],
  ['sqrt(', '√', '!text-[18px]'],
  ['nthroot(,)', nthRootGlyph, '!text-[17px]'],
  ['π', 'π'],
  ['sin(', 'sin', '!text-[14.5px]'],
  ['cos(', 'cos', '!text-[14.5px]'],
  ['tan(', 'tan', '!text-[14.5px]'],
  ['(', '('],
  [')', ')'],
  [',', ','],
];

const SCI_FUNC_LEFT: KeyDef[] = [
  ['sin(', 'sin'],
  ['cos(', 'cos'],
  ['tan(', 'tan'],
  ['arcsin(', sup('sin', '−1')],
  ['arccos(', sup('cos', '−1')],
  ['arctan(', sup('tan', '−1')],
  ['mean(', 'mean'],
  ['stdev(', 'stdev'],
  ['stdevp(', 'stdevp'],
  ['nPr(', 'nPr'],
  ['nCr(', 'nCr'],
  ['!', '!'],
];

const NUMS: KeyDef[] = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['/', '÷'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['*', '×'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['-', '−'],
  ['0', '0'], ['.', '.'], ['=', '='], ['+', '+'],
];

const SCI_NUMS: Array<[insert: string, label: React.ReactNode, tone: Tone, cls?: string]> = [
  ['7', '7', 'mid', '!text-[17px]'],
  ['8', '8', 'mid', '!text-[17px]'],
  ['9', '9', 'mid', '!text-[17px]'],
  ['/', '÷', 'light', '!text-[18px]'],
  ['4', '4', 'mid', '!text-[17px]'],
  ['5', '5', 'mid', '!text-[17px]'],
  ['6', '6', 'mid', '!text-[17px]'],
  ['*', '×', 'light', '!text-[18px]'],
  ['1', '1', 'mid', '!text-[17px]'],
  ['2', '2', 'mid', '!text-[17px]'],
  ['3', '3', 'mid', '!text-[17px]'],
  ['-', '−', 'light', '!text-[18px]'],
  ['0', '0', 'mid', '!text-[17px]'],
  ['.', '.', 'mid', '!text-[17px]'],
  ['ans', 'ans', 'light', '!text-[13.5px] !font-sans'],
  ['+', '+', 'light', '!text-[18px]'],
];

/** The "functions" menu, grouped exactly like the Desmos keypad. */
const FUNCTIONS: Array<[string, KeyDef[]]> = [
  ['Trig Functions', ['sin', 'cos', 'tan', 'csc', 'sec', 'cot'].map((f): KeyDef => [`${f}(`, f])],
  ['Inverse Trig Functions', ['sin', 'cos', 'tan', 'csc', 'sec', 'cot'].map((f): KeyDef => [`arc${f}(`, sup(f, '−1')])],
  ['Statistics', ['mean', 'median', 'min', 'max', 'quartile', 'quantile', 'stdev', 'stdevp', 'var', 'varp', 'cov', 'covp', 'mad', 'corr', 'spearman', 'stats', 'count', 'total'].map((f): KeyDef => [`${f}(`, f])],
  ['List Operations', ['join', 'sort', 'shuffle', 'unique', 'repeat', 'random', 'histogram', 'dotplot', 'boxplot'].map((f): KeyDef => [`${f}(`, f])],
  ['Calculus', [['d/dx ', 'd/dx'], ['int_{0}^{1} ', '∫'], ['sum_{n=1}^{5} ', '∑'], ['prod_{n=1}^{5} ', '∏']] as KeyDef[]],
  ['Number Theory', ['lcm', 'gcd', 'mod', 'ceil', 'floor', 'round', 'sign', 'nPr', 'nCr'].map((f): KeyDef => [`${f}(`, f])],
  ['Hyperbolic Trig Functions', ['sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth'].map((f): KeyDef => [`${f}(`, f])],
  ['Distributions', ['normaldist', 'tdist', 'chisqdist', 'uniformdist', 'binomialdist', 'poissondist', 'geodist', 'discretedist'].map((f): KeyDef => [`${f}(`, f])],
  ['Inference', ['ztest', 'ttest', 'zproptest', 'chisqtest', 'chisqgof'].map((f): KeyDef => [`${f}(`, f])],
  ['Geometry', ['polygon', 'distance', 'midpoint'].map((f): KeyDef => [`${f}(`, f])],
  ['Custom Colors', ['rgb', 'hsv'].map((f): KeyDef => [`${f}(`, f])],
];

const LETTER_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

type Tone = 'light' | 'mid' | 'dark' | 'accent';
const TONES: Record<Tone, string> = {
  light: 'bg-gradient-to-b from-[#ffffff] to-[#f4f4f4] text-[#222] border-[#c9c9c9]',
  mid: 'bg-gradient-to-b from-[#d8d8d8] to-[#cbcbcb] text-[#222] border-[#b4b4b4]',
  dark: 'bg-gradient-to-b from-[#cdcdcd] to-[#bdbdbd] text-[#222] border-[#a9a9a9]',
  accent: 'bg-[#2f72dc] text-white border-[#255eb8]',
};

function Key({
  children,
  onClick,
  tone = 'light',
  className = '',
  label,
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  tone?: Tone;
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`h-[32px] min-w-0 rounded-[3px] border text-[16px] leading-none flex items-center justify-center active:brightness-95 disabled:opacity-60 ${TONES[tone]} ${className}`}
      style={{ fontFamily: MATH }}
    >
      {children}
    </button>
  );
}

const EnterArrow = (
  <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M18 1v6H3M7 3 3 7l4 4" />
  </svg>
);

export function Keypad({
  tab,
  onTab,
  onInsert,
  onBackspace,
  onMove,
  onEnter,
  onHide,
  scientific,
  angleMode = 'rad',
  onAngleMode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearAll,
  wrenchOpen,
  onToggleWrench,
  wrenchPopover,
}: Props) {
  const [shift, setShift] = useState(false);
  const popup = !scientific && tab === 'functions';
  const insert = (t: string) => {
    onInsert(t);
    if (popup) onTab('123');
  };

  if (scientific) {
    return (
      <div
        className="relative border-t border-[#c4c4c4] bg-[#efefef] px-[8px] pt-[5px] pb-[8px] select-none shrink-0"
        onMouseDown={(e) => e.preventDefault()}
      >
        {/* Scientific keypad top bar */}
        <div className="flex items-center justify-between gap-2 pb-[7px]" style={{ fontFamily: UI_FONT }}>
          <div className="flex items-center gap-1">
            {(
              [
                ['123', 'main'],
                ['abc', 'abc'],
                ['functions', 'func'],
              ] as const
            ).map(([id, label]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTab(id)}
                  className={`px-3.5 py-1 text-[13.5px] transition-colors border-b-[2.5px] ${
                    active ? 'border-[#2f72dc] text-[#222222] font-medium' : 'border-transparent text-[#666666] hover:text-[#222222]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <div
              className="ml-1 flex items-center rounded-[3px] border border-[#bdbdbd] bg-white overflow-hidden h-[25px]"
              role="radiogroup"
              aria-label="Angle unit"
            >
              {(['rad', 'deg'] as const).map((m) => {
                const active = angleMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onAngleMode?.(m)}
                    className={`px-2.5 h-full text-[12px] tracking-[0.02em] ${
                      m === 'deg' ? 'border-l border-[#bdbdbd]' : ''
                    } ${active ? 'bg-[#e6f0fc] text-[#2f72dc] font-semibold' : 'bg-white text-[#555555] hover:bg-[#f6f6f6]'}`}
                  >
                    {m.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Undo"
              disabled={!canUndo}
              onClick={onUndo}
              className="h-7 w-7 flex items-center justify-center rounded text-[#555] hover:bg-black/5 disabled:text-[#bdbdbd] disabled:hover:bg-transparent"
            >
              <Undo2 className="h-[18px] w-[18px]" strokeWidth={2.6} />
            </button>
            <button
              type="button"
              aria-label="Redo"
              disabled={!canRedo}
              onClick={onRedo}
              className="h-7 w-7 flex items-center justify-center rounded text-[#555] hover:bg-black/5 disabled:text-[#bdbdbd] disabled:hover:bg-transparent"
            >
              <Redo2 className="h-[18px] w-[18px]" strokeWidth={2.6} />
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="px-2 py-1 rounded text-[13px] text-[#555555] hover:text-[#111111] hover:bg-black/5 whitespace-nowrap"
            >
              clear all
            </button>
            <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-label="Calculator settings"
                aria-expanded={wrenchOpen}
                onClick={onToggleWrench}
                className={`h-[28px] w-[32px] flex items-center justify-center rounded-[3px] text-[#444] ${
                  wrenchOpen ? 'bg-[#d4d4d4] border border-[#b0b0b0]' : 'hover:bg-black/5'
                }`}
              >
                <Wrench className="h-[17px] w-[17px]" />
              </button>
              {wrenchOpen && wrenchPopover}
            </div>
          </div>
        </div>

        {tab === '123' && (
          <div className="grid grid-cols-[3fr_4fr_2fr] gap-x-[10px]">
            <div className="grid grid-cols-3 gap-[4px]">
              {SCI_MAIN_LEFT.map(([ins, label, cls], i) => (
                <Key key={i} onClick={() => insert(ins)} className={cls}>
                  {label}
                </Key>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-[4px]">
              {SCI_NUMS.map(([ins, label, tone, cls], i) => (
                <Key key={i} onClick={() => insert(ins)} tone={tone} className={cls}>
                  {label}
                </Key>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-[4px] content-start">
              <Key onClick={() => insert('%')} label="Percent" className="!text-[14px]">%</Key>
              <Key onClick={() => insert('/')} label="Fraction">{fractionGlyph}</Key>
              <Key onClick={() => onMove(-1)} label="Move cursor left" tone="mid">←</Key>
              <Key onClick={() => onMove(1)} label="Move cursor right" tone="mid">→</Key>
              <Key onClick={onBackspace} label="Backspace" tone="mid" className="col-span-2">
                <Delete className="h-[18px] w-[18px] fill-current" />
              </Key>
              <Key onClick={onEnter} label="Enter" tone="accent" className="col-span-2">
                {EnterArrow}
              </Key>
            </div>
          </div>
        )}

        {tab === 'abc' && (
          <div className="grid gap-[4px]">
            <div className="grid grid-cols-10 gap-[4px]">
              {LETTER_ROWS[0].split('').map((c) => (
                <Key key={c} onClick={() => onInsert(shift ? c.toUpperCase() : c)}>
                  <i>{shift ? c.toUpperCase() : c}</i>
                </Key>
              ))}
            </div>
            <div className="grid grid-cols-9 gap-[4px] px-[5%]">
              {LETTER_ROWS[1].split('').map((c) => (
                <Key key={c} onClick={() => onInsert(shift ? c.toUpperCase() : c)}>
                  <i>{shift ? c.toUpperCase() : c}</i>
                </Key>
              ))}
            </div>
            <div className="grid grid-cols-10 gap-[4px]">
              <Key tone="mid" onClick={() => onInsert('=')} label="Equals">=</Key>
              {LETTER_ROWS[2].split('').map((c) => (
                <Key key={c} onClick={() => onInsert(shift ? c.toUpperCase() : c)}>
                  <i>{shift ? c.toUpperCase() : c}</i>
                </Key>
              ))}
              <Key onClick={() => onInsert(',')} label="Comma">,</Key>
              <Key tone="mid" onClick={onBackspace} label="Backspace">
                <Delete className="h-[18px] w-[18px] fill-current" />
              </Key>
            </div>
            <div className="grid grid-cols-[1.5fr_repeat(7,1fr)_1.5fr] gap-[4px]">
              <Key tone="mid" onClick={() => setShift((s) => !s)} label="Shift" className={shift ? '!bg-[#2f72dc] !text-white' : ''}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1 1 9h4v6h6V9h4z" /></svg>
              </Key>
              <Key onClick={() => onInsert('(')}>(</Key>
              <Key onClick={() => onInsert(')')}>)</Key>
              <Key onClick={() => onInsert('[')}>[</Key>
              <Key onClick={() => onInsert(']')}>]</Key>
              <Key onClick={() => onInsert('!')}>!</Key>
              <Key onClick={() => onInsert("'")}>′</Key>
              <Key onClick={() => onInsert('π')}>π</Key>
              <Key tone="accent" onClick={onEnter} label="Enter">
                {EnterArrow}
              </Key>
            </div>
          </div>
        )}

        {tab === 'functions' && (
          <div className="grid grid-cols-2 gap-x-[12px]">
            <div className="grid grid-cols-3 gap-[4px]">
              {SCI_FUNC_LEFT.map(([ins, label], i) => (
                <Key key={i} onClick={() => insert(ins)} className="!text-[14px]">
                  {label}
                </Key>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-[4px]">
              <Key onClick={() => insert('^')} className="!text-[14.5px]"><i>a</i><sup className="text-[0.7em]"><i>b</i></sup></Key>
              <Key onClick={() => insert('sqrt(')} className="!text-[18px]">√</Key>
              <Key onClick={() => insert('nthroot(,)')} className="!text-[17px]">{nthRootGlyph}</Key>
              <Key onClick={() => insert('exp(')} className="!text-[14.5px]"><i>e</i><sup className="text-[0.7em]"><i>x</i></sup></Key>
              <Key onClick={() => insert('abs(')} className="!text-[14px]">abs</Key>
              <Key onClick={() => insert('round(')} className="!text-[14px]">round</Key>
              <Key onClick={() => insert('ln(')} className="!text-[14px]">ln</Key>
              <Key onClick={() => insert('log(')} className="!text-[14px]">log</Key>
              <Key tone="mid" onClick={onBackspace} label="Backspace">
                <Delete className="h-[18px] w-[18px] fill-current" />
              </Key>
              <Key onClick={() => insert('e')} className="!text-[15px]"><i>e</i></Key>
              <Key onClick={() => insert('π')} className="!text-[15px]">π</Key>
              <Key tone="accent" onClick={onEnter} label="Enter">
                {EnterArrow}
              </Key>
            </div>
          </div>
        )}
      </div>
    );
  }

  const controls = (
    <div className="grid grid-cols-2 gap-[3px] content-start">
      {tab === 'abc' ? null : (
        <Key onClick={() => onTab(popup ? '123' : 'functions')} tone="dark" className="col-span-2 !text-[14px] relative" label="Functions">
          functions
          {popup && <span className="absolute -left-[7px] top-1/2 -translate-y-1/2 border-y-[6px] border-r-[7px] border-y-transparent border-r-white" />}
        </Key>
      )}
      <Key onClick={() => onMove(-1)} label="Move cursor left" tone="dark">←</Key>
      <Key onClick={() => onMove(1)} label="Move cursor right" tone="dark">→</Key>
      <Key onClick={onBackspace} label="Backspace" tone="dark" className="col-span-2"><Delete className="h-[18px] w-[18px] fill-current" /></Key>
      <Key onClick={onEnter} label="New expression" tone="accent" className="col-span-2">
        {EnterArrow}
      </Key>
    </div>
  );

  return (
    // mousedown must not steal focus from the expression being edited
    <div className="relative border-t border-[#b9bcc2] bg-[#e8e8e8] px-[6px] pt-[6px] pb-[6px] select-none" onMouseDown={(e) => e.preventDefault()}>
      {onHide && (
        <button
          type="button"
          onClick={onHide}
          aria-label="Hide keypad"
          className="absolute -top-[29px] left-0 h-[29px] px-3 flex items-center gap-2 rounded-t-[4px] border border-b-0 border-[#c3c3c3] bg-[#e8e8e8] text-[#444]"
        >
          <Keyboard className="h-5 w-5" />
          <ChevronDown className="h-4 w-4 fill-current" />
        </button>
      )}

      {tab !== 'abc' && (
        <div className="grid grid-cols-[4fr_4fr_2fr] gap-x-[14px]">
          <div className="grid grid-cols-4 gap-[3px]">
            {MAIN_LEFT.map(([ins, label], i) => (
              <Key key={i} onClick={() => insert(ins)}>{label}</Key>
            ))}
            <Key tone="dark" className="!text-[13px]" onClick={() => onTab('abc')} label="Letters">ABC</Key>
            <Key tone="dark" disabled label="Speak"><Volume2 className="h-4 w-4" /></Key>
            {MAIN_LEFT_LAST.map(([ins, label], i) => (
              <Key key={`l${i}`} onClick={() => insert(ins)} className="!text-[19px]">{label}</Key>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-[3px]">
            {NUMS.map(([ins, label], i) => (
              <Key key={i} onClick={() => insert(ins)} tone="mid" className={/[0-9]/.test(ins) ? '!text-[18px]' : '!text-[16px] !from-[#e4e4e4] !to-[#d6d6d6]'}>
                {label}
              </Key>
            ))}
          </div>
          {controls}
        </div>
      )}

      {tab === 'abc' && (
        <div className="grid gap-[3px]">
          <div className="grid grid-cols-10 gap-[3px]">
            {LETTER_ROWS[0].split('').map((c) => (
              <Key key={c} onClick={() => onInsert(shift ? c.toUpperCase() : c)}><i>{shift ? c.toUpperCase() : c}</i></Key>
            ))}
          </div>
          <div className="grid grid-cols-10 gap-[3px]">
            {LETTER_ROWS[1].split('').map((c) => (
              <Key key={c} onClick={() => onInsert(shift ? c.toUpperCase() : c)}><i>{shift ? c.toUpperCase() : c}</i></Key>
            ))}
            <Key onClick={() => onInsert('θ')}><i>θ</i></Key>
          </div>
          <div className="grid grid-cols-[1.5fr_repeat(7,1fr)_1.5fr] gap-[3px]">
            <Key tone="dark" onClick={() => setShift((s) => !s)} label="Shift" className={shift ? '!bg-[#3370d4] !text-white' : ''}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1 1 9h4v6h6V9h4z" /></svg>
            </Key>
            {LETTER_ROWS[2].split('').map((c) => (
              <Key key={c} onClick={() => onInsert(shift ? c.toUpperCase() : c)}><i>{shift ? c.toUpperCase() : c}</i></Key>
            ))}
            <Key tone="dark" onClick={onBackspace} label="Backspace"><Delete className="h-[18px] w-[18px] fill-current" /></Key>
          </div>
          <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_1fr_2fr] gap-[3px]">
            <Key tone="dark" className="!text-[14px] tracking-wider" onClick={() => onTab('123')} label="Numbers">1 2 3</Key>
            <Key onClick={() => onInsert('_')}><i>a</i><sub className="text-[0.65em]"><i>b</i></sub></Key>
            <Key onClick={() => onInsert('!')}>!<sup className="text-[0.6em] text-[#888] ml-0.5">%</sup></Key>
            <Key onClick={() => onInsert('[')}>[<span className="text-[#aaa]"> ]</span></Key>
            <Key onClick={() => onInsert('{')}>{'{'}<span className="text-[#aaa]"> {'}'}</span></Key>
            <Key onClick={() => onInsert('~')}>~<sup className="text-[0.6em] text-[#888] ml-0.5">:</sup></Key>
            <Key onClick={() => onInsert(',')}>,<sup className="text-[0.6em] text-[#888] ml-0.5">′</sup></Key>
            <Key tone="accent" onClick={onEnter} label="New expression">
              {EnterArrow}
            </Key>
          </div>
        </div>
      )}

      {popup && (
        <div
          role="dialog"
          aria-label="Functions"
          className="absolute left-[24%] right-[20%] bottom-[6px] h-[min(275px,70vh)] z-30 overflow-y-auto rounded-[3px] border border-[#b5b5b5] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.3)] px-[9px] pb-3"
        >
          {FUNCTIONS.map(([group, keys]) => (
            <section key={group}>
              <h4 className="mt-4 mb-2 text-[11.5px] uppercase text-[#666] tracking-[0.01em] font-normal" style={{ fontFamily: UI_FONT }}>{group}</h4>
              <div className="grid grid-cols-3 gap-[4px]">
                {keys.map(([ins, label], i) => (
                  <Key key={i} onClick={() => insert(ins)} className="!text-[14px] !h-[33px]">{label}</Key>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
