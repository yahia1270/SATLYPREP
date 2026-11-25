import { useCallback, useRef, useState } from 'react';

/**
 * State with undo/redo. Consecutive changes that share a `group` key within `windowMs` (e.g.
 * typing in one expression) collapse into a single undo step.
 */
export function useHistory<T>(initial: T, limit = 100, windowMs = 900) {
  const [present, setPresent] = useState<T>(initial);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const last = useRef<{ group: string; at: number } | null>(null);
  const [, bump] = useState(0);
  const presentRef = useRef(present);
  presentRef.current = present;

  const set = useCallback(
    (next: T | ((prev: T) => T), group?: string) => {
      const prev = presentRef.current;
      const value = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      if (Object.is(value, prev)) return;
      const now = Date.now();
      const coalesce = group && last.current && last.current.group === group && now - last.current.at < windowMs;
      if (!coalesce) {
        past.current.push(prev);
        if (past.current.length > limit) past.current.shift();
      }
      last.current = group ? { group, at: now } : null;
      future.current = [];
      presentRef.current = value;
      setPresent(value);
      bump((n) => n + 1);
    },
    [limit, windowMs]
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (prev === undefined) return;
    future.current.push(presentRef.current);
    last.current = null;
    presentRef.current = prev;
    setPresent(prev);
    bump((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (next === undefined) return;
    past.current.push(presentRef.current);
    last.current = null;
    presentRef.current = next;
    setPresent(next);
    bump((n) => n + 1);
  }, []);

  return {
    value: present,
    set,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
