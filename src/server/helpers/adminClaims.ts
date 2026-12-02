/**
 * Firebase custom admin claim synchronisation.
 *
 * PostgreSQL (`users.role`) is the single source of truth. The Firebase `admin: true` custom
 * claim is a derived copy that exists only so Storage security rules (which cannot query
 * PostgreSQL) can authorise admin uploads. The claim is written ONLY by this module, with the
 * Admin SDK, on the server. It is NOT proof of SATlyPrep admin authentication: the admin gate
 * (2FA + access code + session binding) is still enforced by the backend, see
 * docs/security/ADMIN_CLAIMS.md.
 */

export const ADMIN_CLAIM_KEY = 'admin';

export type AdminClaimSyncStatus =
  | 'granted'
  | 'revoked'
  | 'unchanged'
  | 'user_not_found'
  | 'no_firebase_account'
  | 'identity_mismatch'
  | 'failed';

export interface AdminClaimSyncResult {
  status: AdminClaimSyncStatus;
  /** True when Firebase now matches PostgreSQL (or there is nothing to sync). */
  consistent: boolean;
}

export interface ClaimDbUser {
  id: number;
  uid: string;
  email: string;
  role: string;
  emailVerified: boolean;
}

export interface ClaimFirebaseUser {
  uid: string;
  email?: string | null;
  emailVerified: boolean;
  disabled?: boolean;
  customClaims?: Record<string, unknown> | null;
}

export interface ClaimAuditEvent {
  eventType: string;
  severity: 'info' | 'warning' | 'alert';
  userId: number | null;
  endpoint: string;
  details: Record<string, unknown>;
}

export interface AdminClaimDeps {
  loadDbUser(userId: number): Promise<ClaimDbUser | null>;
  /** Returns null when the Firebase account does not exist. Throws on API failure. */
  getFirebaseUser(uid: string): Promise<ClaimFirebaseUser | null>;
  setCustomClaims(uid: string, claims: Record<string, unknown> | null): Promise<void>;
  revokeRefreshTokens(uid: string): Promise<void>;
  audit(event: ClaimAuditEvent): Promise<void>;
}

/**
 * Pure: the claims object that should exist after synchronisation. Unrelated claims survive.
 * Revocation removes the key entirely (a stale `admin:false` is never relied on by the rules).
 */
export function computeNextClaims(
  existing: Record<string, unknown> | null | undefined,
  shouldBeAdmin: boolean
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(existing ?? {}) };
  if (shouldBeAdmin) next[ADMIN_CLAIM_KEY] = true;
  else delete next[ADMIN_CLAIM_KEY];
  return next;
}

export function hasAdminClaim(claims: Record<string, unknown> | null | undefined): boolean {
  return claims?.[ADMIN_CLAIM_KEY] === true;
}

function normEmail(v: string | null | undefined): string {
  return (v ?? '').trim().toLowerCase();
}

/**
 * Pure authorisation decision. Admin authorisation needs ALL of: DB role admin, DB email
 * verified, Firebase email verified, Firebase account enabled, and the Firebase email equal to
 * the DB email (guards against a mis-linked uid).
 */
export function decideAdminAuthorization(
  dbUser: ClaimDbUser,
  fbUser: ClaimFirebaseUser
): { authorized: boolean; identityMismatch: boolean } {
  const identityMismatch =
    fbUser.uid !== dbUser.uid ||
    !fbUser.email ||
    normEmail(fbUser.email) !== normEmail(dbUser.email);
  const authorized =
    dbUser.role === 'admin' &&
    dbUser.emailVerified === true &&
    fbUser.emailVerified === true &&
    fbUser.disabled !== true &&
    !identityMismatch;
  return { authorized, identityMismatch };
}

function errorCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code.slice(0, 80) : 'unknown';
}

/** Logs only ids and codes: never emails, tokens or error messages. */
async function safeAudit(deps: AdminClaimDeps, event: ClaimAuditEvent): Promise<void> {
  try {
    await deps.audit(event);
  } catch {
    // Audit failure must never change the synchronisation outcome.
  }
}

/**
 * Synchronises the Firebase admin claim for one PostgreSQL user. Never throws.
 * `source` is a short label of the caller (e.g. "admin_role_change") for the audit trail.
 */
export async function syncAdminClaimWith(
  deps: AdminClaimDeps,
  userId: number,
  source = 'unspecified'
): Promise<AdminClaimSyncResult> {
  const endpoint = `admin-claims:${source}`.slice(0, 120);
  try {
    const dbUser = await deps.loadDbUser(userId);
    if (!dbUser) return { status: 'user_not_found', consistent: true };

    const fbUser = await deps.getFirebaseUser(dbUser.uid);
    if (!fbUser) {
      // No Firebase account => nothing can carry a claim. Not an error for a DB-only user.
      return { status: 'no_firebase_account', consistent: true };
    }

    const { authorized, identityMismatch } = decideAdminAuthorization(dbUser, fbUser);
    const current = hasAdminClaim(fbUser.customClaims);

    if (authorized === current) return { status: 'unchanged', consistent: true };

    if (authorized) {
      await deps.setCustomClaims(fbUser.uid, computeNextClaims(fbUser.customClaims, true));
      await safeAudit(deps, {
        eventType: 'ADMIN_CLAIM_GRANTED',
        severity: 'info',
        userId: dbUser.id,
        endpoint,
        details: { source },
      });
      return { status: 'granted', consistent: true };
    }

    // Not authorised but claim present: revoke. Clearing the claim is the safe direction, so it
    // is done even for identity mismatches.
    const nextClaims = computeNextClaims(fbUser.customClaims, false);
    await deps.setCustomClaims(fbUser.uid, Object.keys(nextClaims).length ? nextClaims : null);
    // Block minting new ID tokens from existing refresh tokens. Already-issued ID tokens stay
    // valid until they expire (<= 1 hour); Storage rules cannot check revocation.
    await deps.revokeRefreshTokens(fbUser.uid);
    await safeAudit(deps, {
      eventType: 'ADMIN_CLAIM_REVOKED',
      severity: identityMismatch ? 'warning' : 'info',
      userId: dbUser.id,
      endpoint,
      details: { source, identityMismatch },
    });
    return { status: identityMismatch && dbUser.role === 'admin' ? 'identity_mismatch' : 'revoked', consistent: true };
  } catch (err) {
    await safeAudit(deps, {
      eventType: 'ADMIN_CLAIM_SYNC_FAILED',
      severity: 'alert',
      userId: userId ?? null,
      endpoint,
      details: { source, code: errorCode(err) },
    });
    return { status: 'failed', consistent: false };
  }
}

// ---------------------------------------------------------------------------------------------
// Production dependencies (lazy imports keep unit tests free of DB / Firebase side effects).
// ---------------------------------------------------------------------------------------------

export function createDefaultAdminClaimDeps(): AdminClaimDeps {
  return {
    async loadDbUser(userId) {
      const [{ db }, { users }, { eq }] = await Promise.all([
        import('../../db/index.ts'),
        import('../../db/schema.ts'),
        import('drizzle-orm'),
      ]);
      const [row] = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          role: users.role,
          emailVerified: users.emailVerified,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    },
    async getFirebaseUser(uid) {
      const { adminAuth } = await import('../../lib/firebase-admin.ts');
      try {
        const u = await adminAuth.getUser(uid);
        return {
          uid: u.uid,
          email: u.email ?? null,
          emailVerified: u.emailVerified,
          disabled: u.disabled,
          customClaims: (u.customClaims as Record<string, unknown> | undefined) ?? null,
        };
      } catch (err) {
        if (errorCode(err) === 'auth/user-not-found') return null;
        throw err;
      }
    },
    async setCustomClaims(uid, claims) {
      const { adminAuth } = await import('../../lib/firebase-admin.ts');
      await adminAuth.setCustomUserClaims(uid, claims);
    },
    async revokeRefreshTokens(uid) {
      const { adminAuth } = await import('../../lib/firebase-admin.ts');
      await adminAuth.revokeRefreshTokens(uid);
    },
    async audit(event) {
      const { logSecurityEvent } = await import('./securityAudit.ts');
      await logSecurityEvent({
        eventType: event.eventType,
        severity: event.severity,
        userId: event.userId,
        userEmail: null,
        ipAddress: 'server',
        endpoint: event.endpoint,
        details: event.details,
      });
    },
  };
}

export function syncAdminClaim(userId: number, source?: string): Promise<AdminClaimSyncResult> {
  return syncAdminClaimWith(createDefaultAdminClaimDeps(), userId, source);
}

// ---------------------------------------------------------------------------------------------
// Retry. Role changes commit to PostgreSQL first; the claim follows. A failed sync is retried in
// the background with backoff. If the process dies, the self-heal in requireAuth and the
// reconciliation script (scripts/admin-claims-reconcile.ts) converge it later.
// ---------------------------------------------------------------------------------------------

export const ADMIN_CLAIM_RETRY_DELAYS_MS = [5_000, 30_000, 120_000, 600_000];

const pendingRetries = new Set<number>();

export interface ScheduleOptions {
  deps?: AdminClaimDeps;
  delaysMs?: number[];
  /** Resolves when the first attempt (and any retries) finished; used by tests. */
  onDone?: (final: AdminClaimSyncResult) => void;
}

export function scheduleAdminClaimSync(
  userId: number,
  source: string,
  options: ScheduleOptions = {}
): void {
  if (pendingRetries.has(userId)) return;
  pendingRetries.add(userId);
  const deps = options.deps ?? createDefaultAdminClaimDeps();
  const delays = options.delaysMs ?? ADMIN_CLAIM_RETRY_DELAYS_MS;

  const attempt = async (n: number): Promise<void> => {
    const result = await syncAdminClaimWith(deps, userId, source);
    if (result.consistent || n >= delays.length) {
      pendingRetries.delete(userId);
      options.onDone?.(result);
      return;
    }
    const timer = setTimeout(() => void attempt(n + 1), delays[n]);
    timer.unref?.();
  };
  void attempt(0);
}

/** Test helper. */
export function _resetAdminClaimRetriesForTests(): void {
  pendingRetries.clear();
}

// ---------------------------------------------------------------------------------------------
// Self-heal: requireAuth already holds the decoded ID token. If its `admin` claim disagrees with
// PostgreSQL, schedule a sync (per-user cooldown so a stuck mismatch cannot hammer Firebase).
// ---------------------------------------------------------------------------------------------

const SELF_HEAL_COOLDOWN_MS = 5 * 60 * 1000;
const selfHealSeen = new Map<number, number>();

export function maybeSelfHealAdminClaim(
  dbUser: { id: number; role: string; emailVerified?: boolean | null },
  decodedToken: object | undefined,
  now = Date.now(),
  schedule: (userId: number, source: string) => void = scheduleAdminClaimSync
): boolean {
  const tokenHasClaim = (decodedToken as { admin?: unknown } | undefined)?.admin === true;
  const shouldHave = dbUser.role === 'admin' && dbUser.emailVerified === true;
  if (tokenHasClaim === shouldHave) return false;
  const last = selfHealSeen.get(dbUser.id);
  if (last !== undefined && now - last < SELF_HEAL_COOLDOWN_MS) return false;
  if (selfHealSeen.size > 2000) selfHealSeen.clear();
  selfHealSeen.set(dbUser.id, now);
  schedule(dbUser.id, 'self_heal');
  return true;
}

export function _resetSelfHealForTests(): void {
  selfHealSeen.clear();
}
