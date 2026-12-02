/**
 * Operator tooling cores for the Firebase admin claim: reconciliation and one-time bootstrap.
 * Pure logic with injected dependencies; the CLI wrappers live in scripts/.
 */
import {
  type AdminClaimDeps,
  type ClaimAuditEvent,
  type ClaimDbUser,
  type ClaimFirebaseUser,
  computeNextClaims,
  decideAdminAuthorization,
  hasAdminClaim,
} from './adminClaims.ts';

// ------------------------------------------------------------------------------ reconcile ----

export interface ReconcileDeps {
  listDbAdmins(): Promise<ClaimDbUser[]>;
  /** One Firebase page; pass the previous `nextPageToken` to continue. */
  listFirebaseUsers(pageToken?: string): Promise<{
    users: ClaimFirebaseUser[];
    nextPageToken?: string;
  }>;
  getFirebaseUser: AdminClaimDeps['getFirebaseUser'];
  setCustomClaims: AdminClaimDeps['setCustomClaims'];
  revokeRefreshTokens: AdminClaimDeps['revokeRefreshTokens'];
  audit(event: ClaimAuditEvent): Promise<void>;
}

export interface ReconcileReport {
  firebaseUsersScanned: number;
  dbAdmins: number;
  inSync: number;
  /** Authorised DB administrators whose Firebase account lacks the claim. */
  missingClaim: Array<{ userId: number; uid: string }>;
  /** Firebase accounts holding the claim without being an authorised PostgreSQL administrator. */
  unauthorizedClaim: Array<{ uid: string; dbUserId: number | null; reason: string }>;
  /** DB admins that cannot hold a claim (no Firebase account / unverified / mismatch). */
  notEligible: Array<{ userId: number; reason: string }>;
  applied: { granted: number; revoked: number; failed: number };
  dryRun: boolean;
}

export async function reconcileAdminClaims(
  deps: ReconcileDeps,
  options: { apply: boolean }
): Promise<ReconcileReport> {
  const dbAdmins = await deps.listDbAdmins();
  const byUid = new Map(dbAdmins.map((a) => [a.uid, a]));
  const report: ReconcileReport = {
    firebaseUsersScanned: 0,
    dbAdmins: dbAdmins.length,
    inSync: 0,
    missingClaim: [],
    unauthorizedClaim: [],
    notEligible: [],
    applied: { granted: 0, revoked: 0, failed: 0 },
    dryRun: !options.apply,
  };

  const seenAdminUids = new Set<string>();
  let pageToken: string | undefined;
  const claimsByUid = new Map<string, ClaimFirebaseUser>();
  do {
    const page = await deps.listFirebaseUsers(pageToken);
    for (const fb of page.users) {
      report.firebaseUsersScanned += 1;
      const dbAdmin = byUid.get(fb.uid) ?? null;
      if (dbAdmin) seenAdminUids.add(fb.uid);
      claimsByUid.set(fb.uid, fb);
      if (!hasAdminClaim(fb.customClaims)) continue;
      const verdict = dbAdmin ? decideAdminAuthorization(dbAdmin, fb) : null;
      if (!dbAdmin || !verdict?.authorized) {
        report.unauthorizedClaim.push({
          uid: fb.uid,
          dbUserId: dbAdmin?.id ?? null,
          reason: !dbAdmin
            ? 'no_postgres_admin'
            : verdict?.identityMismatch
              ? 'identity_mismatch'
              : 'not_verified_or_disabled',
        });
      } else {
        report.inSync += 1;
      }
    }
    pageToken = page.nextPageToken || undefined;
  } while (pageToken);

  for (const admin of dbAdmins) {
    const fb = claimsByUid.get(admin.uid) ?? (await deps.getFirebaseUser(admin.uid));
    if (!fb) {
      report.notEligible.push({ userId: admin.id, reason: 'no_firebase_account' });
      continue;
    }
    const verdict = decideAdminAuthorization(admin, fb);
    if (!verdict.authorized) {
      report.notEligible.push({
        userId: admin.id,
        reason: verdict.identityMismatch ? 'identity_mismatch' : 'email_not_verified_or_disabled',
      });
      continue;
    }
    if (!hasAdminClaim(fb.customClaims)) report.missingClaim.push({ userId: admin.id, uid: fb.uid });
  }

  if (!options.apply) return report;

  for (const item of report.missingClaim) {
    try {
      const fb = claimsByUid.get(item.uid) ?? (await deps.getFirebaseUser(item.uid));
      if (!fb) continue;
      await deps.setCustomClaims(item.uid, computeNextClaims(fb.customClaims, true));
      report.applied.granted += 1;
      await deps.audit({
        eventType: 'ADMIN_CLAIM_GRANTED',
        severity: 'info',
        userId: item.userId,
        endpoint: 'admin-claims:reconcile',
        details: { source: 'reconcile' },
      });
    } catch {
      report.applied.failed += 1;
    }
  }
  for (const item of report.unauthorizedClaim) {
    try {
      const fb = claimsByUid.get(item.uid) ?? (await deps.getFirebaseUser(item.uid));
      if (!fb) continue;
      const next = computeNextClaims(fb.customClaims, false);
      await deps.setCustomClaims(item.uid, Object.keys(next).length ? next : null);
      await deps.revokeRefreshTokens(item.uid);
      report.applied.revoked += 1;
      await deps.audit({
        eventType: 'ADMIN_CLAIM_REVOKED',
        severity: 'warning',
        userId: item.dbUserId,
        endpoint: 'admin-claims:reconcile',
        details: { source: 'reconcile', reason: item.reason },
      });
    } catch {
      report.applied.failed += 1;
    }
  }
  return report;
}

// ------------------------------------------------------------------------------ bootstrap ----

export class BootstrapRefusal extends Error {
  constructor(public readonly reason: string) {
    super(`Bootstrap refused: ${reason}`);
  }
}

export interface BootstrapDeps {
  loadDbUserByUid(uid: string): Promise<ClaimDbUser | null>;
  getFirebaseUser: AdminClaimDeps['getFirebaseUser'];
  setCustomClaims: AdminClaimDeps['setCustomClaims'];
  audit(event: ClaimAuditEvent): Promise<void>;
}

/**
 * Grants the claim to ONE explicitly named Firebase UID. Never promotes anyone: the PostgreSQL
 * row must already be role 'admin' with a verified email. `write: false` only validates.
 */
export async function bootstrapAdminClaim(
  deps: BootstrapDeps,
  params: { uid: string; write: boolean }
): Promise<{ userId: number; wrote: boolean; alreadyHadClaim: boolean }> {
  const uid = params.uid.trim();
  if (!/^[A-Za-z0-9:_-]{6,128}$/.test(uid)) throw new BootstrapRefusal('invalid Firebase UID format');

  const dbUser = await deps.loadDbUserByUid(uid);
  if (!dbUser) throw new BootstrapRefusal('no PostgreSQL user has this Firebase UID');
  if (dbUser.role !== 'admin') throw new BootstrapRefusal('PostgreSQL user is not an administrator');
  if (!dbUser.emailVerified) throw new BootstrapRefusal('PostgreSQL email is not verified');

  const fb = await deps.getFirebaseUser(uid);
  if (!fb) throw new BootstrapRefusal('Firebase account does not exist');
  const verdict = decideAdminAuthorization(dbUser, fb);
  if (verdict.identityMismatch) throw new BootstrapRefusal('Firebase email differs from PostgreSQL email');
  if (!fb.emailVerified) throw new BootstrapRefusal('Firebase email is not verified');
  if (fb.disabled) throw new BootstrapRefusal('Firebase account is disabled');

  const alreadyHadClaim = hasAdminClaim(fb.customClaims);
  if (!params.write || alreadyHadClaim) {
    return { userId: dbUser.id, wrote: false, alreadyHadClaim };
  }
  await deps.setCustomClaims(uid, computeNextClaims(fb.customClaims, true));
  await deps.audit({
    eventType: 'ADMIN_CLAIM_BOOTSTRAP',
    severity: 'warning',
    userId: dbUser.id,
    endpoint: 'admin-claims:bootstrap',
    details: { source: 'bootstrap_script' },
  });
  return { userId: dbUser.id, wrote: true, alreadyHadClaim: false };
}
