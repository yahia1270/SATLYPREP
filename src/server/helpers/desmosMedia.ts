export type ValidatedDesmosMediaMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'video/mp4'
  | 'video/webm';

export interface ParsedValidatedDesmosMedia {
  mimeType: ValidatedDesmosMediaMime;
  mediaKind: 'image' | 'video';
  base64: string;
  byteLength: number;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_VIDEO_BYTES = 20 * 1024 * 1024; // 20 MB

const ALLOWED_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

export function detectMimeFromMagicBytes(buf: Buffer): ValidatedDesmosMediaMime | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a / GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  // MP4: ....ftyp
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) {
    return 'video/mp4';
  }

  // WebM: EBML header 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return 'video/webm';
  }

  return null;
}

export function parseAndValidateDesmosMediaDataUrl(
  rawDataUrl: string
): ParsedValidatedDesmosMedia | null {
  const match =
    /^data:((?:image\/(?:png|jpeg|webp|gif))|(?:video\/(?:mp4|webm)));base64,([A-Za-z0-9+/=]+)$/.exec(
      rawDataUrl.trim()
    );
  if (!match) return null;

  const declaredMime = match[1];
  const base64Body = match[2];
  if (!ALLOWED_MIMES.has(declaredMime)) return null;

  const isVideo = declaredMime.startsWith('video/');
  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;

  if (base64Body.length > Math.ceil((maxBytes * 4) / 3) + 32) {
    return null;
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length < 32 || buffer.length > maxBytes) {
    return null;
  }

  const detectedMime = detectMimeFromMagicBytes(buffer);
  if (!detectedMime || detectedMime !== declaredMime) {
    return null;
  }

  return {
    mimeType: detectedMime,
    mediaKind: isVideo ? 'video' : 'image',
    base64: buffer.toString('base64'),
    byteLength: buffer.length,
  };
}
