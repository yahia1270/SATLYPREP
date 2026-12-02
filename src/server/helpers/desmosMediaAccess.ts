import type { Request } from 'express';

/** Fields requireAuth attaches to the request (type-only to keep this module side-effect free). */
export interface MediaAuthContext {
  dbUser?: { id: number; role: string; twoFactorEnabled?: boolean | null } | null;
  dbSession?: unknown;
  twoFactorVerified?: boolean;
  adminGateVerified?: boolean;
}

export type StrictAdminDecision =
  | { ok: true; userId: number }
  | { ok: false; status: 401 | 403; code: string; error: string };

/**
 * Upload URLs are stricter than the general admin API: SATlyPrep 2FA is MANDATORY (not only when
 * the admin happened to enable it), the access code must be verified on this session, and the
 * session itself must still be valid. Firebase claims play no part in this decision.
 */
export function checkStrictAdminContext(req: Request): StrictAdminDecision {
  const ctx = req as Request & MediaAuthContext;
  const user = ctx.dbUser;
  if (!user) return { ok: false, status: 401, code: 'AUTH_REQUIRED', error: 'Authentication required.' };
  if (user.role !== 'admin') {
    return { ok: false, status: 403, code: 'ADMIN_REQUIRED', error: 'Administrator privileges required.' };
  }
  if (!ctx.dbSession) {
    return {
      ok: false,
      status: 403,
      code: 'SESSION_REQUIRED',
      error: 'A valid administrator session is required.',
    };
  }
  if (!user.twoFactorEnabled || !ctx.twoFactorVerified) {
    return {
      ok: false,
      status: 403,
      code: 'TWO_FACTOR_REQUIRED',
      error: 'Two-factor authentication must be enabled and verified to upload media.',
    };
  }
  if (!ctx.adminGateVerified) {
    return {
      ok: false,
      status: 403,
      code: 'ADMIN_GATE_REQUIRED',
      error: 'Enter the administrator access code before uploading media.',
    };
  }
  return { ok: true, userId: user.id };
}
