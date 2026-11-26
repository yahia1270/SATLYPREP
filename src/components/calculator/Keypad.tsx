import React, { useState } from 'react';
import { ChevronDown, Delete, Keyboard, Volume2 } from 'lucide-react';

export type KeypadTab = '123' | 'functions' | 'abc';

interface Props {
  tab: KeypadTab;
  onTab: (t: KeypadTab) => void;
  onInsert: (text: string) => void;
  onBackspace: () => void;
  onMove: (delta: number) => void;
  onEnter: () => void;
  onHide?: () => void;
  /** Inserting variables x/y is pointless in the scientific calculator. */
  scientific?: boolean;
}

const MATH = '"Times New Roman", Times, "Liberation Serif", serif';

type KeyDef = [insert: string, label: React.ReactNode];

const sup = (base: string, s: string) => (
  <span>
    {base}
    <sup className="text-[0.7em]">{s}</sup>
  </span>
);

const MAIN_LEFT: KeyDef[] = [
  ['x', <i key="x">x</i>], ['y', <i key="y">y</i>], ['^2', <span key="a2"><i>a</i><sup className="text-[0.7em]">2</sup></span>], ['^', <span key="ab"><i>a</i><sup className="text-[0.7em]"><i>b</i></sup></span>],
  ['(', '('], [')', ')'], ['<', '<'], ['>', '>'],
  ['|', <span key="abs">|<i>a</i>|</span>], [',', ','], ['<=', '≤'], ['>=', '≥'],
];
const MAIN_LEFT_LAST: KeyDef[] = [['sqrt(', '√'], ['π', 'π']];
const SCI_LEFT: KeyDef[] = [
  ['^2', <span key="a2"><i>a</i><sup className="text-[0.7em]">2</sup></span>], ['^', <span key="ab"><i>a</i><sup className="text-[0.7em]"><i>b</i></sup></span>], ['sqrt(', '√'], ['π', 'π'],
  ['(', '('], [')', ')'], ['!', '!'], ['e', <i key="e">e</i>],
  ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['ln(', 'ln'],
  ['abs(', 'abs'], [',', ','], ['log(', 'log'], ['exp(', 'exp'],
];
const NUMS: KeyDef[] = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['/', '÷'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['*', '×'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['-', '−'],
  ['0', '0'], ['.', '.'], ['=', '='], ['+', '+'],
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
  light: 'bg-gradient-to-b from-[#fcfcfc] to-[#f0f0f0] text-[#222] border-[#c9c9c9]',
  mid: 'bg-gradient-to-b from-[#d8d8d8] to-[#c8c8c8] text-[#222] border-[#b3b3b3]',
  dark: 'bg-gradient-to-b from-[#cdcdcd] to-[#bdbdbd] text-[#222] border-[#a9a9a9]',
  accent: 'bg-[#3370d4] text-white border-[#2a5db0]',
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

export function Keypad({ tab, onTab, onInsert, onBackspace, onMove, onEnter, onHide, scientific }: Props) {
  const [shift, setShift] = useState(false);
  const popup = tab === 'functions';
  const insert = (t: string) => {
    onInsert(t);
    if (popup) onTab('123');
  };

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
        <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 1v6H3M7 3 3 7l4 4" /></svg>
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
          {scientific ? (
            <div className="grid grid-cols-4 gap-[3px]">
              {SCI_LEFT.map(([ins, label], i) => (
                <Key key={i} onClick={() => insert(ins)}>{label}</Key>
              ))}
            </div>
          ) : (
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
          )}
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
              <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 1v6H3M7 3 3 7l4 4" /></svg>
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
              <h4 className="mt-4 mb-2 text-[11.5px] uppercase text-[#666] tracking-[0.01em] font-normal" style={{ fontFamily: 'Arial, "Liberation Sans", Helvetica, sans-serif' }}>{group}</h4>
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
