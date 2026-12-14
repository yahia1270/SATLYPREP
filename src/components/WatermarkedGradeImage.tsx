import React, { useId, useState } from 'react';
import { Award, ShieldCheck } from 'lucide-react';

interface WatermarkedGradeImageProps {
  src: string;
  alt: string;
  watermarkText?: string;
  studentName?: string;
  examSession?: string;
  className?: string;
  imgClassName?: string;
  onClick?: () => void;
  interactive?: boolean;
}

/**
 * Renders a student grade screenshot with multi-layer protective watermarks on top of the
 * already pixel-watermarked image so watermarks remain visible at every scale and viewport.
 */
export function WatermarkedGradeImage({
  src,
  alt,
  watermarkText = 'SatlyPrep · Verified Result',
  studentName,
  examSession,
  className = '',
  imgClassName = 'w-full h-full object-contain',
  onClick,
  interactive = false,
}: WatermarkedGradeImageProps) {
  const [loadFailed, setLoadFailed] = useState(false);
  const patternId = useId().replace(/:/g, '');
  const cleanMark = watermarkText.trim() || 'SatlyPrep · Verified Result';

  const content = (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`relative overflow-hidden select-none bg-slate-100 dark:bg-slate-950 ${className}`}
    >
      {loadFailed ? (
        <div className="w-full h-full min-h-[220px] flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-950">
          <Award className="h-8 w-8 text-slate-400 dark:text-slate-400 mb-2" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {studentName || 'Student Score Report'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Image preview unavailable
          </p>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setLoadFailed(true)}
          className={`pointer-events-none select-none ${imgClassName}`}
        />
      )}

      {/* Overlay Layer 1: Repeating diagonal SVG watermark grid */}
      <svg
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full opacity-55"
      >
        <defs>
          <pattern
            id={`wm-grid-${patternId}`}
            width="240"
            height="140"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-26)"
          >
            <text
              x="12"
              y="44"
              fill="rgba(255,255,255,0.42)"
              stroke="rgba(15,23,42,0.34)"
              strokeWidth="0.8"
              fontSize="12"
              fontWeight="700"
              fontFamily="Plus Jakarta Sans, sans-serif"
              letterSpacing="0.06em"
            >
              {cleanMark}
            </text>
            <text
              x="60"
              y="108"
              fill="rgba(37,99,235,0.28)"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="0.6"
              fontSize="10"
              fontWeight="600"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="0.08em"
            >
              SATLYPREP STUDENT ARCHIVE
            </text>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#wm-grid-${patternId})`} />
      </svg>

      {/* Overlay Layer 2: Central circular verification seal */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center"
      >
        <div className="-rotate-12 rounded-full border-2 border-blue-600/30 bg-slate-950/15 backdrop-blur-[0.5px] px-4 py-2 text-center shadow-xs">
          <div className="flex items-center justify-center gap-1 text-[11px] font-display font-extrabold tracking-widest text-white/80 drop-shadow">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-300/90" />
            <span>SATLYPREP</span>
          </div>
          <div className="text-[9px] font-mono tracking-wider text-white/75 uppercase">
            Verified Result
          </div>
        </div>
      </div>

      {/* Overlay Layer 3: Top-right & bottom-left corner protective stamps */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute top-2.5 right-2.5 px-2 py-1 rounded bg-slate-950/60 border border-white/20 text-[10px] font-mono tracking-wide text-white/90"
      >
        SatlyPrep Verified
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute bottom-2.5 left-2.5 px-2 py-1 rounded bg-slate-950/60 border border-white/20 text-[10px] font-mono tracking-wide text-white/90"
      >
        {examSession?.trim() ? `SatlyPrep · ${examSession.trim()}` : 'SatlyPrep Archive'}
      </div>

      {/* Transparent drag/right-click guard */}
      <div className="absolute inset-0" aria-hidden="true" />
    </div>
  );

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xl overflow-hidden group cursor-zoom-in"
      >
        {content}
      </button>
    );
  }

  return content;
}
