import { useEffect, useState } from 'react';

let cached: { count: number; at: number } | null = null;
let inflight: Promise<number> | null = null;
const TTL_MS = 5 * 60 * 1000;

async function loadPublishedExamCount(): Promise<number> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.count;
  if (!inflight) {
    inflight = fetch('/api/exams/availability', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { publishedCount?: number }) => {
        const count = Number(data.publishedCount ?? 0);
        cached = { count, at: Date.now() };
        return count;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/**
 * Number of published full-length tests. `null` while loading or if the request failed, so
 * callers can keep their default UI until the answer is known.
 */
export function usePublishedExamCount(): number | null {
  const [count, setCount] = useState<number | null>(cached?.count ?? null);
  useEffect(() => {
    let active = true;
    loadPublishedExamCount()
      .then((n) => {
        if (active) setCount(n);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return count;
}
