export type DesmosMediaKind = 'image' | 'video';

export interface DesmosGuideFields {
  hasDesmosGuide?: boolean;
  desmosImageUrl?: string | null;
  desmosGuideText?: string | null;
  desmosGuideMediaUrl?: string | null;
  desmosGuideMediaType?: string | null;
}

export function hasDesmosGuide(q: DesmosGuideFields | null | undefined): boolean {
  return Boolean(
    q?.hasDesmosGuide ||
      q?.desmosImageUrl?.trim() ||
      q?.desmosGuideText?.trim() ||
      q?.desmosGuideMediaUrl?.trim()
  );
}

export function isSafeDesmosMediaUrl(val: string | null | undefined): boolean {
  if (val === null || val === undefined) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getVideoEmbedUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || !isSafeDesmosMediaUrl(trimmed) || trimmed.startsWith('/')) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube
  if (host === 'youtu.be') {
    const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (/^[A-Za-z0-9_-]{6,20}$/.test(id)) {
      return `https://www.youtube-nocookie.com/embed/${id}`;
    }
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[A-Za-z0-9_-]{6,20}$/.test(vParam)) {
      return `https://www.youtube-nocookie.com/embed/${vParam}`;
    }
    const pathMatch = /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{6,20})/.exec(parsed.pathname);
    if (pathMatch) {
      return `https://www.youtube-nocookie.com/embed/${pathMatch[1]}`;
    }
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const match = /\/(?:video\/)?(\d{5,15})/.exec(parsed.pathname);
    if (match) {
      return `https://player.vimeo.com/video/${match[1]}`;
    }
  }

  // Loom
  if (host === 'loom.com') {
    const match = /^\/(?:share|embed)\/([a-f0-9]{16,40})/i.exec(parsed.pathname);
    if (match) {
      return `https://www.loom.com/embed/${match[1]}`;
    }
  }

  return null;
}

export function resolveDesmosMediaKind(
  url: string | null | undefined,
  explicitType?: string | null
): DesmosMediaKind | null {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return null;

  if (explicitType === 'video' || explicitType === 'image') {
    return explicitType;
  }

  if (getVideoEmbedUrl(trimmed)) return 'video';

  try {
    const parsed = new URL(trimmed, 'https://satlyprep.local');
    const kindParam = parsed.searchParams.get('kind');
    if (kindParam === 'video' || kindParam === 'image') return kindParam;
    if (/\.(mp4|webm|ogg|mov|m4v)$/i.test(parsed.pathname)) return 'video';
  } catch {
    if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(trimmed)) return 'video';
  }

  return 'image';
}
