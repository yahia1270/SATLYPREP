import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  AnnotationTarget,
  HighlightColor,
  HighlightRange,
  QuestionAnnotation,
} from '../types/annotations.ts';

function normalizeTargetHighlights(
  existing: HighlightRange[],
  incoming: HighlightRange
): HighlightRange[] {
  const result: HighlightRange[] = [];

  for (const h of existing) {
    if (h.end <= incoming.start || h.start >= incoming.end) {
      result.push(h);
      continue;
    }
    if (h.start < incoming.start) {
      result.push({
        ...h,
        end: incoming.start,
        text: h.text.slice(0, incoming.start - h.start),
      });
    }
    if (h.end > incoming.end) {
      const trimOffset = incoming.end - h.start;
      result.push({
        ...h,
        id: `${h.id}-r-${incoming.end}`,
        start: incoming.end,
        text: h.text.slice(trimOffset),
      });
    }
  }

  result.push(incoming);
  result.sort((a, b) => a.start - b.start);

  // Merge adjacent same-color ranges
  const merged: HighlightRange[] = [];
  for (const h of result) {
    const prev = merged[merged.length - 1];
    if (prev && prev.color === h.color && prev.end === h.start) {
      prev.end = h.end;
      prev.text = `${prev.text}${h.text}`;
    } else {
      merged.push({ ...h });
    }
  }
  return merged;
}

export function useQuestionAnnotations(questionIds: number[]) {
  const { apiFetch, profile } = useAuth();
  const [annotationsByQ, setAnnotationsByQ] = useState<Record<number, QuestionAnnotation>>({});
  const [saveStateByQ, setSaveStateByQ] = useState<Record<number, 'idle' | 'saving' | 'saved' | 'error'>>({});

  const latestRef = useRef<Record<number, QuestionAnnotation>>({});
  latestRef.current = annotationsByQ;

  const timersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const loadedKeyRef = useRef<string>('');

  const idsKey = Array.from(new Set(questionIds.filter((n) => Number.isInteger(n) && n > 0)))
    .sort((a, b) => a - b)
    .join(',');

  useEffect(() => {
    if (!profile || !idsKey) return;
    if (loadedKeyRef.current === `${profile.id}:${idsKey}`) return;

    let cancelled = false;
    const uniqueIds = idsKey
      .split(',')
      .map((s) => Number(s))
      .filter((n) => Number.isInteger(n) && n > 0);

    const chunks: number[][] = [];
    for (let i = 0; i < uniqueIds.length; i += 50) {
      chunks.push(uniqueIds.slice(i, i + 50));
    }

    Promise.all(
      chunks.map((chunk) =>
        apiFetch<{ annotations: Record<string, QuestionAnnotation> }>(
          `/api/question-bank/annotations?questionIds=${chunk.join(',')}`
        )
      )
    )
      .then((responses) => {
        if (cancelled) return;
        loadedKeyRef.current = `${profile.id}:${idsKey}`;
        setAnnotationsByQ((prev) => {
          const next = { ...prev };
          for (const res of responses) {
            for (const [key, val] of Object.entries(res.annotations || {})) {
              const qId = Number(key);
              if (!Number.isInteger(qId)) continue;
              next[qId] = {
                highlights: Array.isArray(val.highlights) ? val.highlights : [],
                noteText: val.noteText || '',
                updatedAt: val.updatedAt,
              };
            }
          }
          return next;
        });
      })
      .catch(() => {
        // Non-blocking: local state still functions cleanly
      });

    return () => {
      cancelled = true;
    };
  }, [apiFetch, idsKey, profile]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of Object.values(timers)) {
        clearTimeout(t);
      }
    };
  }, []);

  const persistAnnotation = useCallback(
    async (questionId: number, payload: QuestionAnnotation) => {
      if (!profile) return;
      setSaveStateByQ((prev) => ({ ...prev, [questionId]: 'saving' }));
      try {
        await apiFetch(`/api/question-bank/annotations/${questionId}`, {
          method: 'PUT',
          body: JSON.stringify({
            highlights: payload.highlights,
            noteText: payload.noteText,
          }),
        });
        setSaveStateByQ((prev) => ({ ...prev, [questionId]: 'saved' }));
      } catch {
        setSaveStateByQ((prev) => ({ ...prev, [questionId]: 'error' }));
      }
    },
    [apiFetch, profile]
  );

  const schedulePersist = useCallback(
    (questionId: number, payload: QuestionAnnotation, delayMs = 450) => {
      if (timersRef.current[questionId]) {
        clearTimeout(timersRef.current[questionId]);
      }
      if (!profile) return;
      setSaveStateByQ((prev) => ({ ...prev, [questionId]: 'saving' }));
      timersRef.current[questionId] = setTimeout(() => {
        delete timersRef.current[questionId];
        persistAnnotation(questionId, payload);
      }, delayMs);
    },
    [persistAnnotation, profile]
  );

  const addHighlight = useCallback(
    (
      questionId: number,
      target: AnnotationTarget,
      start: number,
      end: number,
      color: HighlightColor,
      text: string
    ) => {
      if (end <= start) return;
      const current = latestRef.current[questionId] || { highlights: [], noteText: '' };
      const otherTarget = current.highlights.filter((h) => h.target !== target);
      const sameTarget = current.highlights.filter((h) => h.target === target);

      const newRange: HighlightRange = {
        id: `${target}-${start}-${end}-${Date.now().toString(36)}`,
        target,
        start,
        end,
        color,
        text,
      };

      const nextHighlights = [...otherTarget, ...normalizeTargetHighlights(sameTarget, newRange)];
      const updated: QuestionAnnotation = { ...current, highlights: nextHighlights };

      setAnnotationsByQ((prev) => ({ ...prev, [questionId]: updated }));
      schedulePersist(questionId, updated, 150);
    },
    [schedulePersist]
  );

  const recolorHighlight = useCallback(
    (questionId: number, highlightId: string, color: HighlightColor) => {
      const current = latestRef.current[questionId];
      if (!current) return;
      const updated: QuestionAnnotation = {
        ...current,
        highlights: current.highlights.map((h) =>
          h.id === highlightId ? { ...h, color } : h
        ),
      };
      setAnnotationsByQ((prev) => ({ ...prev, [questionId]: updated }));
      schedulePersist(questionId, updated, 150);
    },
    [schedulePersist]
  );

  const removeHighlight = useCallback(
    (questionId: number, highlightId: string) => {
      const current = latestRef.current[questionId];
      if (!current) return;
      const updated: QuestionAnnotation = {
        ...current,
        highlights: current.highlights.filter((h) => h.id !== highlightId),
      };
      setAnnotationsByQ((prev) => ({ ...prev, [questionId]: updated }));
      schedulePersist(questionId, updated, 150);
    },
    [schedulePersist]
  );

  const clearHighlights = useCallback(
    (questionId: number) => {
      const current = latestRef.current[questionId];
      if (!current || current.highlights.length === 0) return;
      const updated: QuestionAnnotation = { ...current, highlights: [] };
      setAnnotationsByQ((prev) => ({ ...prev, [questionId]: updated }));
      schedulePersist(questionId, updated, 100);
    },
    [schedulePersist]
  );

  const updateNoteText = useCallback(
    (questionId: number, noteText: string) => {
      const current = latestRef.current[questionId] || { highlights: [], noteText: '' };
      const updated: QuestionAnnotation = { ...current, noteText };
      setAnnotationsByQ((prev) => ({ ...prev, [questionId]: updated }));
      schedulePersist(questionId, updated, 550);
    },
    [schedulePersist]
  );

  const flushSave = useCallback(
    (questionId: number) => {
      if (timersRef.current[questionId]) {
        clearTimeout(timersRef.current[questionId]);
        delete timersRef.current[questionId];
      }
      const current = latestRef.current[questionId];
      if (current) {
        persistAnnotation(questionId, current);
      }
    },
    [persistAnnotation]
  );

  return {
    annotationsByQ,
    saveStateByQ,
    addHighlight,
    recolorHighlight,
    removeHighlight,
    clearHighlights,
    updateNoteText,
    flushSave,
  };
}
