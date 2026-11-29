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
    <div className="w-full flex justify-center py-2 px-3 relative z-30 select-none">
      <div
        className="inline-flex max-w-full flex-wrap sm:flex-nowrap items-center justify-center gap-2 sm:gap-3 bg-[#0a0f1d]/95 hover:bg-[#0d1424] text-white px-3 sm:px-4 py-1.5 rounded-full border border-slate-700/70 shadow-xl text-xs font-medium backdrop-blur-md transition-all duration-200"
        role="banner"
        aria-label="Promotional Announcement"
      >
        {/* Left: Tag Icon & Offer Text */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Tag className="w-3.5 h-3.5 text-white shrink-0 fill-white/20" />
          <span className="font-semibold text-slate-100">{titlePrefix}</span>
          <span className="text-amber-400 font-bold">{priceText(discountText)}</span>
        </div>

        {/* Middle: Urgency Countdown Blocks */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="bg-slate-800/90 border border-slate-700/80 text-white font-mono font-bold text-[11px] px-1.5 py-0.5 rounded shadow-inner inline-flex items-center gap-0.5">
            <span>{pad(timeLeft.hours)}</span>
            <span className="text-[10px] text-slate-300 font-normal">h</span>
          </div>
          <div className="bg-slate-800/90 border border-slate-700/80 text-white font-mono font-bold text-[11px] px-1.5 py-0.5 rounded shadow-inner inline-flex items-center gap-0.5">
            <span>{pad(timeLeft.minutes)}</span>
            <span className="text-[10px] text-slate-300 font-normal">m</span>
          </div>
          <div className="bg-slate-800/90 border border-slate-700/80 text-white font-mono font-bold text-[11px] px-1.5 py-0.5 rounded shadow-inner inline-flex items-center gap-0.5">
            <span>{pad(timeLeft.seconds)}</span>
            <span className="text-[10px] text-slate-300 font-normal">s</span>
          </div>
        </div>

        {/* Right: Golden CTA Button */}
        <button
          type="button"
          onClick={handleClaim}
          className="bg-amber-400 hover:bg-amber-300 active:bg-amber-500 text-slate-950 font-bold px-3 py-1 rounded-full text-xs flex items-center gap-1 transition shadow-sm shrink-0 cursor-pointer"
        >
          <span>Get {priceText(discountText)}</span>
          <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
}
