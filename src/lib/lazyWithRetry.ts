import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_STORAGE_KEY = 'satly_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const message =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
      ? err
      : String(err);
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|Loading CSS chunk [\w-]+ failed|Unable to preload CSS|Outdated Optimize Dep/i.test(
    message
  );
}

/**
 * Triggers a guarded single page reload when stale JS/CSS chunks or invalidated Vite
 * pre-bundled deps fail to load. Uses sessionStorage so a persistent network outage never loops.
 * Returns `true` if a reload was initiated.
 */
export function tryRecoverWithReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    const lastReloadAt = raw ? Number(raw) : 0;
    if (Number.isFinite(lastReloadAt) && Date.now() - lastReloadAt < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()));
  } catch {
    // Even if sessionStorage is unavailable, avoid reloading blindly without a guard.
    return false;
  }
  window.location.reload();
  return true;
}

/**
 * Registers a handler for Vite's `vite:preloadError` event (emitted when dynamic CSS/JS
 * preloading fails after a deploy or server restart) so the app recovers automatically.
 */
export function registerChunkPreloadErrorHandler(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { __satlyPreloadErrorBound?: boolean };
  if (w.__satlyPreloadErrorBound) return;
  w.__satlyPreloadErrorBound = true;

  window.addEventListener('vite:preloadError', (event) => {
    if (tryRecoverWithReload()) {
      event.preventDefault();
    }
  });
}

/**
 * Wraps `React.lazy` with an automatic retry (for transient dev-server/network blips) and
 * a one-time guarded page reload if a stale chunk hash or outdated Vite dep fails to load.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      if (!isChunkLoadError(firstErr)) {
        throw firstErr;
      }

      // Brief retry in case Vite was mid-optimization or the network blipped.
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await importer();
      } catch (secondErr) {
        if (isChunkLoadError(secondErr) && tryRecoverWithReload()) {
          // Keep Suspense pending while the browser reloads into the fresh bundle.
          return new Promise<{ default: T }>(() => {});
        }
        throw secondErr;
      }
    }
  });
}
