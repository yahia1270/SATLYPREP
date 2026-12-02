import { parseMediaRef, toInternalRef } from './desmosMediaRefs.ts';

export interface MediaRow {
  id: number;
  desmosImageUrl: string | null;
  desmosGuideMediaUrl: string | null;
}

export interface MediaRewrite {
  id: number;
  from: { desmosImageUrl: string | null; desmosGuideMediaUrl: string | null };
  to: { desmosImageUrl: string | null; desmosGuideMediaUrl: string | null };
  objectName: string;
  /** What kind of bearer URL was stored, for the report. */
  legacyKind: 'firebase-download-token' | 'signed-url' | 'public-url';
}

function legacyKind(v: string): MediaRewrite['legacyKind'] {
  if (/[?&]token=/.test(v)) return 'firebase-download-token';
  if (/X-Goog-Signature=/.test(v)) return 'signed-url';
  return 'public-url';
}

/**
 * Pure migration plan: rows whose stored media value is a URL (not already the internal reference)
 * that points at our bucket are rewritten to `/media/<object>`. External links are left alone.
 */
export function planMediaMigration(rows: MediaRow[], bucket: string): MediaRewrite[] {
  const plan: MediaRewrite[] = [];
  for (const row of rows) {
    const current = row.desmosImageUrl || row.desmosGuideMediaUrl;
    if (!current || current.startsWith('/media/')) continue;
    const objectName = parseMediaRef(current, bucket);
    if (!objectName) continue;
    const ref = toInternalRef(objectName);
    plan.push({
      id: row.id,
      from: { desmosImageUrl: row.desmosImageUrl, desmosGuideMediaUrl: row.desmosGuideMediaUrl },
      to: { desmosImageUrl: ref, desmosGuideMediaUrl: ref },
      objectName,
      legacyKind: legacyKind(current),
    });
  }
  return plan;
}
