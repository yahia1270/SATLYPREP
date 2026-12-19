import React, { useCallback, useEffect, useState } from 'react';
import { Fingerprint, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { FRAMED_PASSKEY_MESSAGE, describePasskeyError, isFramedPage } from '../lib/passkeyErrors.ts';

interface PasskeyItem {
  id: number;
  name: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

/**
 * Admin passkeys (WebAuthn): register Windows Hello, Touch ID, a phone or a security key as a
 * second way to pass the 2FA step. Needs authenticator-app 2FA on and a fully unlocked session.
 */
export function AdminPasskeysPanel() {
  const { apiFetch, refreshAccount } = useAuth();
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const supported = typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function';
  const framed = isFramedPage();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ passkeys: PasskeyItem[] }>('/api/auth/passkeys');
      setPasskeys(data.passkeys || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load passkeys.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { startRegistration } = await import('@simplewebauthn/browser');
      const { options } = await apiFetch<{
        options: Parameters<typeof startRegistration>[0]['optionsJSON'];
      }>('/api/auth/passkeys/register/options', { method: 'POST' });
      const response = await startRegistration({ optionsJSON: options });
      await apiFetch('/api/auth/passkeys/register/verify', {
        method: 'POST',
        body: JSON.stringify({ response, name: name.trim() || undefined }),
      });
      setName('');
      setFeedback('Passkey added. You can now use it at the 2FA step when you sign in.');
      await Promise.all([load(), refreshAccount()]);
    } catch (err) {
      setError(describePasskeyError(err, 'setup'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: number) => {
    setRemovingId(id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/auth/passkeys/${id}`, { method: 'DELETE' });
      setFeedback('Passkey removed.');
      await Promise.all([load(), refreshAccount()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove passkey.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div>
        <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Fingerprint className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          <span>Passkeys</span>
        </h4>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Use Windows Hello, Touch ID, your phone or a security key instead of typing the 6-digit code.
          Your authenticator app and backup codes still work. Turning off 2FA removes all passkeys.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">Loading passkeys...</div>
      ) : passkeys.length > 0 ? (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {passkeys.map((p) => (
            <div key={p.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{p.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Added {new Date(p.createdAt).toLocaleDateString()} ·{' '}
                  {p.lastUsedAt ? `Last used ${new Date(p.lastUsedAt).toLocaleString()}` : 'Never used'}
                  {p.backedUp ? ' · Synced' : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={removingId === p.id}
                onClick={() => handleRemove(p.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                <span>{removingId === p.id ? 'Removing...' : 'Remove'}</span>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">No passkeys yet.</div>
      )}

      {framed ? (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
          <p>{FRAMED_PASSKEY_MESSAGE}</p>
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold underline"
          >
            Open in a new tab
          </a>
        </div>
      ) : supported ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Passkey name"
            type="text"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (optional), e.g. Office PC"
            className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{busy ? 'Waiting for device...' : 'Add passkey'}</span>
          </button>
        </div>
      ) : (
        <div className="text-[11px] text-amber-700 dark:text-amber-300">
          This browser does not support passkeys.
        </div>
      )}
    </div>
  );
}
