import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext.tsx';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action?: string;
      theme?: 'light' | 'dark' | 'auto';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-satly-turnstile="true"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load verification check.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.satlyTurnstile = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Could not load Cloudflare Turnstile verification check.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

interface TurnstileWidgetProps {
  siteKey: string;
  action: 'signup' | 'signin' | 'trial_start';
  resetKey?: number;
  onTokenChange: (token: string | null) => void;
  onLoadError?: (message: string | null) => void;
}

export function TurnstileWidget({
  siteKey,
  action,
  resetKey = 0,
  onTokenChange,
  onLoadError,
}: TurnstileWidgetProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const onLoadErrorRef = useRef(onLoadError);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    onLoadErrorRef.current = onLoadError;
  }, [onLoadError]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    setLoading(true);
    onTokenChangeRef.current(null);
    onLoadErrorRef.current?.(null);

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore cleanup errors
          }
          widgetIdRef.current = null;
        }
        containerRef.current.innerHTML = '';
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: theme === 'dark' ? 'dark' : 'light',
          callback: (token: string) => {
            onLoadErrorRef.current?.(null);
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            onTokenChangeRef.current(null);
          },
          'error-callback': () => {
            onTokenChangeRef.current(null);
            onLoadErrorRef.current?.('Human verification failed. Please retry the check.');
          },
        });
        setLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoading(false);
          onLoadErrorRef.current?.(
            err instanceof Error ? err.message : 'Unable to load verification widget.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, theme]);

  useEffect(() => {
    if (resetKey === 0) return;
    onTokenChangeRef.current(null);
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors
      }
    }
  }, [resetKey]);

  if (!siteKey) return null;

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        className="min-h-[65px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-2 py-2"
      >
        {loading && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Loading verification check...
          </span>
        )}
      </div>
    </div>
  );
}
