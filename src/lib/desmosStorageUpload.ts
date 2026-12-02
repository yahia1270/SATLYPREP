export interface CloudStorageUploadResult {
  /** Stable internal reference (`/media/desmos-guides/...`). Store this, never a signed URL. */
  url: string;
  storagePath: string;
  bytes: number;
  contentType: string;
  /** Short-lived signed URL, for previewing right after the upload only. */
  previewUrl: string | null;
}

type ApiFetch = <T = unknown>(url: string, options?: RequestInit) => Promise<T>;

interface UploadUrlResponse {
  uploadUrl: string;
  headers: Record<string, string>;
  objectName: string;
  ref: string;
}

interface FinalizeResponse {
  ref: string;
  previewUrl: string;
}

/**
 * Uploads compressed Desmos guide media straight from the admin's browser to Cloud Storage using a
 * short-lived signed URL issued by the backend after the full administrator checks (session, 2FA,
 * access code). The browser never receives credentials and cannot choose the object path.
 *
 *   1. POST /api/admin/desmos-media/upload-url   -> signed PUT URL for one new object
 *   2. PUT  <signed URL>                          -> bytes go to Cloud Storage
 *   3. POST /api/admin/desmos-media/finalize      -> server verifies the stored bytes
 */
export async function uploadDesmosMediaToCloudStorage(params: {
  apiFetch: ApiFetch;
  blob: Blob;
  contentType: string;
  questionCode: string;
}): Promise<CloudStorageUploadResult> {
  const { apiFetch, blob, contentType, questionCode } = params;

  const issued = await apiFetch<UploadUrlResponse>('/api/admin/desmos-media/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questionCode, contentType, size: blob.size }),
  });

  let putRes: Response;
  try {
    putRes = await fetch(issued.uploadUrl, { method: 'PUT', headers: issued.headers, body: blob });
  } catch {
    throw new Error(
      'The upload to Cloud Storage was blocked. Check the bucket CORS configuration (docs/security/ADMIN_CLAIMS.md).'
    );
  }
  if (!putRes.ok) {
    throw new Error(
      putRes.status === 412
        ? 'That file name already exists. Please try the upload again.'
        : `Cloud Storage rejected the upload (${putRes.status}). The link may have expired: try again.`
    );
  }

  const done = await apiFetch<FinalizeResponse>('/api/admin/desmos-media/finalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ objectName: issued.objectName }),
  });

  return {
    url: done.ref,
    storagePath: issued.objectName,
    bytes: blob.size,
    contentType,
    previewUrl: done.previewUrl ?? null,
  };
}
