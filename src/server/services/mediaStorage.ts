/**
 * Backend-issued, short-lived Google Cloud Storage V4 signed URLs for Desmos guide media.
 *
 * Signed URLs are bearer credentials: whoever holds one can use it until it expires. They are
 * therefore short-lived, scoped to ONE object (and for uploads to one method, content type and
 * exact size), and only issued after the SATlyPrep authorisation checks in the route layer.
 * Signing uses the runtime service account (Cloud Run: IAM signBlob via ADC): no key material is
 * ever stored in, or returned by, this application.
 */
import type { Bucket } from '@google-cloud/storage';
import firebaseConfig from '../../../firebase-applet-config.json';

export const UPLOAD_URL_TTL_SEC = 300; // 5 minutes
export const READ_URL_TTL_SEC = 600; // 10 minutes

export interface SignedUpload {
  url: string;
  /** Headers the client MUST send unchanged: they are part of the signature. */
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface UrlSigner {
  signUpload(
    objectName: string,
    opts: { contentType: string; size: number; ttlSec?: number }
  ): Promise<SignedUpload>;
  signRead(objectName: string, opts?: { ttlSec?: number }): Promise<{ url: string; expiresAt: Date }>;
}

export interface MediaObjectOps {
  /** First `length` bytes plus total size; null when the object does not exist. */
  readHead(
    objectName: string,
    length: number
  ): Promise<{ bytes: Buffer; size: number; contentType?: string } | null>;
  deleteObject(objectName: string): Promise<void>;
  /** Removes Firebase download tokens so no permanent bearer URL can exist for the object. */
  clearDownloadTokens(objectName: string): Promise<void>;
}

export interface MediaStorage extends UrlSigner, MediaObjectOps {
  bucketName: string;
}

export function createGcsUrlSigner(bucket: Bucket, now: () => number = Date.now): UrlSigner {
  return {
    async signUpload(objectName, { contentType, size, ttlSec = UPLOAD_URL_TTL_SEC }) {
      const t = now();
      const expiresAt = new Date(t + ttlSec * 1000);
      const extensionHeaders = {
        // Create-only: GCS answers 412 if the object already exists, so no overwrite is possible.
        'x-goog-if-generation-match': '0',
        // Exact byte size. GCS rejects any other length; V4 PUT URLs have no other size control.
        'x-goog-content-length-range': `${size},${size}`,
      };
      const [url] = await bucket.file(objectName).getSignedUrl({
        version: 'v4',
        action: 'write',
        accessibleAt: new Date(t),
        expires: expiresAt.getTime(),
        contentType,
        extensionHeaders,
      });
      return { url, headers: { 'Content-Type': contentType, ...extensionHeaders }, expiresAt };
    },
    async signRead(objectName, { ttlSec = READ_URL_TTL_SEC } = {}) {
      const t = now();
      const expiresAt = new Date(t + ttlSec * 1000);
      const [url] = await bucket.file(objectName).getSignedUrl({
        version: 'v4',
        action: 'read',
        accessibleAt: new Date(t),
        expires: expiresAt.getTime(),
        responseDisposition: 'inline',
      });
      return { url, expiresAt };
    },
  };
}

export function createGcsObjectOps(bucket: Bucket): MediaObjectOps {
  return {
    async readHead(objectName, length) {
      const file = bucket.file(objectName);
      const [exists] = await file.exists();
      if (!exists) return null;
      const [meta] = await file.getMetadata();
      const [bytes] = await file.download({ start: 0, end: Math.max(0, length - 1) });
      return {
        bytes,
        size: Number(meta.size ?? 0),
        contentType: typeof meta.contentType === 'string' ? meta.contentType : undefined,
      };
    },
    async deleteObject(objectName) {
      await bucket.file(objectName).delete({ ignoreNotFound: true });
    },
    async clearDownloadTokens(objectName) {
      await bucket.file(objectName).setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
    },
  };
}

export function createMediaStorage(parts: {
  bucketName: string;
  signer: UrlSigner;
  ops: MediaObjectOps;
}): MediaStorage {
  return { bucketName: parts.bucketName, ...parts.signer, ...parts.ops };
}

let cached: MediaStorage | null = null;

/** Lazily builds the production instance from the Admin SDK default credentials. */
export async function getMediaStorage(): Promise<MediaStorage> {
  if (cached) return cached;
  const { getStorage } = await import('firebase-admin/storage');
  const bucketName = configuredMediaBucketName();
  await import('../../lib/firebase-admin.ts'); // ensures the Admin app is initialised
  const bucket = getStorage().bucket(bucketName) as unknown as Bucket;
  cached = createMediaStorage({
    bucketName,
    signer: createGcsUrlSigner(bucket),
    ops: createGcsObjectOps(bucket),
  });
  return cached;
}

export function configuredMediaBucketName(): string {
  return process.env.GCS_MEDIA_BUCKET?.trim() || firebaseConfig.storageBucket;
}
