import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Tag } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCurrency } from '../hooks/useCurrency.ts';
import { PENDING_PROMO_STORAGE_KEY } from './NewsPopupModal.tsx';
import type { NavRoute } from './SidebarLayout.tsx';

interface TopPromoBannerProps {
  onNavigate: (route: NavRoute) => void;
}

interface TimeRemaining {
  hours: number;
  minutes: number;
  seconds: number;
}

function calculateTimeRemaining(expiresAtStr: string | null): TimeRemaining {
  const now = Date.now();
  if (expiresAtStr) {
    const target = new Date(expiresAtStr).getTime();
    const diff = target - now;
    if (diff > 0) {
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      return { hours, minutes, seconds };
    }
  }

  // Fallback: Countdown towards midnight local time for persistent urgency
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  const diff = Math.max(0, endOfDay.getTime() - now);
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);
  return { hours, minutes, seconds };
}

export function TopPromoBanner({ onNavigate }: TopPromoBannerProps) {
  const { activePromo, isPremium } = useAuth();
  const { priceText } = useCurrency();
  const [timeLeft, setTimeLeft] = useState<TimeRemaining>(() =>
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
    if (!activePromo) return '50% off';
    if (activePromo.discountPercent) return `${activePromo.discountPercent}% off`;
    return activePromo.formattedDiscount.toLowerCase();
  }, [activePromo]);

  const titlePrefix = useMemo(() => {
    if (!activePromo?.title) return 'Black Friday Sale';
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
        <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
        <span className="font-mono tabular-nums text-slate-300">
          Ends in {pad(timeLeft.hours)}:{pad(timeLeft.minutes)}:{pad(timeLeft.seconds)}
        </span>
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
