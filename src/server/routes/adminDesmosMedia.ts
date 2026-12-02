import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { detectMimeFromMagicBytes } from '../helpers/desmosMedia.ts';
import { checkStrictAdminContext } from '../helpers/desmosMediaAccess.ts';
import {
  UPLOAD_POLICY,
  buildObjectName,
  isValidObjectName,
  toInternalRef,
  validateUploadRequest,
} from '../helpers/desmosMediaRefs.ts';
import { type MediaStorage, UPLOAD_URL_TTL_SEC } from '../services/mediaStorage.ts';

export interface MediaAuditEvent {
  eventType: string;
  severity: 'info' | 'warning' | 'alert';
  userId: number | null;
  endpoint: string;
  details: Record<string, unknown>;
}

export interface AdminDesmosMediaDeps {
  storage: MediaStorage | (() => Promise<MediaStorage>);
  audit?: (event: MediaAuditEvent) => Promise<void>;
  now?: () => number;
}

const uploadBody = z.object({
  questionCode: z.string().min(1).max(100),
  contentType: z.string().min(1).max(100),
  size: z.number(),
});
const finalizeBody = z.object({ objectName: z.string().min(1).max(300) });

async function defaultAudit(e: MediaAuditEvent): Promise<void> {
  const { logSecurityEvent } = await import('../helpers/securityAudit.ts');
  await logSecurityEvent({
    eventType: e.eventType,
    severity: e.severity,
    userId: e.userId,
    endpoint: e.endpoint,
    details: e.details,
  });
}

/**
 * Mounted under the admin router (which already applies requireAuth + requireAdmin). The strict
 * context check is repeated here so these endpoints stay safe even if mounted elsewhere.
 */
export function createAdminDesmosMediaRouter(deps: AdminDesmosMediaDeps): Router {
  const router = Router();
  const audit = async (e: MediaAuditEvent) => {
    try {
      await (deps.audit ?? defaultAudit)(e);
    } catch {
      // auditing must never break the request
    }
  };
  const getStorage = async (): Promise<MediaStorage> =>
    typeof deps.storage === 'function' ? deps.storage() : deps.storage;

  function guard(req: Request, res: Response, endpoint: string) {
    const decision = checkStrictAdminContext(req);
    if (decision.ok) return decision;
    if (decision.status === 403) {
      void audit({
        eventType: 'DESMOS_UPLOAD_URL_DENIED',
        severity: 'warning',
        userId: (req as Request & { dbUser?: { id?: number } }).dbUser?.id ?? null,
        endpoint,
        details: { code: decision.code },
      });
    }
    res.status(decision.status).json({ error: decision.error, code: decision.code });
    return null;
  }

  router.post('/upload-url', async (req, res) => {
    const who = guard(req, res, '/api/admin/desmos-media/upload-url');
    if (!who) return;
    const parsed = uploadBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
    const check = validateUploadRequest({ contentType: parsed.data.contentType, size: parsed.data.size });
    if (!check.ok) return res.status(400).json({ error: check.error });

    try {
      const storage = await getStorage();
      const objectName = buildObjectName(parsed.data.questionCode, parsed.data.contentType);
      const signed = await storage.signUpload(objectName, {
        contentType: parsed.data.contentType,
        size: parsed.data.size,
        ttlSec: UPLOAD_URL_TTL_SEC,
      });
      void audit({
        eventType: 'DESMOS_UPLOAD_URL_ISSUED',
        severity: 'info',
        userId: who.userId,
        endpoint: '/api/admin/desmos-media/upload-url',
        details: { objectName, contentType: parsed.data.contentType, size: parsed.data.size },
      });
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({
        uploadUrl: signed.url,
        headers: signed.headers,
        objectName,
        ref: toInternalRef(objectName),
        expiresAt: signed.expiresAt.toISOString(),
        maxBytes: check.maxBytes,
      });
    } catch (err) {
      console.error('Failed to issue Desmos upload URL:', (err as { code?: unknown })?.code ?? 'error');
      return res.status(502).json({ error: 'Could not prepare the upload. Please try again.' });
    }
  });

  /** Called after the browser PUT. Verifies the stored bytes really are the declared media type. */
  router.post('/finalize', async (req, res) => {
    const who = guard(req, res, '/api/admin/desmos-media/finalize');
    if (!who) return;
    const parsed = finalizeBody.safeParse(req.body);
    if (!parsed.success || !isValidObjectName(parsed.data.objectName)) {
      return res.status(400).json({ error: 'Invalid object name.' });
    }
    const { objectName } = parsed.data;
    try {
      const storage = await getStorage();
      const head = await storage.readHead(objectName, 64);
      if (!head) return res.status(404).json({ error: 'Upload not found.' });

      const ext = objectName.slice(objectName.lastIndexOf('.') + 1);
      const expectedMime = Object.keys(UPLOAD_POLICY).find((m) => UPLOAD_POLICY[m].ext === ext);
      const policy = expectedMime ? UPLOAD_POLICY[expectedMime] : null;
      const detected = detectMimeFromMagicBytes(head.bytes);
      if (!policy || detected !== expectedMime || head.size < 1 || head.size > policy.maxBytes) {
        await storage.deleteObject(objectName);
        void audit({
          eventType: 'DESMOS_UPLOAD_REJECTED',
          severity: 'warning',
          userId: who.userId,
          endpoint: '/api/admin/desmos-media/finalize',
          details: { objectName, detected: detected ?? 'unknown' },
        });
        return res.status(422).json({ error: 'The uploaded file is not a valid media file and was removed.' });
      }

      await storage.clearDownloadTokens(objectName);
      const preview = await storage.signRead(objectName);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({
        ref: toInternalRef(objectName),
        previewUrl: preview.url,
        previewExpiresAt: preview.expiresAt.toISOString(),
        contentType: expectedMime,
        mediaKind: policy.kind,
        size: head.size,
      });
    } catch (err) {
      console.error('Failed to finalize Desmos upload:', (err as { code?: unknown })?.code ?? 'error');
      return res.status(502).json({ error: 'Could not verify the upload. Please try again.' });
    }
  });

  return router;
}
