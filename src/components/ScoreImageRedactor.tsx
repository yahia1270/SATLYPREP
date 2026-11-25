import React, { useEffect, useRef, useState } from 'react';

export interface RedactionBox {
  /** Fractions of the image width/height (0–1). */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Lets an admin drag black boxes over personal data (full name, registration number, date of
 * birth, school, photo…) on a score report before it is watermarked and uploaded. The boxes are
 * burned into the image pixels by applyMultipleWatermarksToFile, so nothing underneath is uploaded.
 */
export function ScoreImageRedactor({
  file,
  boxes,
  onChange,
}: {
  file: File;
  boxes: RedactionBox[];
  onChange: (next: RedactionBox[]) => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [draft, setDraft] = useState<RedactionBox | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const toFraction = (e: React.PointerEvent) => {
    const rect = wrapRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] text-slate-600 dark:text-slate-300">
        <span className="font-semibold">Hide personal data:</span> drag over the student’s full name,
        registration/ID number, date of birth, school and photo. Click a box to remove it.
      </p>
      <div
        ref={wrapRef}
        className="relative select-none touch-none cursor-crosshair rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).dataset.box) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          const p = toFraction(e);
          startRef.current = p;
          setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
        }}
        onPointerMove={(e) => {
          if (!startRef.current) return;
          const p = toFraction(e);
          const s = startRef.current;
          setDraft({
            x: Math.min(s.x, p.x),
            y: Math.min(s.y, p.y),
            w: Math.abs(p.x - s.x),
            h: Math.abs(p.y - s.y),
          });
        }}
        onPointerUp={() => {
          if (draft && draft.w > 0.01 && draft.h > 0.005) onChange([...boxes, draft]);
          startRef.current = null;
          setDraft(null);
        }}
      >
        {src && <img src={src} alt="Score report to redact" className="block w-full h-auto" draggable={false} />}
        {[...boxes, ...(draft ? [draft] : [])].map((b, i) => (
          <button
            key={i}
            type="button"
            data-box="1"
            aria-label={`Remove redaction box ${i + 1}`}
            onClick={() => i < boxes.length && onChange(boxes.filter((_, j) => j !== i))}
            className="absolute bg-black/90 ring-1 ring-rose-400"
            style={{
              left: `${b.x * 100}%`,
              top: `${b.y * 100}%`,
              width: `${b.w * 100}%`,
              height: `${b.h * 100}%`,
            }}
          />
        ))}
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
        {boxes.length} area{boxes.length === 1 ? '' : 's'} hidden
      </p>
    </div>
  );
}
