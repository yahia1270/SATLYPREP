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

export function WarningIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="This expression has a problem">
      <path d="M12 2.5 L22.5 20.5 H1.5 Z" fill="#d9472b" stroke="#d9472b" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="11" y="8.5" width="2" height="6" rx="1" fill="#fff" />
      <circle cx="12" cy="17.2" r="1.2" fill="#fff" />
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
