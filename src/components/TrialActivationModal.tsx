import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Mail,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import { getDeviceFingerprintHash } from '../lib/deviceFingerprint.ts';
import { TurnstileWidget } from './TurnstileWidget.tsx';

export function TrialActivationModal() {
  const {
    profile,
    securityStatus,
    securityConfig,
    trialModalOpen,
    closeTrialModal,
    notifyTrialActivated,
    apiFetch,
    refreshAccount,
  } = useAuth();

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trialModalOpen) {
      setTurnstileToken(null);
      setError(null);
      setBusy(false);
    } else {
      setError(null);
      setTurnstileToken(null);
      setTurnstileResetKey((prev) => prev + 1);
    }
  }, [trialModalOpen]);

  if (!trialModalOpen) return null;

  const emailVerified = Boolean(securityStatus.emailVerified && profile?.emailVerified !== false);
  const needsTurnstile = Boolean(securityConfig.turnstileEnabled && securityConfig.turnstileSiteKey);

  const handleClose = () => {
    if (busy) return;
    closeTrialModal();
  };

  const handleActivateTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!emailVerified) {
      setError('Verify your email address before activating your 72-hour free trial.');
      window.dispatchEvent(new CustomEvent('satly:verify-email-required'));
      return;
    }

    if (needsTurnstile && !turnstileToken) {
      setError('Please complete the verification check above before starting your trial.');
      return;
    }

    setBusy(true);
    try {
      const deviceFingerprintHash = await getDeviceFingerprintHash().catch(() => null);
      await apiFetch('/api/account/trial/start', {
        method: 'POST',
        body: JSON.stringify({
          turnstileToken: turnstileToken || undefined,
          deviceFingerprintHash: deviceFingerprintHash || undefined,
        }),
      });
      await refreshAccount();
      await notifyTrialActivated();
      closeTrialModal();
    } catch (err) {
      setTurnstileToken(null);
      setTurnstileResetKey((prev) => prev + 1);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not activate your 3-day free trial right now. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={() => !busy && handleClose()}
    >
      <EscapeToClose enabled={!busy} onClose={handleClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trial-activation-title"
        className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="trial-activation-title"
                className="text-base font-display font-bold text-slate-900 dark:text-white"
              >
                Start Your 3-Day Free Trial
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                72 hours of full SatlyPrep Pro · No credit card or phone needed
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            aria-label="Close free trial modal"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleActivateTrial} className="space-y-4">
          <ul className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2 text-xs text-slate-700 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>Full Pro access for 72 hours from activation (automatically expires—no auto-charge)</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>Unlimited Question Bank, Timed Questions (FLASH), and Full-Length Tests</span>
            </li>
            <li className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                Verified account:{' '}
                <span className="font-semibold text-slate-900 dark:text-white">
                  {profile?.email || 'Verified email required'}
                </span>
              </span>
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>One free trial per student email address · Zero payment info required</span>
            </li>
          </ul>

          {needsTurnstile && (
            <TurnstileWidget
              siteKey={securityConfig.turnstileSiteKey}
              action="trial_start"
              resetKey={turnstileResetKey}
              onTokenChange={setTurnstileToken}
              onLoadError={(msg) => {
                if (msg) setError(msg);
              }}
            />
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleClose}
              className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !emailVerified || (needsTurnstile && !turnstileToken)}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              <Sparkles className="h-4 w-4" />
              <span>{busy ? 'Activating Trial...' : 'Start 72-Hour Free Trial'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
