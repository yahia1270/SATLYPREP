import React, { useState } from 'react';

/**
 * Alt text travels with the diagram URL as an `alt` query parameter
 * (e.g. /api/question-bank/diagrams/12?alt=Scatterplot%20of%20...), so every place that already
 * stores/serves diagramUrl gets accessible alt text without extra lookups.
 */
export function getDiagramAltText(url: string): string {
  try {
    const parsed = new URL(url, 'https://satlyprep.local');
    const alt = parsed.searchParams.get('alt')?.trim();
    if (alt) return alt;
  } catch {
    // fall through
  }
  return 'Figure for this question';
}

export function QuestionDiagram({ url, className = '' }: { url: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const alt = getDiagramAltText(url);
  return (
    <figure
      className={`rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-950 ${className}`}
    >
      {failed ? (
        <div role="img" aria-label={alt} className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
          The figure couldn’t be loaded. ({alt})
        </div>
      ) : (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="block w-full h-auto max-h-[min(60vh,420px)] mx-auto object-contain"
        />
      )}
    </figure>
  );
}
