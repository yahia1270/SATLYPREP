import { useEffect, useRef, useState } from 'react';

/**
 * Full-screen exam mode, like Bluebook: the exam runs in full screen, and leaving full screen,
 * switching tabs or minimizing the window pauses it until the student comes back.
 */

export const fullscreenSupported = (): boolean =>
  typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

/** Must be called from a click (or other user gesture) handler, or the browser refuses it. */
export function requestExamFullscreen(): Promise<void> {
  if (!fullscreenSupported() || document.fullscreenElement) return Promise.resolve();
  return document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

export function exitExamFullscreen(): void {
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}

/**
 * While `active` is true, reports `paused` whenever the page is not in full screen (where the
 * browser supports it) or is hidden. `onPause` / `onResume` fire once on each transition.
 * Leaving full screen is exited automatically once `active` turns false for good (unmount).
 */
export function useExamFullscreenPause({
  active,
  onPause,
  onResume,
}: {
  active: boolean;
  onPause: () => void;
  onResume: () => void;
}): { paused: boolean } {
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  );

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onVisibilityChange = () => setPageHidden(document.hidden);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => () => exitExamFullscreen(), []);

  const paused = active && ((fullscreenSupported() && !isFullscreen) || pageHidden);

  const onPauseRef = useRef(onPause);
  const onResumeRef = useRef(onResume);
  onPauseRef.current = onPause;
  onResumeRef.current = onResume;
  const wasPausedRef = useRef(false);
  useEffect(() => {
    if (paused && !wasPausedRef.current) {
      wasPausedRef.current = true;
      onPauseRef.current();
    } else if (!paused && wasPausedRef.current) {
      wasPausedRef.current = false;
      // `active` turning false (module submitted, break) also lands here; the caller decides
      // whether a resume call is still needed.
      onResumeRef.current();
    }
  }, [paused]);

  return { paused };
}
