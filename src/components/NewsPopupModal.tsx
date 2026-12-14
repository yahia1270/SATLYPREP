import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Megaphone,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NewsAnnouncementDTO } from '../lib/newsTypes.ts';
import { isUpgradePromoAnnouncement } from '../lib/targeting.ts';
import type { NavRoute } from './SidebarLayout.tsx';

export const PENDING_PROMO_STORAGE_KEY = 'satly_pending_promo_code';
const DISMISSED_NEWS_STORAGE_KEY = 'satly_dismissed_news_ids';

function readDismissedNewsIds(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_NEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
  } catch {
    return [];
  }
}

function addDismissedNewsId(id: number) {
  if (typeof window === 'undefined' || id <= 0) return;
  try {
    const existing = readDismissedNewsIds();
    if (!existing.includes(id)) {
      window.localStorage.setItem(DISMISSED_NEWS_STORAGE_KEY, JSON.stringify([...existing, id]));
    }
  } catch {
    // Ignore storage errors
  }
}

export function NewsPopupModal({
  onNavigate,
}: {
  onNavigate: (route: NavRoute) => void;
}) {
  const { loading, profile, isPremium, apiFetch } = useAuth();
  const [activeItem, setActiveItem] = useState<NewsAnnouncementDTO | null>(null);
  const [isPreview, setIsPreview] = useState(false);
  const [sessionDismissedIds, setSessionDismissedIds] = useState<number[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  const isPreviewRef = useRef(isPreview);
  isPreviewRef.current = isPreview;
  const sessionDismissedIdsRef = useRef(sessionDismissedIds);
  sessionDismissedIdsRef.current = sessionDismissedIds;

  const loadPendingNews = useCallback(async () => {
    if (loading) return;
    // Wait until signed-in students finish onboarding so modals do not overlap
    if (profile && !profile.onboardingCompleted) return;

    try {
      const data = await apiFetch<{
        items: NewsAnnouncementDTO[];
        pendingPopup: NewsAnnouncementDTO | null;
      }>('/api/account/news');

      const locallyDismissed = readDismissedNewsIds();
      const currentSessionDismissed = sessionDismissedIdsRef.current;
      const candidate =
        (data.items || []).find((item) => {
          if (isPremium && isUpgradePromoAnnouncement(item)) return false;
          if (!item.showAsPopup) return false;
          if (item.dismissed) return false;
          if (currentSessionDismissed.includes(item.id)) return false;
          if (item.showOnce && locallyDismissed.includes(item.id)) return false;
          return true;
        }) ?? null;

      setActiveItem((prev) => (isPreviewRef.current ? prev : candidate));
    } catch {
      // Non-blocking background check
    }
  }, [apiFetch, isPremium, loading, profile?.id, profile?.onboardingCompleted]);

  useEffect(() => {
    void loadPendingNews();
  }, [loadPendingNews]);

  useEffect(() => {
    const onPreview = (e: Event) => {
      const detail = (e as CustomEvent<{ item?: NewsAnnouncementDTO }>).detail;
      if (detail?.item) {
        setCopiedCode(false);
        setIsPreview(true);
        setActiveItem(detail.item);
      }
    };
    const onNewsUpdated = () => {
      setIsPreview(false);
      void loadPendingNews();
    };
    window.addEventListener('satly:preview-news', onPreview);
    window.addEventListener('satly:news-updated', onNewsUpdated);
    return () => {
      window.removeEventListener('satly:preview-news', onPreview);
      window.removeEventListener('satly:news-updated', onNewsUpdated);
    };
  }, [loadPendingNews]);

  if (!activeItem) return null;

  const dismissCurrent = async (item: NewsAnnouncementDTO) => {
    setActiveItem(null);
    setCopiedCode(false);
    if (isPreview) {
      setIsPreview(false);
      return;
    }

    setSessionDismissedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    if (item.showOnce) {
      addDismissedNewsId(item.id);
      if (profile && item.id > 0) {
        try {
          await apiFetch(`/api/account/news/${item.id}/dismiss`, { method: 'POST' });
        } catch {
          // Ignore non-blocking dismiss persistence errors
        }
      }
    }
  };

  const handleCopyCode = async () => {
    if (!activeItem.promoCode) return;
    try {
      await navigator.clipboard.writeText(activeItem.promoCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  const handleCtaClick = async () => {
    const item = activeItem;
    if (
      item.promoCode &&
      (item.ctaRoute === 'subscribe' || item.ctaRoute === 'settings') &&
      typeof window !== 'undefined'
    ) {
      try {
        window.localStorage.setItem(PENDING_PROMO_STORAGE_KEY, item.promoCode);
      } catch {
        // Ignore storage errors
      }
    }
    await dismissCurrent(item);
    if (item.ctaRoute && item.ctaRoute !== 'none') {
      onNavigate(item.ctaRoute);
    }
  };

  const isPromo = activeItem.category === 'promo';
  const isAlert = activeItem.category === 'alert';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) void dismissCurrent(activeItem);
      }}
    >
      <EscapeToClose onClose={() => void dismissCurrent(activeItem)} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="satly-news-popup-title"
        className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 ${
            isPromo
              ? 'bg-amber-50/80 dark:bg-amber-950/30'
              : isAlert
              ? 'bg-rose-50/80 dark:bg-rose-950/30'
              : 'bg-blue-50/70 dark:bg-blue-950/30'
          }`}
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                  isPromo
                    ? 'bg-amber-500 text-white'
                    : isAlert
                    ? 'bg-rose-600 text-white'
                    : 'bg-blue-600 text-white'
                }`}
              >
                {isPromo ? (
                  <Sparkles className="h-3 w-3" />
                ) : isAlert ? (
                  <AlertCircle className="h-3 w-3" />
                ) : (
                  <Megaphone className="h-3 w-3" />
                )}
                <span>{activeItem.badgeLabel}</span>
              </span>
              {isPreview && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                  Admin Preview
                </span>
              )}
            </div>
            <h2
              id="satly-news-popup-title"
              className="text-lg font-display font-bold text-slate-900 dark:text-white leading-snug"
            >
              {activeItem.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void dismissCurrent(activeItem)}
            aria-label="Dismiss announcement"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {activeItem.body && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {activeItem.body}
            </p>
          )}

          {activeItem.promoCode && (
            <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  <Tag className="h-3.5 w-3.5" />
                  <span>Promo Code</span>
                </div>
                <div className="text-base font-mono font-bold tracking-wider text-slate-900 dark:text-white mt-0.5">
                  {activeItem.promoCode}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-amber-100/60 dark:hover:bg-slate-800 shrink-0 transition-colors"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {activeItem.ctaRoute !== 'none' && (
              <button
                type="button"
                onClick={() => void handleCtaClick()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span>{activeItem.ctaLabel || 'View Offer'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void dismissCurrent(activeItem)}
              className={`${
                activeItem.ctaRoute === 'none' ? 'flex-1' : ''
              } py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors`}
            >
              {activeItem.ctaRoute === 'none' ? 'Got It' : 'Dismiss'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
