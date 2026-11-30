import type { Request, RequestHandler } from 'express';
import { parseMediaRef } from '../helpers/desmosMediaRefs.ts';
import type { MediaStorage } from '../services/mediaStorage.ts';

export interface GuideQuestion {
  id: number;
  code: string;
  isPublished: boolean;
  isPremium: boolean;
  approvalStatus?: string | null;
  desmosImageUrl?: string | null;
  desmosGuideMediaUrl?: string | null;
  desmosGuideMediaType?: string | null;
  desmosGuideText?: string | null;
}

type AuthedRequest = Request & {
  dbUser?: { id: number; role: string } | null;
  twoFactorVerified?: boolean;
  adminGateVerified?: boolean;
};

export interface GuideDeps {
  storage: MediaStorage | (() => Promise<MediaStorage>);
  loadQuestion(questionId: number): Promise<GuideQuestion | null>;
  hasPremium(req: AuthedRequest): Promise<boolean>;
  isAdmin(req: AuthedRequest): boolean;
  /** True when the student has an in-progress exam attempt that contains this question. */
  isExamLocked(userId: number, questionId: number): Promise<boolean>;
  now?: () => number;
}

/**
 * Turns a stored media value into something a browser may load:
 * - media in our bucket (internal ref, legacy Firebase token URL, previously signed URL) becomes a
 *   fresh short-lived V4 signed read URL, so no permanent bearer URL is ever returned;
 * - anything else (YouTube/Vimeo/Loom links, legacy database-served media) passes through.
 */
export async function resolveStoredMediaUrl(
  value: string | null | undefined,
  storage: MediaStorage
): Promise<string | null> {
  const raw = value?.trim() || null;
  if (!raw) return null;
  const objectName = parseMediaRef(raw, storage.bucketName);
  if (!objectName) return raw;
  const signed = await storage.signRead(objectName);
  return signed.url;
}

export function createDesmosGuideHandler(deps: GuideDeps): RequestHandler {
  return async (req, res) => {
    const authed = req as AuthedRequest;
    try {
      const userId = authed.dbUser?.id;
      if (!userId) return res.status(401).json({ error: 'Authentication required.' });
      const questionId = Number(req.params.questionId);
      if (!Number.isInteger(questionId) || questionId <= 0) {
        return res.status(400).json({ error: 'Invalid question ID.' });
      }

      const question = await deps.loadQuestion(questionId);
      if (!question) return res.status(404).json({ error: 'Question not found.' });

      const isAdmin = deps.isAdmin(authed);
      if (!isAdmin) {
        const hasPremium = await deps.hasPremium(authed);
        const published =
          question.isPublished && (!question.approvalStatus || question.approvalStatus === 'approved');
        if (!published || (question.isPremium && !hasPremium)) {
          const premiumBlock = published && question.isPremium && !hasPremium;
          return res.status(premiumBlock ? 402 : 403).json({
            error: premiumBlock
              ? 'This question requires a SatlyPrep Premium subscription.'
              : 'This question is not available.',
            ...(premiumBlock ? { code: 'PREMIUM_REQUIRED' } : {}),
          });
        }
        // Solutions must not leak while the student is taking an exam that contains the question.
        if (await deps.isExamLocked(userId, question.id)) {
          return res.status(403).json({
            error: 'Solutions for questions in your current exam are available after you finish it.',
            code: 'EXAM_QUESTION_LOCKED',
          });
        }
      }

      const storage = typeof deps.storage === 'function' ? await deps.storage() : deps.storage;
      const resolved = await resolveStoredMediaUrl(
        question.desmosImageUrl || question.desmosGuideMediaUrl,
        storage
      );
      // Signed URLs are bearer credentials: never cache the response that carries one.
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({
        questionId: question.id,
        code: question.code,
        desmosImageUrl: resolved,
        desmosGuideMediaUrl: resolved,
        desmosGuideMediaType: question.desmosGuideMediaType || null,
        desmosGuideText: question.desmosGuideText || null,
      });
    } catch (error) {
      console.error('Desmos guide request failed:', (error as { code?: unknown })?.code ?? 'error');
      return res.status(500).json({ error: 'Failed to load Desmos solution guide.' });
    }
  };
}
