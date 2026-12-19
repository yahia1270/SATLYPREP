import { useEffect, useState } from 'react';
import { Loader2, Percent, Save } from 'lucide-react';
import {
  DEFAULT_SALE_SETTINGS,
  SALE_MAX_PERCENT,
  SALE_MIN_PERCENT,
  isSaleLive,
  type SaleAudience,
  type SaleSettings,
} from '../lib/saleSettings.ts';

interface AdminSaleCardProps {
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  onNotice: (msg: string) => void;
  onError: (msg: string | null) => void;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Admin control for the site-wide sale. One sale at a time: a percent off the
 * first payment, applied automatically at checkout (no codes).
 */
export function AdminSaleCard({ apiFetch, onNotice, onError }: AdminSaleCardProps) {
  const [loaded, setLoaded] = useState<SaleSettings | null>(null);
  const [enabled, setEnabled] = useState(DEFAULT_SALE_SETTINGS.enabled);
  const [percent, setPercent] = useState(String(DEFAULT_SALE_SETTINGS.percent));
  const [title, setTitle] = useState(DEFAULT_SALE_SETTINGS.title);
  const [audience, setAudience] = useState<SaleAudience>(DEFAULT_SALE_SETTINGS.audience);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [saving, setSaving] = useState(false);

  const apply = (s: SaleSettings) => {
    setLoaded(s);
    setEnabled(s.enabled);
    setPercent(String(s.percent));
    setTitle(s.title);
    setAudience(s.audience);
    setStartsAt(toLocalInput(s.startsAt));
    setEndsAt(toLocalInput(s.endsAt));
  };

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ settings: SaleSettings }>('/api/admin/sale')
      .then((res) => {
        if (!cancelled && res?.settings) apply(res.settings);
      })
      .catch((err) => {
        if (!cancelled) onError(err instanceof Error ? err.message : 'Failed to load sale.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(percent);
    if (!Number.isInteger(num) || num < SALE_MIN_PERCENT || num > SALE_MAX_PERCENT) {
      onError(`Sale percent must be a whole number from ${SALE_MIN_PERCENT} to ${SALE_MAX_PERCENT}.`);
      return;
    }
    const startIso = fromLocalInput(startsAt);
    const endIso = fromLocalInput(endsAt);
    if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
      onError('The sale must end after it starts.');
      return;
    }
    setSaving(true);
    onError(null);
    try {
      const res = await apiFetch<{ settings: SaleSettings }>('/api/admin/sale', {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          percent: num,
          title: title.trim() || 'Sale',
          audience,
          startsAt: startIso,
          endsAt: endIso,
        }),
      });
      apply(res.settings);
      onNotice(res.settings.enabled ? `Sale saved: ${res.settings.percent}% off.` : 'Sale turned off.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save sale.');
    } finally {
      setSaving(false);
    }
  };

  const live = loaded ? isSaleLive(loaded, new Date()) : false;
  const status = !loaded
    ? 'Loading…'
    : !loaded.enabled
    ? 'Off'
    : live
    ? 'Live now'
    : loaded.startsAt && new Date(loaded.startsAt).getTime() > Date.now()
    ? 'Scheduled'
    : 'Ended';
  const statusTone =
    status === 'Live now'
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
      : status === 'Scheduled'
      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

  const inputClass =
    'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelClass = 'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5';

  return (
    <form
      onSubmit={save}
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Percent className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Sale</span>
            <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusTone}`}>
              {status}
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
            Takes a percent off a student’s first payment. It applies at checkout on its own, with
            no code, and shows in the top banner while it’s live.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          Sale on
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={labelClass} htmlFor="sale-percent">
            Percent off ({SALE_MIN_PERCENT}–{SALE_MAX_PERCENT})
          </label>
          <input
            id="sale-percent"
            type="number"
            min={SALE_MIN_PERCENT}
            max={SALE_MAX_PERCENT}
            step={1}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            className={inputClass}
            required
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="sale-title">
            Banner title
          </label>
          <input
            id="sale-title"
            type="text"
            maxLength={60}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Summer Sale"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="sale-audience">
            Who gets it
          </label>
          <select
            id="sale-audience"
            value={audience}
            onChange={(e) => setAudience(e.target.value as SaleAudience)}
            className={inputClass}
          >
            <option value="everyone">Everyone who hasn’t paid yet</option>
            <option value="new_users">New students only</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass} htmlFor="sale-start">
              Starts (optional)
            </label>
            <input
              id="sale-start"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="sale-end">
              Ends (optional)
            </label>
            <input
              id="sale-end"
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving || !loaded}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save sale
        </button>
      </div>
    </form>
  );
}
