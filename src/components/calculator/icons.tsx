import React from 'react';

/** Colored circle with a white wave: the visibility toggle on a graphed expression row. */
export function WaveIcon({ color, hidden = false, size = 28 }: { color: string; hidden?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="13" fill={hidden ? '#ffffff' : color} stroke={color} strokeWidth={hidden ? 2 : 0} />
      <path
        d="M4.5 18.5 C 8 18.5, 9 9.5, 14 9.5 S 20 18.5, 23.5 18.5"
        fill="none"
        stroke={hidden ? color : '#ffffff'}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Colored circle with a white dot: the visibility toggle on a point row. */
export function PointDotIcon({ color, hidden = false, size = 28 }: { color: string; hidden?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="13" fill={hidden ? '#ffffff' : color} stroke={color} strokeWidth={hidden ? 2 : 0} />
      <circle cx="14" cy="14" r="4.6" fill={hidden ? color : '#ffffff'} />
    </svg>
  );
}

/** Plain colored dot used while the list is in edit mode. */
export function ColorDot({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r="10.5" fill={color} />
    </svg>
  );
}

/** Circle with five dots: toggles a table's points (and sits in the y column header). */
export function ScatterDotsIcon({ color, hidden = false, size = 26 }: { color: string; hidden?: boolean; size?: number }) {
  const dot = hidden ? color : '#ffffff';
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="12.5" fill={hidden ? '#ffffff' : color} stroke={color} strokeWidth={hidden ? 2 : 0} />
      {[
        [8.5, 9],
        [15.5, 7.5],
        [18, 14],
        [11, 15],
        [14.5, 19],
      ].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="2.2" fill={dot} />
      ))}
    </svg>
  );
}

/** Small scatter glyph shown in the gutter of an unselected table row. */
export function TableGlyph({ color = '#6b7280' }: { color?: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M3 17 L8 11 L12 14 L19 5" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {[[3, 17], [8, 11], [12, 14], [19, 5]].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="1.9" fill={color} />
      ))}
    </svg>
  );
}

/** Scatter dots + diagonal trendline icon shown in the table gutter to add regression. */
export function RegressionIcon({ color = '#ffffff', size = 24 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 19 L19 5" stroke={color} strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="5.5" cy="9.5" r="2.1" fill={color} />
      <circle cx="11.5" cy="17.5" r="2.1" fill={color} />
      <circle cx="17.5" cy="12" r="2.1" fill={color} />
    </svg>
  );
}

export function WarningIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="This expression has a problem">
      <path d="M12 3.2 L22 20.2 H2 Z" fill="#df5b26" stroke="#df5b26" strokeWidth="1.8" strokeLinejoin="round" />
      <rect x="11" y="9" width="2" height="5.8" rx="0.9" fill="#fff" />
      <circle cx="12" cy="17.2" r="1.15" fill="#fff" />
    </svg>
  );
}

/** Circular play / pause button in the gutter of a slider row. */
export function SliderPlayIcon({
  playing = false,
  color = '#7e7e7e',
  size = 28,
}: {
  playing?: boolean;
  color?: string;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="11.5" fill="none" stroke={color} strokeWidth="1.75" />
      {playing ? (
        <>
          <rect x="10.3" y="9.3" width="2.4" height="9.4" rx="0.6" fill={color} />
          <rect x="15.3" y="9.3" width="2.4" height="9.4" rx="0.6" fill={color} />
        </>
      ) : (
        <path d="M11.3 8.8 L20.2 14 L11.3 19.2 Z" fill={color} stroke={color} strokeWidth="0.8" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export type SliderAnimMode = 'bounce' | 'repeat' | 'once' | 'infinite';

/** Animation mode icon in the slider gutter and Animation Mode segmented control. */
export function SliderLoopIcon({
  mode = 'bounce',
  color = '#7e7e7e',
  size = 18,
}: {
  mode?: SliderAnimMode;
  color?: string;
  size?: number;
}) {
  if (mode === 'repeat') {
    return (
      <svg width={size} height={size} viewBox="0 0 20 16" aria-hidden="true">
        <path d="M2.5 4.8 H13.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M12.5 2.1 L17 4.8 L12.5 7.5 Z" fill={color} />
        <path d="M2.5 11.2 H13.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M12.5 8.5 L17 11.2 L12.5 13.9 Z" fill={color} />
      </svg>
    );
  }
  if (mode === 'once') {
    const badgeText = color.toLowerCase() === '#fff' || color.toLowerCase() === '#ffffff' ? '#3370d4' : '#ffffff';
    return (
      <svg width={size} height={size} viewBox="0 0 20 16" aria-hidden="true">
        <path
          d="M3 5.5 H6.2 C7.4 5.5 8.2 6.3 8.2 7.5 V9.5 C8.2 10.7 9 11.5 10.2 11.5 H14"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path d="M13 8.7 L17.4 11.5 L13 14.3 Z" fill={color} />
        <circle cx="8" cy="11.3" r="3.9" fill={color} />
        <path d="M7.3 9.7 L8.3 9.2 V13.1" fill="none" stroke={badgeText} strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (mode === 'infinite') {
    return (
      <svg width={size} height={size} viewBox="0 0 20 16" aria-hidden="true">
        <path d="M2 8 H12" stroke={color} strokeWidth="1.8" strokeDasharray="2.2 2" strokeLinecap="butt" />
        <path d="M12.5 4.8 L17.5 8 L12.5 11.2 Z" fill={color} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 20 16" aria-hidden="true">
      <path d="M2.5 4.8 H13.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12.5 2.1 L17 4.8 L12.5 7.5 Z" fill={color} />
      <path d="M17.5 11.2 H6.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7.5 8.5 L3 11.2 L7.5 13.9 Z" fill={color} />
    </svg>
  );
}

/** Magnifier with "+": zoom the graph to fit a table's points. */
export function ZoomFitIcon({ color = '#ffffff', size = 24 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7" fill="none" stroke={color} strokeWidth="2.4" />
      <path d="M16 16 L21 21" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
      <path d="M10.5 7.5 V13.5 M7.5 10.5 H13.5" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Small gray glyph shown in the gutter of an unselected, un-graphed constant row. */
export function ValueGlyph({ color = '#9ca3af' }: { color?: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r="9.5" fill="none" stroke={color} strokeWidth="1.8" />
      <rect x="7" y="6" width="8" height="10" rx="1" fill="none" stroke={color} strokeWidth="1.5" />
      <path d="M9 9 H13 M9 12 H13" stroke={color} strokeWidth="1.3" />
    </svg>
  );
}
