/**
 * Pure helpers for Desmos guide media stored in Cloud Storage.
 *
 * The database stores a stable, non-secret reference (`/media/desmos-guides/<name>`), never a
 * Firebase download-token URL or a signed URL. Signed URLs are minted per request by the backend.
 */
import { randomBytes } from 'node:crypto';

export const DESMOS_PREFIX = 'desmos-guides/';
export const INTERNAL_REF_PREFIX = '/media/';

const MB = 1024 * 1024;

export const UPLOAD_POLICY: Record<string, { ext: string; maxBytes: number; kind: 'image' | 'video' }> = {
  'image/webp': { ext: 'webp', maxBytes: 2 * MB, kind: 'image' },
  'image/png': { ext: 'png', maxBytes: 2 * MB, kind: 'image' },
  'image/jpeg': { ext: 'jpg', maxBytes: 2 * MB, kind: 'image' },
  'image/gif': { ext: 'gif', maxBytes: 2 * MB, kind: 'image' },
  'video/mp4': { ext: 'mp4', maxBytes: 20 * MB, kind: 'video' },
  'video/webm': { ext: 'webm', maxBytes: 20 * MB, kind: 'video' },
};

const OBJECT_NAME_RE = /^desmos-guides\/[a-z0-9_-]{1,120}\.(webp|png|jpg|gif|mp4|webm)$/;

export function isValidObjectName(name: unknown): name is string {
  return typeof name === 'string' && OBJECT_NAME_RE.test(name);
}

export function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return cleaned || 'guide';
}

/** `desmos-guides/<slug>-<96-bit random hex>.<ext>`: unique and unguessable. */
export function buildObjectName(
  questionCode: string,
  contentType: string,
  randomHex: string = randomBytes(12).toString('hex')
): string {
  const policy = UPLOAD_POLICY[contentType];
  if (!policy) throw new Error('Unsupported content type.');
  return `${DESMOS_PREFIX}${sanitizeSlug(questionCode)}-${randomHex}.${policy.ext}`;
}

export function toInternalRef(objectName: string): string {
  return `${INTERNAL_REF_PREFIX}${objectName}`;
}

export function validateUploadRequest(input: {
  contentType: unknown;
  size: unknown;
}):
  | { ok: true; ext: string; maxBytes: number; kind: 'image' | 'video' }
  | { ok: false; error: string } {
  const policy = typeof input.contentType === 'string' ? UPLOAD_POLICY[input.contentType] : undefined;
  if (!policy) return { ok: false, error: 'Unsupported file type.' };
  const size = input.size;
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 1) {
    return { ok: false, error: 'Invalid file size.' };
  }
  if (size > policy.maxBytes) {
    return { ok: false, error: `File is too large (max ${policy.maxBytes / MB} MB for this type).` };
  }
  return { ok: true, ext: policy.ext, maxBytes: policy.maxBytes, kind: policy.kind };
}

/**
 * If `value` points at a `desmos-guides/` object in OUR bucket (internal ref, gs://, storage
 * host forms, Firebase download-token URL, or a previously signed URL), returns the object name.
 * Everything else (external video links, other buckets/hosts, legacy DB-served media) is null.
 */
export function parseMediaRef(value: string | null | undefined, bucket: string): string | null {
  const v = (value ?? '').trim();
  if (!v) return null;

  let candidate: string | null = null;
  if (v.startsWith(INTERNAL_REF_PREFIX)) {
    candidate = v.slice(INTERNAL_REF_PREFIX.length);
  } else if (v.startsWith('gs://')) {
    const rest = v.slice(5);
    const slash = rest.indexOf('/');
    if (slash > 0 && rest.slice(0, slash) === bucket) candidate = rest.slice(slash + 1);
  } else {
    let u: URL;
    try {
      u = new URL(v);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    try {
      if (host === 'storage.googleapis.com') {
        const prefix = `/${bucket}/`;
        if (u.pathname.startsWith(prefix)) candidate = decodeURIComponent(u.pathname.slice(prefix.length));
      } else if (host === `${bucket}.storage.googleapis.com`) {
        candidate = decodeURIComponent(u.pathname.slice(1));
      } else if (host === 'firebasestorage.googleapis.com') {
        const m = /^\/v0\/b\/([^/]+)\/o\/(.+)$/.exec(u.pathname);
        if (m && decodeURIComponent(m[1]) === bucket) candidate = decodeURIComponent(m[2]);
      }
    } catch {
      return null;
    }
  }
  return candidate !== null && isValidObjectName(candidate) ? candidate : null;
}
