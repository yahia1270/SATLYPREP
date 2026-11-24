import React, { useEffect, useRef, useState } from 'react';
import { Calculator, ExternalLink, RotateCcw, X } from 'lucide-react';
import {
  DesmosCalculatorInstance,
  loadDesmosApi,
  resetDesmosLoader,
} from '../lib/desmosLoader.ts';

interface DesmosCalculatorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
}

export function DesmosCalculatorPanel({
  isOpen,
  onClose,
  className = '',
}: DesmosCalculatorPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const calcRef = useRef<DesmosCalculatorInstance | null>(null);
  const degreeModeRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [degreeMode, setDegreeMode] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [useEmbedFallback, setUseEmbedFallback] = useState(false);

  degreeModeRef.current = degreeMode;

  // Lazily mount the real Desmos instance when opened, preserving expressions while hidden
  useEffect(() => {
    if (!isOpen || useEmbedFallback || calcRef.current || !containerRef.current) return;

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    loadDesmosApi()
      .then((Desmos) => {
        if (cancelled || !containerRef.current || calcRef.current) return;
        const instance = Desmos.GraphingCalculator(containerRef.current, {
          keypad: true,
          graphpaper: true,
          expressions: true,
          settingsMenu: true,
          zoomButtons: true,
          expressionsTopbar: true,
          invertedColors: false,
          degreeMode: degreeModeRef.current,
          autosize: true,
        });
        calcRef.current = instance;
        requestAnimationFrame(() => {
          try {
            instance.resize();
          } catch {
            // Ignore resize race on unmount
          }
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load Desmos calculator.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, retryKey, useEmbedFallback]);

  // Destroy Desmos instance cleanly on unmount
  useEffect(() => {
    return () => {
      if (calcRef.current) {
        try {
          calcRef.current.destroy();
        } catch {
          // Ignore cleanup error
        }
        calcRef.current = null;
      }
    };
  }, []);

  // Sync Degree / Radian mode
  useEffect(() => {
    if (calcRef.current) {
      try {
        calcRef.current.updateSettings({ degreeMode });
      } catch {
        // Ignore if calculator was destroyed
      }
    }
  }, [degreeMode]);

  // Keep Desmos canvas crisp whenever container opens or dimensions change
  useEffect(() => {
    if (!isOpen || !containerRef.current) return;
    const el = containerRef.current;
    const safeResize = () => {
      try {
        calcRef.current?.resize();
      } catch {
        // Ignore resize error
      }
    };

    const ro = new ResizeObserver(safeResize);
    ro.observe(el);
    const raf = requestAnimationFrame(safeResize);
    const t = window.setTimeout(safeResize, 80);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
      ro.disconnect();
    };
  }, [isOpen]);

  const handleRetry = () => {
    if (calcRef.current) {
      try {
        calcRef.current.destroy();
      } catch {
        // Ignore
      }
      calcRef.current = null;
    }
    resetDesmosLoader();
    setUseEmbedFallback(false);
    setLoadError(null);
    setRetryKey((k) => k + 1);
  };

  return (
    <aside
      aria-label="Desmos Graphing Calculator"
      className={`${isOpen ? 'flex' : 'hidden'} flex-col bg-white text-slate-900 overflow-hidden ${className}`}
    >
      {/* Docked Toolbar */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 shrink-0">
        <div className="flex items-center gap-2 text-xs font-display font-bold text-slate-900">
          <Calculator className="h-4 w-4 text-blue-600" />
          <span>Desmos Graphing Calculator</span>
        </div>

        <div className="flex items-center gap-1.5">
          {!useEmbedFallback && (
            <>
              <button
                type="button"
                onClick={() => setDegreeMode((d) => !d)}
                title="Toggle Radians / Degrees"
                className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-mono font-semibold text-slate-700 hover:bg-slate-100"
              >
                {degreeMode ? 'DEG' : 'RAD'}
              </button>

              <button
                type="button"
                onClick={() => {
                  try {
                    calcRef.current?.setBlank({ allowUndo: true });
                  } catch {
                    // Ignore
                  }
                }}
                title="Clear all expressions"
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          {useEmbedFallback && (
            <button
              type="button"
              onClick={handleRetry}
              title="Reload native Desmos API"
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              Reload API
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Close calculator"
            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-200/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Desmos Mount Surface */}
      <div className="relative flex-1 min-h-[340px] w-full bg-white">
        {useEmbedFallback ? (
          <iframe
            title="Desmos Graphing Calculator"
            src="https://www.desmos.com/calculator?embed"
            className="absolute inset-0 w-full h-full border-0 bg-white"
            allowFullScreen
          />
        ) : (
          <>
            {loading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/90 text-xs font-medium text-slate-500">
                Loading Desmos Graphing Calculator...
              </div>
            )}
            {loadError && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-white gap-3">
                <p className="text-sm font-semibold text-rose-600 max-w-xs">
                  {loadError}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoadError(null);
                      setUseEmbedFallback(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Use Embed Mode</span>
                  </button>
                </div>
              </div>
            )}
            <div ref={containerRef} className="absolute inset-0 w-full h-full" />
          </>
        )}
      </div>
    </aside>
  );
}
