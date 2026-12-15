import React from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCurrency } from '../hooks/useCurrency.ts';
import { PENDING_PROMO_STORAGE_KEY } from './NewsPopupModal.tsx';
import type { NavRoute } from './SidebarLayout.tsx';

interface DashboardProHeroProps {
  onNavigate: (route: NavRoute) => void;
}

export function DashboardProHero({ onNavigate }: DashboardProHeroProps) {
  const { activePromo, isPremium } = useAuth();
  const { priceText } = useCurrency();

  if (!activePromo || isPremium) {
    return null;
  }

  const handleClaim = () => {
    try {
      window.localStorage.setItem(PENDING_PROMO_STORAGE_KEY, activePromo.code);
    } catch {
      // Ignore storage errors
    }
    onNavigate('subscribe');
  };

  const badgeText = priceText(activePromo.formattedDiscount || '50% Off');

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-xl space-y-3">
          <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
            SatlyPrep Pro · {badgeText}
          </p>
          <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            Reach your score goal faster with Pro
          </h2>

          <ul className="space-y-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>Unlock all Question Bank questions across Reading, Writing &amp; Math</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>Unlimited Timed Questions (FLASH) &amp; step-by-step explanations</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>Full access to every full-length practice test &amp; mistake review</span>
            </li>
          </ul>
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleClaim}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>View plans ({badgeText})</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
