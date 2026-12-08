import React, { useState } from 'react';
import Papa from 'papaparse';
import { Tags, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface SkillTagImportResult {
  dryRun: boolean;
  totalRows: number;
  updated: number;
  wouldUpdate: number;
  unchanged: number;
  notFound: string[];
  notFoundCount: number;
  errors: Array<{ row: number; code?: string; message: string }>;
  errorCount: number;
}

type SkillTagRow = { code: string; skillTag?: string; expectedTimeSec?: string };

/** Reads code + skillTag / expectedTimeSec (camelCase or snake_case headers). */
export function toSkillTagRows(raw: Array<Record<string, unknown>>): SkillTagRow[] {
  return raw.map((r) => {
    const out: SkillTagRow = { code: String(r.code ?? '').trim() };
    const tag = r.skillTag ?? r.skill_tag;
    const time = r.expectedTimeSec ?? r.expected_time_sec;
    if (tag !== undefined) out.skillTag = String(tag);
    if (time !== undefined) out.expectedTimeSec = String(time);
    return out;
  });
}

/**
 * Admin upload that sets only skill tags and expected times, matched by question code.
 * Always previews first (dry run), then applies on confirm.
 */
export function AdminSkillTagImport() {
  const { apiFetch } = useAuth();
  const [rows, setRows] = useState<SkillTagRow[]>([]);
  const [result, setResult] = useState<SkillTagImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (nextRows: SkillTagRow[], dryRun: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<SkillTagImportResult>('/api/admin/questions/skill-tags', {
        method: 'POST',
        body: JSON.stringify({ rows: nextRows, dryRun }),
      });
      setResult(res);
      if (!dryRun) setRows([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Skill tag import failed.');
    } finally {
      setBusy(false);
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setResult(null);
    setError(null);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      complete: (parsed) => {
        const next = toSkillTagRows(parsed.data as Array<Record<string, unknown>>);
        setRows(next);
        if (next.length > 0) void send(next, true);
      },
      error: (err) => setError(err.message),
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Tags className="h-4 w-4 text-blue-600" />
            <span>Skill Tags &amp; Expected Times</span>
          </h3>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            CSV columns: <span className="font-mono">code, skillTag, expectedTimeSec</span>. Only these two fields change.
            A blank cell clears the value (topic name and default SAT pace are used instead).
          </p>
        </div>
        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
          <Upload className="h-3.5 w-3.5" />
          <span>{busy ? 'Checking…' : 'Choose CSV'}</span>
          <input type="file" accept=".csv" onChange={onFile} className="hidden" disabled={busy} />
        </label>
      </div>

      {error && <p className="text-rose-600 dark:text-rose-400">{error}</p>}

      {result && (
        <div className="space-y-2">
          <p className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
            {result.dryRun
              ? `${result.totalRows} rows: ${result.wouldUpdate} would change, ${result.unchanged} unchanged, ${result.notFoundCount} unknown codes, ${result.errorCount} errors.`
              : `Updated ${result.updated} questions (${result.unchanged} unchanged, ${result.notFoundCount} unknown codes, ${result.errorCount} errors).`}
          </p>
          {result.errors.length > 0 && (
            <ul className="max-h-32 overflow-y-auto space-y-0.5 text-rose-600 dark:text-rose-400">
              {result.errors.map((er) => (
                <li key={`${er.row}-${er.code ?? ''}`}>
                  Row {er.row}
                  {er.code ? ` (${er.code})` : ''}: {er.message}
                </li>
              ))}
            </ul>
          )}
          {result.notFound.length > 0 && (
            <p className="text-amber-700 dark:text-amber-300 break-words">
              Unknown codes: {result.notFound.slice(0, 30).join(', ')}
              {result.notFoundCount > 30 ? '…' : ''}
            </p>
          )}
          {result.dryRun && result.wouldUpdate > 0 && rows.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void send(rows, false)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold"
            >
              {busy ? 'Applying…' : `Apply ${result.wouldUpdate} changes`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
