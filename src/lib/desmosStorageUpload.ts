import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from './firebase.ts';

export interface CloudStorageUploadResult {
  url: string;
  storagePath: string;
  bytes: number;
  contentType: string;
}

function sanitizeCodeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/(^-+|-+$)/g, '');
  return cleaned || 'question';
}

function extensionForMime(mimeType: string): string {
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/gif') return 'gif';
  if (mimeType === 'video/webm') return 'webm';
  if (mimeType === 'video/mp4') return 'mp4';
  return 'bin';
}

/**
 * Uploads compressed Desmos guide images/videos directly from the admin's browser to
 * Firebase Cloud Storage (outside the Cloud Run app server), with immutable CDN cache headers.
 */
export async function uploadDesmosMediaToCloudStorage(params: {
  blob: Blob;
  contentType: string;
  questionCode: string;
}): Promise<CloudStorageUploadResult> {
  if (!auth.currentUser) {
    throw new Error(
      'Sign in with your Firebase admin account first to upload directly to Cloud Storage, or paste an external Cloud Storage / CDN URL below.'
    );
  }

  const slug = sanitizeCodeSlug(params.questionCode);
  const ext = extensionForMime(params.contentType);
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `desmos-guides/${slug}-${uniqueSuffix}.${ext}`;
  const objectRef = ref(storage, storagePath);

  const doUpload = () =>
    uploadBytes(objectRef, params.blob, {
      contentType: params.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    });

  try {
    try {
      await doUpload();
    } catch (firstErr) {
      // A newly granted admin claim only appears in the ID token after a refresh.
      if ((firstErr as { code?: string })?.code !== 'storage/unauthorized') throw firstErr;
      await auth.currentUser.getIdToken(true);
      await doUpload();
    }
    const url = await getDownloadURL(objectRef);
    return {
      url,
      storagePath,
      bytes: params.blob.size,
      contentType: params.contentType,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'storage/unauthorized' ||
      code === 'storage/unauthenticated' ||
      code === 'storage/bucket-not-found' ||
      code === 'storage/retry-limit-exceeded'
    ) {
      throw new Error(
        `Cloud Storage upload blocked (${code.replace('storage/', '')}). Enable Firebase Storage rules for desmos-guides/ or download the compressed WebP and host it on your Cloud Storage / CDN URL.`
      );
    }
    throw err instanceof Error
      ? err
      : new Error('Direct upload to Cloud Storage failed. You can still download the compressed WebP and paste its CDN URL.');
  }
}
