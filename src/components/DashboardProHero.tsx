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
    <section className="relative rounded-2xl border border-sky-100/90 dark:border-slate-800 bg-gradient-to-br from-white via-sky-50/50 to-blue-50/40 dark:from-slate-900 dark:via-slate-900/95 dark:to-blue-950/20 p-6 sm:p-8 shadow-sm overflow-hidden">
      {/* Subtle background ambient glow */}
      <div className="absolute top-0 right-0 -mr-16 -mt-16 w-80 h-80 rounded-full bg-amber-300/15 dark:bg-amber-400/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-60 h-60 rounded-full bg-sky-300/15 dark:bg-sky-500/10 blur-2xl pointer-events-none" />

      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6 sm:gap-8">
        {/* Left Column: Heading, Value Props, and CTA */}
        <div className="max-w-xl space-y-4">
          <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white">
            Reach your score goal 4× faster with Pro
          </h2>

          <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
            <li className="flex items-center gap-2.5">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600 dark:bg-sky-950/80 dark:text-sky-400">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
              <span>Unlock all Question Bank questions</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600 dark:bg-sky-950/80 dark:text-sky-400">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
              <span>Unlimited Timed Questions (FLASH) &amp; step-by-step explanations</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600 dark:bg-sky-950/80 dark:text-sky-400">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
              <span>All full-length practice tests &amp; mistake review</span>
            </li>
          </ul>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleClaim}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-slate-950 font-semibold text-sm transition-all duration-150 shadow-sm hover:shadow cursor-pointer"
            >
              <span>View plans</span>
              <span className="bg-slate-950/90 text-amber-300 text-xs font-bold px-2 py-0.5 rounded-full shadow-inner">
                {badgeText}
              </span>
              <ChevronRight className="h-4 w-4 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Right Column: Whimsical Golden PRO Crown Emblem & Mascot Graphic */}
        <div className="relative shrink-0 flex items-center justify-center w-full md:w-64 h-48 md:h-52 select-none">
          {/* Decorative soft landscape & mascot graphic */}
          <div className="relative w-56 h-44 flex items-center justify-center">
            {/* Soft decorative hill/cloud shapes */}
            <svg
              className="absolute inset-0 w-full h-full opacity-70 dark:opacity-40"
              viewBox="0 0 240 180"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <ellipse cx="60" cy="150" rx="90" ry="40" fill="#99D5CA" fillOpacity="0.4" />
              <ellipse cx="190" cy="140" rx="80" ry="50" fill="#75C3B3" fillOpacity="0.3" />
              <path
                d="M10 160C40 120 100 130 150 160C190 140 220 150 240 170H0L10 160Z"
                fill="#CBE8E1"
                fillOpacity="0.3"
              />
            </svg>

            {/* Glowing Golden PRO Badge Pill */}
            <div className="relative z-10 flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-gradient-to-r from-amber-200 via-amber-300 to-amber-400 dark:from-amber-400 dark:via-amber-300 dark:to-amber-500 text-amber-950 shadow-lg shadow-amber-400/25 border-2 border-amber-100/80">
              {/* Crown Icon */}
              <svg
                className="w-7 h-7 text-amber-900 fill-amber-800 drop-shadow-xs"
                viewBox="0 0 24 24"
              >
                <path d="M5 16L3 5L8.5 10L12 4L15.5 10L21 5L19 16H5ZM19 19C19 19.5523 18.5523 20 18 20H6C5.44772 20 5 19.5523 5 19V17H19V19Z" />
              </svg>
              {/* PRO text */}
              <span className="font-display font-black text-2xl tracking-tight text-amber-950">
                PRO
              </span>
            </div>

            {/* Cute Blue Blob Mascot peeking below badge */}
            <div className="absolute bottom-2 z-20 flex flex-col items-center">
              <svg className="w-12 h-10 drop-shadow-md" viewBox="0 0 50 40" fill="none">
                <path
                  d="M25 5C14 5 6 14 6 24C6 32 14 36 25 36C36 36 44 32 44 24C44 14 36 5 25 5Z"
                  fill="#38BDF8"
                />
                {/* Eyes */}
                <ellipse cx="20" cy="20" rx="2" ry="3" fill="#0C4A6E" />
                <ellipse cx="30" cy="20" rx="2" ry="3" fill="#0C4A6E" />
                {/* Cheerful mouth */}
                <path
                  d="M22 25C23.5 27 26.5 27 28 25"
                  stroke="#0C4A6E"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
