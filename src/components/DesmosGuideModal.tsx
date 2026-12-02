import React, { useEffect, useState } from 'react';
import { AlertCircle, Calculator, Loader2, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  getVideoEmbedUrl,
  isSafeDesmosMediaUrl,
  resolveDesmosMediaKind,
} from '../lib/desmosGuide.ts';
import { MathText } from './MathText.tsx';

export interface DesmosGuidePayload {
  questionId: number;
  code?: string;
  desmosImageUrl?: string | null;
  desmosGuideMediaUrl?: string | null;
  desmosGuideMediaType?: string | null;
  desmosGuideText?: string | null;
}

// Signed media URLs expire (10 min server-side): cached guides are reused for at most 5 minutes.
const GUIDE_CACHE_TTL_MS = 5 * 60 * 1000;
const guideCache = new Map<number, DesmosGuidePayload & { cachedAt?: number }>();

function getCachedGuide(questionId: number): DesmosGuidePayload | null {
  const hit = guideCache.get(questionId);
  if (!hit) return null;
  if (hit.cachedAt !== undefined && Date.now() - hit.cachedAt > GUIDE_CACHE_TTL_MS) {
    guideCache.delete(questionId);
    return null;
  }
  return hit;
}

export function invalidateDesmosGuideCache(questionId: number) {
  guideCache.delete(questionId);
}

export function primeDesmosGuideCache(questionId: number, payload: DesmosGuidePayload) {
  // Stored-media references (/media/...) are not loadable by the browser: let the modal fetch a
  // freshly signed URL from the server instead of caching the bare reference.
  const media = payload.desmosImageUrl || payload.desmosGuideMediaUrl || '';
  if (media.startsWith('/media/')) {
    guideCache.delete(questionId);
    return;
  }
  guideCache.set(questionId, { ...payload, cachedAt: Date.now() });
}

interface DesmosGuideModalProps {
  isOpen: boolean;
  questionId: number;
  questionCode?: string;
  onClose: () => void;
  canOpenCalculator?: boolean;
  onOpenCalculator?: () => void;
}

export function DesmosGuideModal({
  isOpen,
  questionId,
  questionCode,
  onClose,
  canOpenCalculator = false,
  onOpenCalculator,
}: DesmosGuideModalProps) {
  const { apiFetch } = useAuth();
  const [guide, setGuide] = useState<DesmosGuidePayload | null>(() =>
    isOpen ? getCachedGuide(questionId) : null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const cached = getCachedGuide(questionId);
    if (cached) {
      setGuide(cached);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setGuide(null);
    setLoading(true);
    setError(null);

    apiFetch<DesmosGuidePayload>(`/api/question-bank/questions/${questionId}/desmos-guide`)
      .then((res) => {
        if (cancelled) return;
        guideCache.set(questionId, { ...res, cachedAt: Date.now() });
        setGuide(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load Desmos solution guide.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiFetch, isOpen, questionId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const resolvedMediaUrl = (
    guide?.desmosImageUrl ||
    guide?.desmosGuideMediaUrl ||
    ''
  ).trim();
  const safeMediaUrl =
    resolvedMediaUrl && isSafeDesmosMediaUrl(resolvedMediaUrl) ? resolvedMediaUrl : null;
  const embedUrl = safeMediaUrl ? getVideoEmbedUrl(safeMediaUrl) : null;
  const kind = safeMediaUrl
    ? resolveDesmosMediaKind(safeMediaUrl, guide?.desmosGuideMediaType)
    : null;
  const guideText = guide?.desmosGuideText?.trim() || '';
  const displayCode = guide?.code || questionCode || '';

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="desmos-guide-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-panel w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/70 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-purple-100 dark:border-purple-900/60 bg-purple-50/70 dark:bg-purple-950/35 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-600 text-white shrink-0">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <h3
                id="desmos-guide-title"
                className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white truncate"
              >
                How to Solve with Desmos
              </h3>
              {displayCode && (
                <p className="text-[11px] font-mono text-purple-700 dark:text-purple-300 truncate">
                  {displayCode}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Desmos guide"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-purple-100/70 dark:hover:bg-purple-900/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-purple-600" />
              <span>Loading Desmos solution guide...</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-4 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : (
            <>
              {safeMediaUrl &&
                (embedUrl ? (
                  <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black">
                    <iframe
                      src={embedUrl}
                      title={`How to solve ${displayCode || 'question'} with Desmos`}
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full aspect-video"
                    />
                  </div>
                ) : kind === 'video' ? (
                  <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black">
                    <video
                      src={safeMediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-[55vh] mx-auto"
                    />
                  </div>
                ) : (
                  <figure className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50 dark:bg-slate-950">
                    <img
                      src={safeMediaUrl}
                      loading="lazy"
                      decoding="async"
                      alt={`How to solve ${displayCode || 'question'} with Desmos`}
                      className="w-full max-h-[55vh] mx-auto object-contain rounded-lg"
                    />
                  </figure>
                ))}

              {guideText && (
                <div className="rounded-xl border border-purple-200/70 dark:border-purple-900/50 bg-purple-50/40 dark:bg-purple-950/20 p-4 text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                  <MathText text={guideText} />
                </div>
              )}

              {!safeMediaUrl && !guideText && (
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                  No Desmos guide content is currently attached to this question.
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          {canOpenCalculator && onOpenCalculator && (
            <button
              type="button"
              onClick={() => {
                onOpenCalculator();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-950/40 text-xs font-semibold text-purple-700 dark:text-purple-200 hover:bg-purple-100 dark:hover:bg-purple-950/70"
            >
              <Calculator className="h-3.5 w-3.5" />
              <span>Open Desmos Calculator</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
