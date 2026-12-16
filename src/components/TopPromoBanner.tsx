import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Tag } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCurrency } from '../hooks/useCurrency.ts';
import { PENDING_PROMO_STORAGE_KEY } from './NewsPopupModal.tsx';
import type { NavRoute } from './SidebarLayout.tsx';
import { calculateTimeRemaining, type TimeRemaining } from '../lib/promoCountdown.ts';

interface TopPromoBannerProps {
  onNavigate: (route: NavRoute) => void;
}

export function TopPromoBanner({ onNavigate }: TopPromoBannerProps) {
  const { activePromo, isPremium } = useAuth();
  const { priceText } = useCurrency();
  const [timeLeft, setTimeLeft] = useState<TimeRemaining | null>(() =>
    calculateTimeRemaining(activePromo?.expiresAt ?? null)
  );

  useEffect(() => {
    if (!activePromo || isPremium) return;

    setTimeLeft(calculateTimeRemaining(activePromo.expiresAt));
    const timer = window.setInterval(() => {
      setTimeLeft(calculateTimeRemaining(activePromo.expiresAt));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activePromo, isPremium]);

  const discountText = useMemo(() => {
    if (!activePromo) return '';
    if (activePromo.discountPercent) return `${activePromo.discountPercent}% off`;
    return activePromo.formattedDiscount.toLowerCase();
  }, [activePromo]);

  const titlePrefix = useMemo(() => {
    if (!activePromo?.title) return 'Special Offer';
    // Strip trailing discount phrase if already part of title so we highlight it cleanly
    const cleaned = activePromo.title
      .replace(/\s*\b\d+%\s*(off)?\b/gi, '')
      .replace(/\s*\b\d+\s*egp\s*(off)?\b/gi, '')
      .trim();
    return cleaned || 'Special Offer';
  }, [activePromo]);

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

  const pad = (n: number) => n.toString().padStart(2, '0');

  return (
    <div
      className="w-full bg-slate-900 text-white border-b border-white/10 px-4 py-2 text-xs select-none"
      role="banner"
      aria-label="Promotional Announcement"
    >
      <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-100">
          <Tag className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span>{titlePrefix}</span>
          <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
          <span className="text-amber-500 font-semibold">{priceText(discountText)}</span>
        </span>
        {timeLeft && (
          <>
            <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              Ends in {pad(timeLeft.hours)}:{pad(timeLeft.minutes)}:{pad(timeLeft.seconds)}
            </span>
          </>
        )}
        <button
          type="button"
          onClick={handleClaim}
          className="inline-flex items-center gap-0.5 font-semibold text-blue-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>Get {priceText(discountText)}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
