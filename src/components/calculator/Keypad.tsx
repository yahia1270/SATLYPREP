import React from 'react';
import { ChevronDown, CornerDownLeft, Delete } from 'lucide-react';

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

const MAIN_LEFT: Array<[string, string, string?]> = [
  ['x', 'x'], ['y', 'y'], ['^2', 'a²'], ['^', 'aᵇ'],
  ['(', '('], [')', ')'], ['<', '<'], ['>', '>'],
  ['|', '|a|'], [',', ','], ['<=', '≤'], ['>=', '≥'],
  ['sqrt(', '√'], ['π', 'π'], ['', ''], ['', ''],
];
const SCI_LEFT: Array<[string, string]> = [
  ['^2', 'a²'], ['^', 'aᵇ'], ['sqrt(', '√'], ['π', 'π'],
  ['(', '('], [')', ')'], ['!', '!'], ['e', 'e'],
  ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['ln(', 'ln'],
  ['abs(', 'abs'], [',', ','], ['log(', 'log'], ['exp(', 'exp'],
];
const NUMS: Array<[string, string]> = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['/', '÷'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['*', '×'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['-', '−'],
  ['0', '0'], ['.', '.'], ['=', '='], ['+', '+'],
];

const FUNCTIONS: Array<[string, Array<[string, string]>]> = [
  ['Trig', [['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['csc(', 'csc'], ['sec(', 'sec'], ['cot(', 'cot']]],
  ['Inverse trig', [['arcsin(', 'sin⁻¹'], ['arccos(', 'cos⁻¹'], ['arctan(', 'tan⁻¹']]],
  ['Roots & logs', [['sqrt(', '√'], ['cbrt(', '∛'], ['nthroot(', 'ⁿ√'], ['ln(', 'ln'], ['log(', 'log'], ['exp(', 'exp']]],
  ['Numbers', [['abs(', 'abs'], ['round(', 'round'], ['floor(', 'floor'], ['ceil(', 'ceil'], ['sign(', 'sign'], ['mod(', 'mod'], ['gcd(', 'gcd'], ['lcm(', 'lcm']]],
  ['Counting', [['nCr(', 'nCr'], ['nPr(', 'nPr'], ['!', 'n!']]],
  ['Statistics', [['mean(', 'mean'], ['median(', 'median'], ['stdev(', 'stdev'], ['stdevp(', 'stdevp'], ['sum(', 'sum'], ['count(', 'count'], ['min(', 'min'], ['max(', 'max']]],
];

const LETTER_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

function Key({
  children,
  onClick,
  tone = 'plain',
  className = '',
  label,
  serif,
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: 'plain' | 'light' | 'accent' | 'dark';
  className?: string;
  label?: string;
  serif?: boolean;
}) {
  const bg =
    tone === 'light' ? 'bg-white text-[#1b1b1b]' : tone === 'accent' ? 'bg-[#3e73cc] text-white' : tone === 'dark' ? 'bg-[#c3c6cb] text-[#1b1b1b]' : 'bg-[#eceef0] text-[#1b1b1b]';
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`h-10 min-w-[2.5rem] px-1.5 rounded-[5px] text-[16px] shadow-[0_1px_0_rgba(0,0,0,0.28)] active:translate-y-px active:shadow-none ${bg} ${className}`}
      style={serif ? { fontFamily: '"Times New Roman", Times, serif', fontStyle: 'italic' } : undefined}
    >
      {children}
    </button>
  );
}

export function Keypad({ tab, onTab, onInsert, onBackspace, onMove, onEnter, onHide, scientific }: Props) {
  const left = scientific ? SCI_LEFT : MAIN_LEFT;
  return (
    // mousedown must not steal focus from the expression being edited
    <div className="border-t border-[#b9bcc2] bg-[#d9dce0] px-2 pt-1.5 pb-2 select-none" onMouseDown={(e) => e.preventDefault()}>
      <div className="flex items-center gap-1 mb-1.5" role="tablist" aria-label="Keypad">
        {(['123', 'functions', 'abc'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => onTab(t)}
            className={`px-3 h-7 rounded-md text-[13px] ${tab === t ? 'bg-white font-semibold shadow-sm' : 'text-[#333] hover:bg-[#e6e8eb]'}`}
          >
            {t === 'abc' ? 'ABC' : t}
          </button>
        ))}
        {onHide && (
          <button type="button" onClick={onHide} aria-label="Hide keypad" className="ml-auto h-7 w-8 flex items-center justify-center rounded-md hover:bg-[#e6e8eb]">
            <ChevronDown className="h-5 w-5" />
          </button>
        )}
      </div>

      {tab === '123' && (
        <div className="flex gap-2.5 justify-center">
          <div className="grid grid-cols-4 gap-1">
            {left.map(([ins, label], i) =>
              label ? (
                <Key key={`${label}${i}`} onClick={() => onInsert(ins)} serif={/^[xy]$|a/.test(label) || label === 'e'} tone="plain">
                  {label}
                </Key>
              ) : (
                <span key={i} />
              )
            )}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {NUMS.map(([ins, label], i) => (
              <Key key={`${label}${i}`} onClick={() => onInsert(ins)} tone={/[0-9.]/.test(label) ? 'light' : 'plain'}>
                {label}
              </Key>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1 content-start">
            <Key onClick={() => onTab('functions')} tone="dark" className="col-span-2 !text-[13px] font-semibold">
              functions
            </Key>
            <Key onClick={() => onMove(-1)} label="Move cursor left" tone="dark">←</Key>
            <Key onClick={() => onMove(1)} label="Move cursor right" tone="dark">→</Key>
            <Key onClick={onBackspace} label="Backspace" tone="dark"><Delete className="h-4 w-4 mx-auto" /></Key>
            <Key onClick={onEnter} label="New expression" tone="accent"><CornerDownLeft className="h-4 w-4 mx-auto" /></Key>
          </div>
        </div>
      )}

      {tab === 'functions' && (
        <div className="flex gap-2.5">
          <div className="flex-1 grid gap-x-4 gap-y-1.5 grid-cols-2 @[560px]:grid-cols-3">
            {FUNCTIONS.map(([group, keys]) => (
              <div key={group}>
                <div className="text-[10px] uppercase tracking-wide text-[#555] mb-0.5">{group}</div>
                <div className="flex flex-wrap gap-1">
                  {keys.map(([ins, label]) => (
                    <Key key={label} onClick={() => onInsert(ins)} tone="light" serif={false} className="!h-8 !text-[14px]">
                      {label}
                    </Key>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1 content-start">
            <Key onClick={() => onMove(-1)} label="Move cursor left" tone="dark">←</Key>
            <Key onClick={() => onMove(1)} label="Move cursor right" tone="dark">→</Key>
            <Key onClick={onBackspace} label="Backspace" tone="dark"><Delete className="h-4 w-4 mx-auto" /></Key>
            <Key onClick={onEnter} label="New expression" tone="accent"><CornerDownLeft className="h-4 w-4 mx-auto" /></Key>
          </div>
        </div>
      )}

      {tab === 'abc' && (
        <div className="flex flex-col items-center gap-1">
          {LETTER_ROWS.map((row, ri) => (
            <div key={row} className="flex gap-1">
              {row.split('').map((ch) => (
                <Key key={ch} onClick={() => onInsert(ch)} tone="light" serif className="!min-w-[2.2rem] !px-0">
                  {ch}
                </Key>
              ))}
              {ri === 2 && (
                <Key onClick={onBackspace} label="Backspace" tone="dark" className="!min-w-[3rem]"><Delete className="h-4 w-4 mx-auto" /></Key>
              )}
            </div>
          ))}
          <div className="flex gap-1">
            <Key onClick={() => onTab('123')} tone="dark" className="!min-w-[3.5rem] !text-[13px]">123</Key>
            <Key onClick={() => onInsert(',')}>,</Key>
            <Key onClick={() => onInsert('_')}>_</Key>
            <Key onClick={() => onInsert('(')}>(</Key>
            <Key onClick={() => onInsert(')')}>)</Key>
            <Key onClick={() => onMove(-1)} label="Move cursor left" tone="dark">←</Key>
            <Key onClick={() => onMove(1)} label="Move cursor right" tone="dark">→</Key>
            <Key onClick={onEnter} label="New expression" tone="accent" className="!min-w-[3rem]"><CornerDownLeft className="h-4 w-4 mx-auto" /></Key>
          </div>
        </div>
      )}
    </div>
  );
}
