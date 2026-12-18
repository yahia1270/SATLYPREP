import React, { useEffect, useState } from 'react';
import { Tag } from 'lucide-react';
import { calculateTimeRemaining } from '../lib/promoCountdown.ts';

/** Ticks once a second and returns the real time left until the sale ends (null: no end date or over). */
export function useSaleTimeLeft(endsAt: string | null | undefined) {
  const [left, setLeft] = useState(() => calculateTimeRemaining(endsAt));
  useEffect(() => {
    setLeft(calculateTimeRemaining(endsAt));
    if (!endsAt) return;
    const timer = window.setInterval(() => setLeft(calculateTimeRemaining(endsAt)), 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  return left;
}

/** "23h 12m", "12m 04s" or "2d 5h": whichever fits the time that is left. */
export function formatTimeLeft(t: { hours: number; minutes: number; seconds: number }): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  if (t.hours >= 24) return `${Math.floor(t.hours / 24)}d ${t.hours % 24}h`;
  if (t.hours >= 1) return `${t.hours}h ${pad(t.minutes)}m`;
  return `${t.minutes}m ${pad(t.seconds)}s`;
}

/** The old price struck through, then the sale price: "$10  $5". */
export function SalePrice({
  original,
  sale,
  className = '',
}: {
  original: string;
  sale: string;
  className?: string;
}) {
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 ${className}`}>
      <s className="text-[0.7em] font-medium text-slate-400 dark:text-slate-400 decoration-rose-500/70" aria-label={`Was ${original}`}>
        {original}
      </s>
      <span aria-label={`Now ${sale}`}>{sale}</span>
    </span>
  );
}

/** "50% off · ends in 23h 12m". The countdown only shows when the sale has a real end date. */
export function SaleBadge({
  percent,
  endsAt,
  className = '',
}: {
  percent: number;
  endsAt: string | null;
  className?: string;
}) {
  const left = useSaleTimeLeft(endsAt);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 ${className}`}
    >
      <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{percent}% off</span>
      {left && (
        <>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">ends in {formatTimeLeft(left)}</span>
        </>
      )}
    </span>
  );
}
