import type { Request, RequestHandler, Response } from 'express';
import type { MediaRefQuestion, QuestionMediaKind } from '../helpers/mediaReferences.ts';

export type { MediaRefQuestion };

type AuthedRequest = Request & { dbUser?: { id: number; role: string } | null };

export interface QuestionMediaDeps {
  loadMedia(kind: QuestionMediaKind, id: number): Promise<{ mimeType: string; data: Buffer } | null>;
  findReferencingQuestions(kind: QuestionMediaKind, id: number): Promise<MediaRefQuestion[]>;
  hasPremium(req: AuthedRequest): Promise<boolean>;
  /** Verified administrator (role + 2FA + access code). Gets draft and unreferenced media. */
  isAdmin(req: AuthedRequest): boolean;
  /** Subset of `questionIds` contained in an in-progress exam of this user. */
  lockedQuestionIds(userId: number, questionIds: number[]): Promise<Set<number>>;
}

const notFound = (res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(404).json({ error: 'Media not found.' });
};

function send(req: Request, res: Response, mime: string, buffer: Buffer, cacheControl: string) {
  res.setHeader('Content-Type', mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Accept-Ranges', 'bytes');
  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : '';
  if (rangeHeader && buffer.length > 0) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), buffer.length - 1) : buffer.length - 1;
      if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end < buffer.length) {
        const chunk = buffer.subarray(start, end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${buffer.length}`);
        res.setHeader('Content-Length', chunk.length);
        return res.send(chunk);
      }
      res.status(416);
      res.setHeader('Content-Range', `bytes */${buffer.length}`);
      return res.end();
    }
  }
  res.setHeader('Content-Length', buffer.length);
  return res.send(buffer);
}

/**
 * Serves database-stored question diagrams / Desmos solution media only to users who may see a
 * question that actually references the file. Every refusal is the same 404 (no existence oracle).
 *
 * - Diagrams of a published, approved FREE question stay public and cacheable.
 * - Everything else needs a current entitlement, evaluated server-side per request.
 * - Desmos media is solution content: login required, never publicly cached, withheld while the
 *   student has an in-progress exam containing the referencing question.
 */
export function createQuestionMediaHandler(kind: QuestionMediaKind, deps: QuestionMediaDeps): RequestHandler {
  return async (req, res) => {
    try {
      const authed = req as AuthedRequest;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0 || !/^\d{1,9}$/.test(String(req.params.id))) return notFound(res);

      const file = await deps.loadMedia(kind, id);
      if (!file) return notFound(res);

      const user = authed.dbUser ?? null;
      if (user && deps.isAdmin(authed)) {
        return send(req, res, file.mimeType, file.data, 'private, no-store');
      }

      if (kind === 'desmos' && !user) return notFound(res);

      const refs = await deps.findReferencingQuestions(kind, id);
      let allowed = refs.filter(
        (q) => q.isPublished && (!q.approvalStatus || q.approvalStatus === 'approved')
      );
      if (allowed.some((q) => q.isPremium)) {
        const entitled = user ? await deps.hasPremium(authed) : false;
        if (!entitled) allowed = allowed.filter((q) => !q.isPremium);
      }
      if (kind === 'desmos' && user && allowed.length > 0) {
        const locked = await deps.lockedQuestionIds(user.id, allowed.map((q) => q.id));
        allowed = allowed.filter((q) => !locked.has(q.id));
      }
      if (allowed.length === 0) return notFound(res);

      const publicFreeDiagram = kind === 'diagram' && allowed.some((q) => !q.isPremium);
      return send(
        req,
        res,
        file.mimeType,
        file.data,
        publicFreeDiagram ? 'public, max-age=3600' : 'private, no-store'
      );
    } catch (error) {
      console.error('Question media request failed:', (error as { code?: unknown })?.code ?? 'error');
      return notFound(res);
    }
  };
}
