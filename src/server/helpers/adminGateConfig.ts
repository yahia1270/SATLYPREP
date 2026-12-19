import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { adminGateSettings, userSessions } from '../../db/schema.ts';
import { logSecurityEvent } from './securityAudit.ts';

/**
 * SHA-256 fingerprint of the bcrypt hash that older builds seeded as the default administrator
 * access code (it was committed to the repository, so it must be treated as public). Only the
 * fingerprint is kept here, enough to detect a database still using it.
 */
const LEGACY_DEFAULT_GATE_HASH_SHA256 =
  '5bdec6d1defe1deeb05b6bcdbc8df19092414f39a90fd0cd02d243c4aee50a61';

export function isLegacyDefaultGateHash(codeHash: string | null | undefined): boolean {
  if (!codeHash) return false;
  const fp = crypto.createHash('sha256').update(codeHash).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(fp), Buffer.from(LEGACY_DEFAULT_GATE_HASH_SHA256));
}

/**
 * Administrator access code policy: 8-64 printable ASCII characters, no spaces, not digits only.
 * (The admin UI already asks for 8-12 characters; short numeric codes are brute-forceable offline.)
 */
export function validateAdminAccessCode(code: string | null | undefined): { ok: true } | { ok: false; error: string } {
  const value = String(code ?? '');
  if (!/^[\x21-\x7E]{8,64}$/.test(value)) {
    return { ok: false, error: 'The administrator access code must be 8-64 characters (letters, numbers or symbols, no spaces).' };
  }
  if (/^\d+$/.test(value)) {
    return { ok: false, error: 'The administrator access code must not be digits only.' };
  }
  return { ok: true };
}

export type AdminGateConfigStatus =
  | 'configured'
  | 'unconfigured' // no code stored and no valid ADMIN_ACCESS_CODE
  | 'rotation_required'; // the stored code is the old public default and no valid ADMIN_ACCESS_CODE

export interface AdminGateConfigResult {
  status: AdminGateConfigStatus;
  action: 'none' | 'seeded' | 'rotated_legacy_default' | 'reset_from_env';
  envCodeProblem?: string;
}

async function revokeAllAdminGateUnlocks() {
  await db
    .update(userSessions)
    .set({ adminGateVerified: false, adminGateVerifiedAt: null })
    .where(eq(userSessions.adminGateVerified, true));
}

/**
 * Makes sure the administrator access code is securely configured. Never falls back to a
 * built-in code. Safe to call repeatedly (startup and lazy seeding).
 *
 * - No stored code: seeds from ADMIN_ACCESS_CODE when valid, otherwise leaves the gate
 *   unconfigured (admin unlocks are refused until it is set).
 * - Stored code is the legacy public default: rotates it to ADMIN_ACCESS_CODE when valid and
 *   revokes every existing unlock; otherwise unlocks are refused ('rotation_required').
 * - ADMIN_ACCESS_CODE_RESET=true: break-glass recovery for a forgotten code — replaces the stored
 *   code with ADMIN_ACCESS_CODE and revokes every existing unlock. Unset the flag afterwards.
 */
export async function ensureAdminGateConfigured(
  env: Record<string, string | undefined> = process.env
): Promise<AdminGateConfigResult> {
  const envCode = env.ADMIN_ACCESS_CODE?.trim() || '';
  const envCheck = envCode ? validateAdminAccessCode(envCode) : null;
  const envCodeValid = Boolean(envCheck?.ok);
  const envCodeProblem =
    envCode && envCheck && !envCheck.ok
      ? `ADMIN_ACCESS_CODE is set but rejected: ${envCheck.error}`
      : undefined;
  const resetRequested = String(env.ADMIN_ACCESS_CODE_RESET || '').trim().toLowerCase() === 'true';

  const [row] = await db.select().from(adminGateSettings).limit(1);

  if (!row) {
    if (!envCodeValid) return { status: 'unconfigured', action: 'none', envCodeProblem };
    await db.insert(adminGateSettings).values({
      codeHash: await bcrypt.hash(envCode, 12),
      alertPhone: env.ADMIN_ALERT_PHONE?.trim() || '',
      supportEmail: env.SUPPORT_EMAIL?.trim() || 'satlysupport@gmail.com',
      updatedByEmail: 'system:ADMIN_ACCESS_CODE',
    });
    return { status: 'configured', action: 'seeded' };
  }

  const legacy = isLegacyDefaultGateHash(row.codeHash);
  if ((legacy || resetRequested) && envCodeValid) {
    // Skip the write if the stored code already equals ADMIN_ACCESS_CODE (restart with the flag
    // still set), so existing unlocks are not revoked on every boot.
    if (!legacy && (await bcrypt.compare(envCode, row.codeHash))) {
      return { status: 'configured', action: 'none' };
    }
    await db
      .update(adminGateSettings)
      .set({
        codeHash: await bcrypt.hash(envCode, 12),
        updatedByUserId: null,
        updatedByEmail: legacy ? 'system:rotated-legacy-default' : 'system:ADMIN_ACCESS_CODE_RESET',
        updatedAt: new Date(),
      })
      .where(eq(adminGateSettings.id, row.id));
    await revokeAllAdminGateUnlocks();
    const action = legacy ? 'rotated_legacy_default' : 'reset_from_env';
    void logSecurityEvent({
      eventType: 'ADMIN_GATE_CODE_CHANGED',
      severity: 'alert',
      endpoint: 'startup/ensureAdminGateConfigured',
      details: { action },
    });
    return { status: 'configured', action };
  }

  if (legacy) return { status: 'rotation_required', action: 'none', envCodeProblem };
  return { status: 'configured', action: 'none', envCodeProblem };
}

/** Human-readable startup log line for the gate configuration result (never logs the code). */
export function describeAdminGateConfig(result: AdminGateConfigResult): { level: 'info' | 'error' | 'warn'; message: string }[] {
  const lines: { level: 'info' | 'error' | 'warn'; message: string }[] = [];
  if (result.envCodeProblem) lines.push({ level: 'error', message: `[SECURITY] ${result.envCodeProblem}` });
  if (result.status === 'unconfigured') {
    lines.push({
      level: 'error',
      message:
        '[SECURITY] Administrator access code is not configured. Admin unlocks are refused until ADMIN_ACCESS_CODE (8-64 chars) is set and the server restarted.',
    });
  } else if (result.status === 'rotation_required') {
    lines.push({
      level: 'error',
      message:
        '[SECURITY] The stored administrator access code is the old built-in default. Admin unlocks are refused until ADMIN_ACCESS_CODE (8-64 chars) is set and the server restarted; it will then replace the default.',
    });
  } else if (result.action === 'rotated_legacy_default') {
    lines.push({ level: 'warn', message: '[SECURITY] Legacy default administrator access code replaced with ADMIN_ACCESS_CODE; all admin unlocks revoked.' });
  } else if (result.action === 'reset_from_env') {
    lines.push({ level: 'warn', message: '[SECURITY] Administrator access code reset from ADMIN_ACCESS_CODE (ADMIN_ACCESS_CODE_RESET=true); all admin unlocks revoked. Remove ADMIN_ACCESS_CODE_RESET now.' });
  } else if (result.action === 'seeded') {
    lines.push({ level: 'info', message: '[SECURITY] Administrator access code initialized from ADMIN_ACCESS_CODE.' });
  }
  return lines;
}

/**
 * Operator recovery for an administrator who lost both their authenticator and backup codes.
 * Run from a trusted shell with database credentials (scripts/reset-admin-2fa.ts), never exposed
 * over HTTP. Clears the admin's 2FA, revokes all their sessions, and audits the action. The admin
 * then signs in, unlocks with the access code and enrolls a new authenticator.
 */
export async function resetAdminTwoFactor(email: string): Promise<{ ok: boolean; reason?: string; userId?: number }> {
  const { users } = await import('../../db/schema.ts');
  const { revokeAllUserSessions } = await import('./sessions.ts');
  const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`) // exact match, no LIKE wildcards
    .limit(1);
  if (!user) return { ok: false, reason: 'No user with that email.' };
  if (user.role !== 'admin') return { ok: false, reason: 'That user is not an administrator.' };
  await db
    .update(users)
    .set({
      twoFactorEnabled: false,
      twoFactorSecretEnc: null,
      twoFactorPendingSecretEnc: null,
      twoFactorBackupHashesJson: [],
      twoFactorEnabledAt: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));
  const { deleteAllAdminPasskeys } = await import('./passkeys.ts');
  await deleteAllAdminPasskeys(user.id);
  await revokeAllUserSessions(user.id);
  await logSecurityEvent({
    eventType: 'ADMIN_2FA_RESET_BY_OPERATOR',
    severity: 'alert',
    userId: user.id,
    userEmail: user.email,
    endpoint: 'scripts/reset-admin-2fa.ts',
  });
  return { ok: true, userId: user.id };
}
