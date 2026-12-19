import React, { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { getVideoEmbedProvider, withEmbedAutoplay } from '../lib/desmosGuide.ts';

interface ClickToPlayEmbedProps {
  /** An embed URL from getVideoEmbedUrl (YouTube no-cookie, Vimeo or Loom player). */
  embedUrl: string;
  title: string;
}

/**
 * Shows a notice and a Play button instead of a third-party video player.
 * The player (and any cookies or storage it sets) loads only after the student clicks,
 * so the site still needs no cookie banner (legal check item 13).
 */
export function ClickToPlayEmbed({ embedUrl, title }: ClickToPlayEmbedProps) {
  const [loaded, setLoaded] = useState(false);
  const provider = getVideoEmbedProvider(embedUrl) ?? 'another website';

  // A different video starts unloaded again.
  useEffect(() => setLoaded(false), [embedUrl]);

  if (loaded) {
    return (
      <iframe
        src={withEmbedAutoplay(embedUrl)}
        title={title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="w-full aspect-video"
      />
    );
  }

  return (
    <div className="w-full aspect-video flex flex-col items-center justify-center gap-3 p-4 text-center bg-slate-900 text-slate-100">
      <button
        type="button"
        onClick={() => setLoaded(true)}
        className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
        aria-label={`Play video: ${title}`}
      >
        <Play className="h-4 w-4" aria-hidden="true" />
        Play video
      </button>
      <p className="max-w-sm text-[11px] leading-snug text-slate-300">
        This video is hosted by {provider}, which may set cookies or store data in your browser when it
        loads.
      </p>
    </div>
  );
}
