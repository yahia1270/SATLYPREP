import React from 'react';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import { ArrowRight, Check, Crown, Mail, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from './SidebarLayout.tsx';
import { getStartingPriceEgp } from '../lib/subscriptionPlans.ts';

interface UpgradePromptModalProps {
  onNavigate: (route: NavRoute) => void;
}

export function UpgradePromptModal({ onNavigate }: UpgradePromptModalProps) {
  const {
    profile,
    monthlyPriceEgp,
    upgradePrompt,
    dismissUpgradePrompt,
    openTrialModal,
  } = useAuth();

  if (!upgradePrompt) return null;

  const canActivateTrial = Boolean(
    profile && !profile.trialUsed && profile.trialEligible !== false
  );

  const handleClose = () => {
    dismissUpgradePrompt();
  };

  const handleActivateTrial = () => {
    dismissUpgradePrompt();
    openTrialModal();
  };

  const handleSubscribeNow = () => {
    dismissUpgradePrompt();
    onNavigate('subscribe');
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <EscapeToClose onClose={handleClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="satly-upgrade-title"
        className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-6 pb-4 bg-gradient-to-br from-blue-600/10 via-amber-500/5 to-transparent border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800/70 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="satly-upgrade-title"
                className="text-lg font-display font-bold text-slate-900 dark:text-white"
              >
                Unlock SatlyPrep Pro
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Starting at {getStartingPriceEgp(new Date(), monthlyPriceEgp).toLocaleString()} EGP · Practice without daily limits
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close upgrade popup"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {upgradePrompt.message}
          </p>

          <ul className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Unlimited Question Bank practice &amp; progress insights
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Unlimited Timed Questions (FLASH)
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Clear step-by-step answer explanations
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Unlimited saved questions &amp; all Full-Length Tests
            </li>
          </ul>

          <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 p-3.5 text-xs text-slate-700 dark:text-slate-200 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Pay via Paymob, InstaPay, or Telda</span>
            </div>
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">
              Payment can also be done through <span className="font-semibold">InstaPay</span> or{' '}
              <span className="font-semibold">Telda</span>. Contact{' '}
              <a
                href="mailto:satlysupport@gmail.com"
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                satlysupport@gmail.com
              </a>{' '}
              to activate Premium on your account.
            </p>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            {canActivateTrial && (
              <button
                type="button"
                onClick={handleActivateTrial}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                <span>Activate 3-Day Free Trial</span>
              </button>
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubscribeNow}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <span>Subscribe</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
