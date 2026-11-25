import React, { useState } from 'react';

type Op = '+' | '-' | '*' | '/';

/** Classic four-function calculator: C, ±, %, ÷ × − +, digits, decimal point, =. */
export function FourFunction() {
  const [display, setDisplay] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<Op | null>(null);
  const [fresh, setFresh] = useState(true); // next digit starts a new number
  const [expr, setExpr] = useState('');

  const show = (v: number) => {
    if (!Number.isFinite(v)) return 'Error';
    const s = String(Number(v.toPrecision(12)));
    return s.length > 14 ? v.toExponential(6) : s;
  };
  const apply = (a: number, b: number, o: Op) => (o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : b === 0 ? NaN : a / b);
  const current = () => (display === 'Error' ? 0 : Number(display));

  const digit = (d: string) => {
    if (display === 'Error') return reset(d);
    if (fresh) {
      setDisplay(d === '.' ? '0.' : d);
      setFresh(false);
    } else if (d === '.' ? !display.includes('.') : display.replace(/[-.]/g, '').length < 12) {
      setDisplay(display === '0' && d !== '.' ? d : display + d);
    }
  };
  const reset = (d = '0') => {
    setDisplay(d);
    setAcc(null);
    setOp(null);
    setFresh(d === '0');
    setExpr('');
  };
  const operator = (o: Op) => {
    const cur = current();
    const result = acc !== null && op && !fresh ? apply(acc, cur, op) : cur;
    setAcc(result);
    setDisplay(show(result));
    setOp(o);
    setFresh(true);
    setExpr(`${show(result)} ${o === '*' ? '×' : o === '/' ? '÷' : o === '-' ? '−' : '+'}`);
  };
  const equals = () => {
    if (acc === null || !op) return;
    const result = apply(acc, current(), op);
    setExpr('');
    setDisplay(show(result));
    setAcc(null);
    setOp(null);
    setFresh(true);
  };

  const keys: Array<[string, () => void, string?]> = [
    ['C', () => reset(), 'bg-[#e0e0e0]'],
    ['±', () => setDisplay(display === 'Error' || display === '0' ? display : display.startsWith('-') ? display.slice(1) : `-${display}`), 'bg-[#e0e0e0]'],
    ['%', () => setDisplay(show(current() / 100)), 'bg-[#e0e0e0]'],
    ['÷', () => operator('/'), 'bg-[#3e73cc] text-white'],
    ['7', () => digit('7')], ['8', () => digit('8')], ['9', () => digit('9')],
    ['×', () => operator('*'), 'bg-[#3e73cc] text-white'],
    ['4', () => digit('4')], ['5', () => digit('5')], ['6', () => digit('6')],
    ['−', () => operator('-'), 'bg-[#3e73cc] text-white'],
    ['1', () => digit('1')], ['2', () => digit('2')], ['3', () => digit('3')],
    ['+', () => operator('+'), 'bg-[#3e73cc] text-white'],
    ['0', () => digit('0'), 'col-span-2'], ['.', () => digit('.')],
    ['=', equals, 'bg-[#3e73cc] text-white'],
  ];

  return (
    <div
      className="h-full flex flex-col bg-[#f2f2f2] p-3 gap-3 outline-none"
      tabIndex={0}
      onKeyDown={(e) => {
        if (/^[0-9.]$/.test(e.key)) digit(e.key);
        else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') operator(e.key);
        else if (e.key === 'Enter' || e.key === '=') equals();
        else if (e.key === 'Backspace') setDisplay(display.length > 1 && display !== 'Error' ? display.slice(0, -1) : '0');
        else if (e.key === 'Escape' || e.key.toLowerCase() === 'c') reset();
        else return;
        e.preventDefault();
      }}
    >
      <div className="rounded-lg bg-white border border-[#d4d4d4] px-4 py-3 text-right shadow-inner">
        <div className="h-5 text-[13px] text-[#777] tabular-nums">{expr}</div>
        <output className="block text-[40px] leading-tight tabular-nums text-[#111] overflow-hidden" aria-live="polite">
          {display}
        </output>
      </div>
      <div className="flex-1 grid grid-cols-4 gap-2 min-h-0 max-w-md w-full mx-auto">
        {keys.map(([label, onClick, cls], i) => (
          <button
            key={`${label}${i}`}
            type="button"
            onClick={onClick}
            className={`rounded-lg text-[22px] shadow-[0_1px_0_rgba(0,0,0,0.25)] active:translate-y-px ${cls?.includes('bg-') ? '' : 'bg-white'} ${cls ?? ''}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
