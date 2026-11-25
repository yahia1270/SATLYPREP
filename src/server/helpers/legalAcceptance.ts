import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { legalAcceptances } from '../../db/schema.ts';
import { LEGAL_DOCUMENTS_VERSION, type LegalStatus } from '../../lib/legal.ts';

/**
 * Whether the user has accepted the current Terms & Privacy Policy. If the table hasn't been
 * migrated yet, acceptance can't be stored, so nobody is blocked (needsAcceptance: false).
 */
export async function getLegalStatus(userId: number): Promise<LegalStatus> {
  try {
    const [latest] = await db
      .select({ version: legalAcceptances.documentVersion, acceptedAt: legalAcceptances.acceptedAt })
      .from(legalAcceptances)
      .where(eq(legalAcceptances.userId, userId))
      .orderBy(desc(legalAcceptances.acceptedAt))
      .limit(1);
    return {
      requiredVersion: LEGAL_DOCUMENTS_VERSION,
      acceptedVersion: latest?.version ?? null,
      acceptedAt: latest?.acceptedAt ? latest.acceptedAt.toISOString() : null,
      needsAcceptance: latest?.version !== LEGAL_DOCUMENTS_VERSION,
    };
  } catch {
    return {
      requiredVersion: LEGAL_DOCUMENTS_VERSION,
      acceptedVersion: null,
      acceptedAt: null,
      needsAcceptance: false,
    };
  }
}

export async function recordLegalAcceptance(params: {
  userId: number;
  ipAddress: string;
  userAgent: string;
}) {
  await db
    .insert(legalAcceptances)
    .values({
      userId: params.userId,
      documentVersion: LEGAL_DOCUMENTS_VERSION,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent.slice(0, 400),
    })
    .onConflictDoNothing({ target: [legalAcceptances.userId, legalAcceptances.documentVersion] });
}
