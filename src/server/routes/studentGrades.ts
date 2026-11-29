import { Router } from 'express';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { studentGradeImages, studentGradeVerifications } from '../../db/schema.ts';
import { checkPublicStudentName } from '../../lib/publicStudentName.ts';
import { AuthRequest, optionalAuth } from '../../middleware/auth.ts';
import { isAdminUser, parsePositiveIntId } from '../helpers/dbPermissions.ts';
import { getHiddenTabs } from '../helpers/uiSettings.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';

const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB decoded binary image limit
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface ParsedValidatedImage {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
  byteLength: number;
}

function detectImageMimeFromMagicBytes(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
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

  return null;
}

export function parseAndValidateImageDataUrl(rawDataUrl: string): ParsedValidatedImage | null {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    rawDataUrl.trim()
  );
  if (!match) return null;

  const declaredMime = match[1];
  const base64Body = match[2];
  if (!ALLOWED_MIME_TYPES.has(declaredMime)) return null;

  // Guard against overly huge base64 strings before decoding
  if (base64Body.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16) {
    return null;
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length < 32 || buffer.length > MAX_IMAGE_BYTES) {
    return null;
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime || detectedMime !== declaredMime) {
    return null;
  }

  return {
    mimeType: detectedMime,
    base64: buffer.toString('base64'),
    byteLength: buffer.length,
  };
}

function formatScoreText(params: {
  scoreText?: string | null;
  rwScore?: number | null;
  mathScore?: number | null;
}): string {
  const cleaned = (params.scoreText || '').trim();
  if (cleaned) return cleaned;
  if (
    typeof params.rwScore === 'number' &&
    typeof params.mathScore === 'number' &&
    params.rwScore >= 200 &&
    params.mathScore >= 200
  ) {
    return `${params.rwScore + params.mathScore}`;
  }
  return '';
}

function serializeStudentGradeMeta(row: {
  id: number;
  studentName: string;
  scoreText: string;
  rwScore: number | null;
  mathScore: number | null;
  examSession: string;
  caption: string;
  mimeType: string;
  watermarkStampText: string;
  sortOrder: number;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  const version = new Date(row.updatedAt).getTime() || Date.now();
  return {
    id: row.id,
    studentName: row.studentName,
    scoreText: row.scoreText,
    rwScore: row.rwScore,
    mathScore: row.mathScore,
    examSession: row.examSession,
    caption: row.caption,
    mimeType: row.mimeType,
    watermarkStampText: row.watermarkStampText,
    sortOrder: row.sortOrder,
    isPublished: row.isPublished,
    imageUrl: `/api/student-grades/${row.id}/image?v=${version}`,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Map of grade image id → verified flag. Missing table (not migrated yet) → nothing verified. */
async function getVerificationMap(ids: number[]): Promise<Map<number, boolean>> {
  const map = new Map<number, boolean>();
  if (ids.length === 0) return map;
  try {
    const rows = await db
      .select({
        id: studentGradeVerifications.gradeImageId,
        ok: studentGradeVerifications.isVerifiedPlatformStudent,
      })
      .from(studentGradeVerifications)
      .where(inArray(studentGradeVerifications.gradeImageId, ids));
    for (const r of rows) map.set(r.id, r.ok);
  } catch {
    // table not created yet
  }
  return map;
}

async function serializeWithVerification(rows: Parameters<typeof serializeStudentGradeMeta>[0][]) {
  const verified = await getVerificationMap(rows.map((r) => r.id));
  return rows.map((r) => ({
    ...serializeStudentGradeMeta(r),
    isVerifiedPlatformStudent: verified.get(r.id) ?? false,
  }));
}

export const studentGradesRouter = Router();

studentGradesRouter.get('/', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const canViewDrafts = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!canViewDrafts && (await getHiddenTabs()).includes('student-grades')) {
      return res.status(404).json({ error: 'Student Results is currently unavailable.' });
    }
    const includeUnpublished =
      canViewDrafts && String(req.query.includeUnpublished || '').toLowerCase() === 'true';

    const rows = await db
      .select({
        id: studentGradeImages.id,
        studentName: studentGradeImages.studentName,
        scoreText: studentGradeImages.scoreText,
        rwScore: studentGradeImages.rwScore,
        mathScore: studentGradeImages.mathScore,
        examSession: studentGradeImages.examSession,
        caption: studentGradeImages.caption,
        mimeType: studentGradeImages.mimeType,
        watermarkStampText: studentGradeImages.watermarkStampText,
        sortOrder: studentGradeImages.sortOrder,
        isPublished: studentGradeImages.isPublished,
        createdAt: studentGradeImages.createdAt,
        updatedAt: studentGradeImages.updatedAt,
      })
      .from(studentGradeImages)
      .where(includeUnpublished ? undefined : eq(studentGradeImages.isPublished, true))
      .orderBy(asc(studentGradeImages.sortOrder), desc(studentGradeImages.createdAt));

    const grades = await serializeWithVerification(rows);
    res.json({
      grades,
      hasVerifiedResults: grades.some((g) => g.isPublished && g.isVerifiedPlatformStudent),
    });
  } catch (error) {
    console.error('Error loading student grades:', error);
    res.status(500).json({ error: 'Failed to load student grades.' });
  }
});

studentGradesRouter.get('/:id/image', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid image ID.' });
    }

    const [row] = await db
      .select({
        id: studentGradeImages.id,
        mimeType: studentGradeImages.mimeType,
        imageDataBase64: studentGradeImages.imageDataBase64,
        isPublished: studentGradeImages.isPublished,
      })
      .from(studentGradeImages)
      .where(eq(studentGradeImages.id, id))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: 'Student grade image not found.' });
    }

    const isAdmin = isAdminUser(req.dbUser, req.twoFactorVerified, req.adminGateVerified);
    if (!isAdmin && (await getHiddenTabs()).includes('student-grades')) {
      return res.status(404).json({ error: 'Student Results is currently unavailable.' });
    }
    if (!row.isPublished && !isAdmin) {
      return res.status(404).json({ error: 'Student grade image not found.' });
    }

    if (!ALLOWED_MIME_TYPES.has(row.mimeType)) {
      return res.status(415).json({ error: 'Unsupported stored image format.' });
    }

    const buffer = Buffer.from(row.imageDataBase64, 'base64');
    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader(
      'Cache-Control',
      row.isPublished ? 'public, max-age=3600' : 'private, no-store'
    );
    return res.send(buffer);
  } catch (error) {
    console.error('Error serving student grade image:', error);
    return res.status(500).json({ error: 'Failed to load student grade image.' });
  }
});

const scorePartSchema = z.number().int().min(200).max(800).nullable().optional();

const createStudentGradeSchema = z.object({
  studentName: z.string().trim().min(1).max(80).default('SatlyPrep Student'),
  scoreText: z.string().trim().max(40).optional().default(''),
  rwScore: scorePartSchema,
  mathScore: scorePartSchema,
  examSession: z.string().trim().max(60).optional().default(''),
  caption: z.string().trim().max(300).optional().default(''),
  watermarkStampText: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .optional()
    .default('SatlyPrep · Student Result'),
  sortOrder: z.number().int().min(-9999).max(9999).optional().default(0),
  isPublished: z.boolean().optional().default(true),
  imageDataUrl: z.string().min(40),
  // Admin confirms personal data (full name, registration number, DOB…) is hidden.
  privacyConfirmed: z.literal(true, {
    message: 'Confirm that the image hides the student’s full name, registration number and other personal data.',
  }),
});

const updateStudentGradeSchema = z.object({
  studentName: z.string().trim().min(1).max(80).optional(),
  scoreText: z.string().trim().max(40).optional(),
  rwScore: scorePartSchema,
  mathScore: scorePartSchema,
  examSession: z.string().trim().max(60).optional(),
  caption: z.string().trim().max(300).optional(),
  watermarkStampText: z.string().trim().min(2).max(80).optional(),
  sortOrder: z.number().int().min(-9999).max(9999).optional(),
  isPublished: z.boolean().optional(),
  imageDataUrl: z.string().min(40).optional(),
  privacyConfirmed: z.boolean().optional(),
});

export const adminStudentGradesRouter = Router();

adminStudentGradesRouter.get('/', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: studentGradeImages.id,
        studentName: studentGradeImages.studentName,
        scoreText: studentGradeImages.scoreText,
        rwScore: studentGradeImages.rwScore,
        mathScore: studentGradeImages.mathScore,
        examSession: studentGradeImages.examSession,
        caption: studentGradeImages.caption,
        mimeType: studentGradeImages.mimeType,
        watermarkStampText: studentGradeImages.watermarkStampText,
        sortOrder: studentGradeImages.sortOrder,
        isPublished: studentGradeImages.isPublished,
        createdAt: studentGradeImages.createdAt,
        updatedAt: studentGradeImages.updatedAt,
      })
      .from(studentGradeImages)
      .orderBy(asc(studentGradeImages.sortOrder), desc(studentGradeImages.createdAt));

    const grades = await serializeWithVerification(rows);
    res.json({
      grades,
      hasVerifiedResults: grades.some((g) => g.isPublished && g.isVerifiedPlatformStudent),
    });
  } catch (error) {
    console.error('Error in GET /api/admin/student-grades:', error);
    res.status(500).json({ error: 'Failed to load student grades.' });
  }
});

adminStudentGradesRouter.post('/', async (req: AuthRequest, res) => {
  try {
    const parsed = createStudentGradeSchema.safeParse(req.body);
    if (!parsed.success) {
      const privacyIssue = parsed.error.issues.find((i) => i.path[0] === 'privacyConfirmed');
      return res
        .status(400)
        .json({ error: privacyIssue?.message || 'Invalid student grade upload payload.' });
    }
    const nameError = checkPublicStudentName(parsed.data.studentName);
    if (nameError) return res.status(400).json({ error: nameError });

    const validatedImage = parseAndValidateImageDataUrl(parsed.data.imageDataUrl);
    if (!validatedImage) {
      return res.status(400).json({
        error:
          'Invalid image file. Only PNG, JPEG, or WebP images up to 3 MB are allowed.',
      });
    }

    const resolvedScoreText = formatScoreText({
      scoreText: parsed.data.scoreText,
      rwScore: parsed.data.rwScore ?? null,
      mathScore: parsed.data.mathScore ?? null,
    });

    const [created] = await db
      .insert(studentGradeImages)
      .values({
        studentName: parsed.data.studentName,
        scoreText: resolvedScoreText,
        rwScore: parsed.data.rwScore ?? null,
        mathScore: parsed.data.mathScore ?? null,
        examSession: parsed.data.examSession,
        caption: parsed.data.caption,
        mimeType: validatedImage.mimeType,
        imageDataBase64: validatedImage.base64,
        watermarkStampText: parsed.data.watermarkStampText,
        sortOrder: parsed.data.sortOrder,
        isPublished: parsed.data.isPublished,
        uploadedByUserId: req.dbUser?.id ?? null,
        updatedAt: new Date(),
      })
      .returning({
        id: studentGradeImages.id,
        studentName: studentGradeImages.studentName,
        scoreText: studentGradeImages.scoreText,
        rwScore: studentGradeImages.rwScore,
        mathScore: studentGradeImages.mathScore,
        examSession: studentGradeImages.examSession,
        caption: studentGradeImages.caption,
        mimeType: studentGradeImages.mimeType,
        watermarkStampText: studentGradeImages.watermarkStampText,
        sortOrder: studentGradeImages.sortOrder,
        isPublished: studentGradeImages.isPublished,
        createdAt: studentGradeImages.createdAt,
        updatedAt: studentGradeImages.updatedAt,
      });

    void logSecurityEvent({
      eventType: 'ADMIN_STUDENT_GRADE_UPLOADED',
      severity: 'info',
      req,
      userId: req.dbUser?.id,
      userEmail: req.dbUser?.email,
      endpoint: '/api/admin/student-grades',
      details: {
        gradeId: created.id,
        studentName: created.studentName,
        mimeType: created.mimeType,
        byteLength: validatedImage.byteLength,
      },
    });

    return res.status(201).json({ grade: serializeStudentGradeMeta(created) });
  } catch (error) {
    console.error('Error in POST /api/admin/student-grades:', error);
    return res.status(500).json({ error: 'Failed to upload student grade image.' });
  }
});

adminStudentGradesRouter.patch('/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid student grade ID.' });
    }

    const parsed = updateStudentGradeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid student grade update payload.' });
    }
    if (parsed.data.imageDataUrl && parsed.data.privacyConfirmed !== true) {
      return res.status(400).json({
        error: 'Confirm that the replacement image hides the student’s full name, registration number and other personal data.',
      });
    }
    if (parsed.data.studentName !== undefined) {
      const nameError = checkPublicStudentName(parsed.data.studentName);
      if (nameError) return res.status(400).json({ error: nameError });
    }

    const [existing] = await db
      .select({
        id: studentGradeImages.id,
        rwScore: studentGradeImages.rwScore,
        mathScore: studentGradeImages.mathScore,
        scoreText: studentGradeImages.scoreText,
      })
      .from(studentGradeImages)
      .where(eq(studentGradeImages.id, id))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Student grade image not found.' });
    }

    const updateSet: Partial<typeof studentGradeImages.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.studentName !== undefined) updateSet.studentName = parsed.data.studentName;
    if (parsed.data.rwScore !== undefined) updateSet.rwScore = parsed.data.rwScore;
    if (parsed.data.mathScore !== undefined) updateSet.mathScore = parsed.data.mathScore;
    if (parsed.data.examSession !== undefined) updateSet.examSession = parsed.data.examSession;
    if (parsed.data.caption !== undefined) updateSet.caption = parsed.data.caption;
    if (parsed.data.watermarkStampText !== undefined) {
      updateSet.watermarkStampText = parsed.data.watermarkStampText;
    }
    if (parsed.data.sortOrder !== undefined) updateSet.sortOrder = parsed.data.sortOrder;
    if (parsed.data.isPublished !== undefined) updateSet.isPublished = parsed.data.isPublished;

    if (
      parsed.data.scoreText !== undefined ||
      parsed.data.rwScore !== undefined ||
      parsed.data.mathScore !== undefined
    ) {
      updateSet.scoreText = formatScoreText({
        scoreText: parsed.data.scoreText ?? existing.scoreText,
        rwScore: parsed.data.rwScore !== undefined ? parsed.data.rwScore : existing.rwScore,
        mathScore:
          parsed.data.mathScore !== undefined ? parsed.data.mathScore : existing.mathScore,
      });
    }

    if (parsed.data.imageDataUrl !== undefined) {
      const validatedImage = parseAndValidateImageDataUrl(parsed.data.imageDataUrl);
      if (!validatedImage) {
        return res.status(400).json({
          error:
            'Invalid image file. Only PNG, JPEG, or WebP images up to 3 MB are allowed.',
        });
      }
      updateSet.mimeType = validatedImage.mimeType;
      updateSet.imageDataBase64 = validatedImage.base64;
    }

    const [updated] = await db
      .update(studentGradeImages)
      .set(updateSet)
      .where(eq(studentGradeImages.id, id))
      .returning({
        id: studentGradeImages.id,
        studentName: studentGradeImages.studentName,
        scoreText: studentGradeImages.scoreText,
        rwScore: studentGradeImages.rwScore,
        mathScore: studentGradeImages.mathScore,
        examSession: studentGradeImages.examSession,
        caption: studentGradeImages.caption,
        mimeType: studentGradeImages.mimeType,
        watermarkStampText: studentGradeImages.watermarkStampText,
        sortOrder: studentGradeImages.sortOrder,
        isPublished: studentGradeImages.isPublished,
        createdAt: studentGradeImages.createdAt,
        updatedAt: studentGradeImages.updatedAt,
      });

    return res.json({ grade: serializeStudentGradeMeta(updated) });
  } catch (error) {
    console.error('Error in PATCH /api/admin/student-grades/:id:', error);
    return res.status(500).json({ error: 'Failed to update student grade entry.' });
  }
});

adminStudentGradesRouter.patch('/:id/verification', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid image ID.' });
    const parsed = z.object({ isVerifiedPlatformStudent: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid verification payload.' });
    const [exists] = await db
      .select({ id: studentGradeImages.id })
      .from(studentGradeImages)
      .where(eq(studentGradeImages.id, id))
      .limit(1);
    if (!exists) return res.status(404).json({ error: 'Student grade image not found.' });
    const now = new Date();
    try {
      await db
        .insert(studentGradeVerifications)
        .values({
          gradeImageId: id,
          isVerifiedPlatformStudent: parsed.data.isVerifiedPlatformStudent,
          confirmedByEmail: req.dbUser!.email,
          confirmedAt: now,
        })
        .onConflictDoUpdate({
          target: studentGradeVerifications.gradeImageId,
          set: {
            isVerifiedPlatformStudent: parsed.data.isVerifiedPlatformStudent,
            confirmedByEmail: req.dbUser!.email,
            confirmedAt: now,
          },
        });
    } catch {
      return res.status(503).json({
        error: 'The student_grade_verifications table is missing. Run the database migration first.',
      });
    }
    void logSecurityEvent({
      eventType: 'ADMIN_STUDENT_RESULT_VERIFICATION_CHANGED',
      severity: 'info',
      req,
      endpoint: req.originalUrl,
      details: { gradeImageId: id, isVerifiedPlatformStudent: parsed.data.isVerifiedPlatformStudent },
    });
    return res.json({ id, isVerifiedPlatformStudent: parsed.data.isVerifiedPlatformStudent });
  } catch (error) {
    console.error('Error updating student grade verification:', error);
    return res.status(500).json({ error: 'Failed to update verification.' });
  }
});

adminStudentGradesRouter.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid student grade ID.' });
    }

    const [deleted] = await db
      .delete(studentGradeImages)
      .where(eq(studentGradeImages.id, id))
      .returning({ id: studentGradeImages.id, studentName: studentGradeImages.studentName });

    if (!deleted) {
      return res.status(404).json({ error: 'Student grade image not found.' });
    }

    void logSecurityEvent({
      eventType: 'ADMIN_STUDENT_GRADE_DELETED',
      severity: 'info',
      req,
      userId: req.dbUser?.id,
      userEmail: req.dbUser?.email,
      endpoint: `/api/admin/student-grades/${id}`,
      details: { gradeId: id, studentName: deleted.studentName },
    });

    return res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('Error in DELETE /api/admin/student-grades/:id:', error);
    return res.status(500).json({ error: 'Failed to delete student grade entry.' });
  }
});
