/**
 * Test support: an offline model of Google Cloud Storage's V4 signed-URL verification.
 *
 * It generates a throw-away RSA key, builds a real `@google-cloud/storage` Bucket that signs
 * locally (no network, no real service account), and verifies requests the way GCS does:
 * expiry, signed headers, path/query integrity and the RSA signature. It also models the
 * `x-goog-if-generation-match: 0` precondition and `x-goog-content-length-range`.
 *
 * It cannot prove GCS itself enforces these headers; that is documented Google behaviour.
 */
import { createHash, createVerify, generateKeyPairSync } from 'node:crypto';
import { Storage } from '@google-cloud/storage';
import type { MediaObjectOps } from '../services/mediaStorage.ts';

export interface FakeObject {
  data: Buffer;
  contentType: string;
  downloadTokens: string | null;
}

export class GcsRejection extends Error {
  constructor(
    public readonly status: number,
    public readonly reason: string
  ) {
    super(`${status} ${reason}`);
  }
}

function parseGoogDate(d: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(d);
  if (!m) throw new GcsRejection(400, 'bad X-Goog-Date');
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

export function createFakeGcs(bucketName = 'test-bucket') {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const clientEmail = 'signer@test-project.iam.gserviceaccount.com';
  const storage = new Storage({
    projectId: 'test-project',
    credentials: {
      client_email: clientEmail,
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    },
  });
  const bucket = storage.bucket(bucketName);
  const objects = new Map<string, FakeObject>();
  const deleted: string[] = [];

  /** Verifies a signed request the way GCS does and returns the object name. */
  function verify(
    method: string,
    rawUrl: string,
    headers: Record<string, string>,
    now: number
  ): { objectName: string; signedHeaders: Record<string, string> } {
    const url = new URL(rawUrl);
    const q = url.searchParams;
    if (q.get('X-Goog-Algorithm') !== 'GOOG4-RSA-SHA256') throw new GcsRejection(400, 'algorithm');
    const date = q.get('X-Goog-Date') ?? '';
    const expires = Number(q.get('X-Goog-Expires'));
    if (!Number.isFinite(expires) || expires <= 0 || expires > 604800) throw new GcsRejection(400, 'expires');
    if (now > parseGoogDate(date) + expires * 1000) throw new GcsRejection(403, 'ExpiredToken');

    const signedHeaderNames = (q.get('X-Goog-SignedHeaders') ?? '').split(';');
    const lower: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = String(v).trim();
    lower.host = url.host;
    const canonicalHeaders = signedHeaderNames
      .map((name) => {
        if (lower[name] === undefined) throw new GcsRejection(403, `missing signed header ${name}`);
        return `${name}:${lower[name]}\n`;
      })
      .join('');

    const rawQuery = url.search
      .replace(/^\?/, '')
      .split('&')
      .filter((p) => p && !p.startsWith('X-Goog-Signature='))
      .sort()
      .join('&');
    const canonicalRequest = [
      method,
      url.pathname,
      rawQuery,
      canonicalHeaders,
      signedHeaderNames.join(';'),
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const scope = (q.get('X-Goog-Credential') ?? '').split('/').slice(1).join('/');
    const toSign = [
      'GOOG4-RSA-SHA256',
      date,
      scope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');
    const ok = createVerify('RSA-SHA256')
      .update(toSign)
      .verify(publicKey, Buffer.from(q.get('X-Goog-Signature') ?? '', 'hex'));
    if (!ok) throw new GcsRejection(403, 'SignatureDoesNotMatch');

    const prefix = `/${bucketName}/`;
    if (!url.pathname.startsWith(prefix)) throw new GcsRejection(403, 'wrong bucket');
    const objectName = decodeURIComponent(url.pathname.slice(prefix.length));
    const signedHeaders: Record<string, string> = {};
    for (const n of signedHeaderNames) signedHeaders[n] = lower[n];
    return { objectName, signedHeaders };
  }

  function put(rawUrl: string, headers: Record<string, string>, body: Buffer, now = Date.now()) {
    const { objectName, signedHeaders } = verify('PUT', rawUrl, headers, now);
    const range = signedHeaders['x-goog-content-length-range'];
    if (range) {
      const [min, max] = range.split(',').map(Number);
      if (body.length < min || body.length > max) throw new GcsRejection(400, 'EntityTooLarge/Small');
    }
    if (signedHeaders['x-goog-if-generation-match'] === '0' && objects.has(objectName)) {
      throw new GcsRejection(412, 'conditionNotMet');
    }
    objects.set(objectName, {
      data: Buffer.from(body),
      contentType: signedHeaders['content-type'] ?? 'application/octet-stream',
      downloadTokens: null,
    });
    return objectName;
  }

  function get(rawUrl: string, now = Date.now()): FakeObject {
    const { objectName } = verify('GET', rawUrl, {}, now);
    const obj = objects.get(objectName);
    if (!obj) throw new GcsRejection(404, 'NoSuchKey');
    return obj;
  }

  const ops: MediaObjectOps = {
    async readHead(objectName, length) {
      const o = objects.get(objectName);
      if (!o) return null;
      return { bytes: o.data.subarray(0, length), size: o.data.length, contentType: o.contentType };
    },
    async deleteObject(objectName) {
      objects.delete(objectName);
      deleted.push(objectName);
    },
    async clearDownloadTokens(objectName) {
      const o = objects.get(objectName);
      if (o) o.downloadTokens = null;
    },
  };

  return { bucket, bucketName, objects, deleted, ops, put, get, verify, clientEmail };
}
