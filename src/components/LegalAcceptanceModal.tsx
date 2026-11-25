import React, { useState } from 'react';
import { FileText, Loader2, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { LEGAL_EFFECTIVE_DATE_LABEL } from '../lib/legal.ts';

/**
 * Blocking popup for signed-in users who haven't accepted the current Terms & Conditions and
 * Privacy Policy (existing users, Google sign-ins that skipped the sign-up form, or after a
 * version bump). They must either agree or delete their account; signing out is also allowed.
 */
export function LegalAcceptanceModal() {
  const { profile, legalStatus, acceptLegal, deleteAccount, signOut } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<'accept' | 'delete' | 'signout' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');

  if (!profile || !legalStatus?.needsAcceptance) return null;
  const isUpdate = Boolean(legalStatus.acceptedVersion);

  const run = async (kind: 'accept' | 'delete' | 'signout', fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-accept-title"
        className="modal-panel w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-5"
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <ShieldCheck className="h-4 w-4" /> Action needed
          </div>
          <h2 id="legal-accept-title" className="text-xl font-display font-bold text-slate-900 dark:text-white">
            {isUpdate ? 'We’ve updated our Terms and Privacy Policy' : 'Please review our Terms and Privacy Policy'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            To keep using SatlyPrep, please read and agree to our Terms &amp; Conditions and Privacy
            Policy (effective {LEGAL_EFFECTIVE_DATE_LABEL}). They explain what you can expect from
            us, what data we collect, and how you can delete it. If you don’t agree, you can delete
            your account.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-2">
          {(
            [
              ['#terms', 'Terms & Conditions'],
              ['#privacy', 'Privacy Policy'],
            ] as const
          ).map(([href, label]) => (
            <a
              key={href}
              href={`/${href}`}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4" /> Read {label}
            </a>
          ))}
        </div>

        <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            I have read and agree to the Terms &amp; Conditions and the Privacy Policy. I am 18 or
            older, or my parent or guardian has agreed to them for me.
          </span>
        </label>

        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!agreed || busy !== null}
          onClick={() => run('accept', acceptLegal)}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold"
        >
          {busy === 'accept' && <Loader2 className="h-4 w-4 animate-spin" />}
          Agree and continue
        </button>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {!confirmingDelete ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:underline"
              >
                <Trash2 className="h-4 w-4" /> I don’t agree — delete my account
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => run('signout', signOut)}
                className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:underline"
              >
                {busy === 'signout' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                Decide later (sign out)
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 p-3 space-y-2.5">
              <p className="text-sm text-rose-800 dark:text-rose-200">
                This permanently deletes your account, progress, notes, bookmarks and subscription.
                Any active paid pass ends and isn’t refunded automatically — contact support first
                if you want to ask for a refund. Type <strong>DELETE</strong> to confirm.
              </p>
              <input
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                aria-label="Type DELETE to confirm account deletion"
                className="w-full px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deleteText.trim() !== 'DELETE' || busy !== null}
                  onClick={() => run('delete', deleteAccount)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {busy === 'delete' && <Loader2 className="h-4 w-4 animate-spin" />}
                  Delete my account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDelete(false);
                    setDeleteText('');
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
