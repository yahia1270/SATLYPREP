import { asc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from './index.ts';
import { bannedAccounts, subscriptions, trialClaims, users, studyPlans } from './schema.ts';
import { sanitizeInitialDisplayName } from '../lib/usernameValidation.ts';
import { canonicalizeEmail } from '../lib/emailCanonical.ts';
import { scheduleAdminClaimSync } from '../server/helpers/adminClaims.ts';
import { isUserEmailUniqueViolation } from './emailUniqueness.ts';

export const ALWAYS_ADMIN_EMAILS = ['ahmedphamouda@gmail.com'];

export function isPermanentAdminEmail(email: string): boolean {
  return ALWAYS_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

function isConfiguredAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (isPermanentAdminEmail(normalized)) return true;
  const raw = process.env.ADMIN_EMAILS || '';
  const list = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(normalized);
}

/** Normalizes an email for account matching: trimmed and lowercased, nothing else altered. */
export function normalizeEmailForMatch(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Exact, case-insensitive email comparison as a parameterized SQL condition.
 * Never use LIKE/ILIKE for identity matching: `_` and `%` are wildcards, so a verified address
 * such as "ahmed_ali@outlook.com" would match (and take over) "ahmed.ali@outlook.com".
 */
export function emailEquals(column: Parameters<typeof eq>[0], email: string): SQL {
  return sql`lower(${column}) = ${normalizeEmailForMatch(email)}`;
}

export class BannedAccountError extends Error {
  reason: string | null;
  constructor(reason?: string | null) {
    const clean = reason?.trim() || null;
    super(
      clean
        ? `Your account has been banned (${clean}) and cannot access or re-register on SatlyPrep.`
        : 'Your account has been banned and cannot access or re-register on SatlyPrep.'
    );
    this.name = 'BannedAccountError';
    this.reason = clean;
  }
}

/** The email already belongs to another SatlyPrep account (unique index on lower(email)). */
export class EmailAlreadyRegisteredError extends Error {
  readonly code = 'EMAIL_ALREADY_REGISTERED';
  constructor() {
    super(
      'An account with this email address already exists. Please sign in with the method you used when you created it.'
    );
    this.name = 'EmailAlreadyRegisteredError';
  }
}

function canonicalGmailAddress(email: string): string | null {
  const m = /^([^@]+)@(gmail\.com|googlemail\.com)$/i.exec(email.trim());
  if (!m) return null;
  const local = m[1].toLowerCase().split('+')[0].replace(/\./g, '');
  return `${local}@gmail.com`;
}

export async function findBanRecord(uid?: string | null, email?: string | null) {
  const normEmail = email?.trim().toLowerCase() || '';
  if (normEmail && isPermanentAdminEmail(normEmail)) {
    return null;
  }

  const conditions = [];
  if (normEmail) conditions.push(eq(bannedAccounts.email, normEmail));
  if (uid) conditions.push(eq(bannedAccounts.uid, uid));

  if (conditions.length > 0) {
    const [blocked] = await db
      .select()
      .from(bannedAccounts)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .limit(1);
    if (blocked) {
      return { reason: blocked.reason ?? null };
    }
  }

  // Gmail ignores dots and "+tag" suffixes, so "j.doe+x@gmail.com" is the same inbox as
  // "jdoe@gmail.com". Compare canonical forms so a blocked user can't re-register with an alias.
  const canonical = canonicalGmailAddress(normEmail);
  if (canonical) {
    const gmailBans = await db
      .select({ email: bannedAccounts.email, reason: bannedAccounts.reason })
      .from(bannedAccounts)
      .where(or(ilike(bannedAccounts.email, '%@gmail.com'), ilike(bannedAccounts.email, '%@googlemail.com')));
    const hit = gmailBans.find((b) => canonicalGmailAddress(b.email) === canonical);
    if (hit) return { reason: hit.reason ?? null };
  }

  const userConds = [];
  if (uid) userConds.push(eq(users.uid, uid));
  if (normEmail) userConds.push(emailEquals(users.email, normEmail));
  if (userConds.length > 0) {
    const matched = await db
      .select({ isBanned: users.isBanned, banReason: users.banReason })
      .from(users)
      .where(userConds.length === 1 ? userConds[0] : or(...userConds));
    const bannedUser = matched.find((m) => m.isBanned);
    if (bannedUser) {
      return { reason: bannedUser.banReason ?? null };
    }
  }

  return null;
}

/**
 * Ensures all existing users have a sequential member_number (1, 2, 3...)
 * ordered strictly by joining order (createdAt ASC, id ASC).
 */
export async function backfillMemberNumbers(): Promise<void> {
  const missing = await db
    .select({ id: users.id })
    .from(users)
    .where(isNull(users.memberNumber))
    .orderBy(asc(users.createdAt), asc(users.id));

  if (missing.length === 0) return;

  const [maxRow] = await db
    .select({ maxNum: sql<number>`coalesce(max(${users.memberNumber}), 0)` })
    .from(users);

  let nextNum = Number(maxRow?.maxNum ?? 0);
  for (const row of missing) {
    nextNum += 1;
    await db
      .update(users)
      .set({ memberNumber: nextNum })
      .where(eq(users.id, row.id));
  }
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  emailVerified?: boolean;
  enforcePasswordEmailVerified?: boolean;
  displayName?: string | null;
  photoUrl?: string | null;
  signupRiskScore?: number;
}) {
  try {
    const normEmail = params.email.trim().toLowerCase();
    const canonicalEmail = canonicalizeEmail(normEmail);
    const ban = await findBanRecord(params.uid, normEmail);
    if (ban) {
      throw new BannedAccountError(ban.reason);
    }

    await backfillMemberNumbers();

    const [priorTrialClaim] = canonicalEmail
      ? await db
          .select()
          .from(trialClaims)
          .where(eq(trialClaims.canonicalEmail, canonicalEmail))
          .limit(1)
      : [];

    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    let user = existingRows[0];

    if (!user && normEmail && !normEmail.endsWith('@users.satly.app')) {
      // Only a *verified* email may take over an existing account row. Trusting an unverified
      // address (even a configured admin one) would let anyone who registers someone else's email
      // with a password hijack that person's account, including an administrator's.
      const canLinkByEmail = params.emailVerified === true;
      if (canLinkByEmail) {
        const [emailMatched] = await db
          .select()
          .from(users)
          .where(emailEquals(users.email, normEmail))
          .orderBy(asc(users.id))
          .limit(1);

        if (emailMatched) {
          if (emailMatched.isBanned) {
            throw new BannedAccountError(emailMatched.banReason);
          }
          const promoteToAdmin =
            isConfiguredAdminEmail(normEmail) &&
            emailMatched.role !== 'admin' &&
            params.emailVerified === true;
          const promoteEmailVerified =
            params.emailVerified === true && !emailMatched.emailVerified;
          const [relinked] = await db
            .update(users)
            .set({
              uid: params.uid,
              email: params.email,
              photoUrl: emailMatched.photoUrl ?? params.photoUrl ?? null,
              ...(promoteToAdmin ? { role: 'admin' } : {}),
              ...(promoteEmailVerified ? { emailVerified: true } : {}),
              updatedAt: new Date(),
            })
            .where(eq(users.id, emailMatched.id))
            .returning();
          user = relinked;
          // Relinking can move an administrator to a new Firebase uid: the new uid needs the claim.
          if (relinked?.role === 'admin') scheduleAdminClaimSync(relinked.id, 'relink');
        }
      }
    }

    if (user) {
      if (user.isBanned) {
        throw new BannedAccountError(user.banReason);
      }
      const promoteToAdmin =
        isConfiguredAdminEmail(normEmail) &&
        user.role !== 'admin' &&
        // Only the address in this very sign-in counts: user.emailVerified belongs to the old
        // address, so an unverified change to an admin email must not grant the role.
        params.emailVerified === true;
      const promoteEmailVerified =
        params.emailVerified === true && !user.emailVerified;
      const demoteEmailVerified =
        params.enforcePasswordEmailVerified === true &&
        params.emailVerified === false &&
        user.emailVerified;
      const needsCanonicalSync = user.canonicalEmail !== canonicalEmail;
      const needsClaimSync = Boolean(priorTrialClaim && !user.trialUsed);
      if (
        user.email !== params.email ||
        needsCanonicalSync ||
        needsClaimSync ||
        promoteToAdmin ||
        promoteEmailVerified ||
        demoteEmailVerified
      ) {
        const [updated] = await db
          .update(users)
          .set({
            email: params.email,
            canonicalEmail,
            ...(needsClaimSync && priorTrialClaim
              ? {
                  trialUsed: true,
                  trialStartedAt: priorTrialClaim.trialStartedAt,
                  trialExpiresAt: priorTrialClaim.trialExpiresAt,
                }
              : {}),
            ...(promoteToAdmin ? { role: 'admin' } : {}),
            ...(promoteEmailVerified ? { emailVerified: true } : {}),
            ...(demoteEmailVerified ? { emailVerified: false } : {}),
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id))
          .returning()
          .catch((err: unknown) => {
            if (isUserEmailUniqueViolation(err)) throw new EmailAlreadyRegisteredError();
            throw err;
          });
        user = updated;
        if (promoteToAdmin && updated) scheduleAdminClaimSync(updated.id, 'auto_promotion');
      }
    } else {
      const isFirstUser = (await db.select({ id: users.id }).from(users).limit(1)).length === 0;
      // A configured admin email only becomes admin once the address is verified, so registering
      // somebody else's email with a password does not hand out the admin role.
      const shouldBeAdmin =
        (isConfiguredAdminEmail(params.email) && params.emailVerified === true) || isFirstUser;
      const rawCandidateName =
        params.displayName?.trim() || params.email.split('@')[0] || 'Student';

      // Assign next sequential memberNumber with retry in case of concurrent sign-up
      for (let attempt = 0; attempt < 3; attempt++) {
        const [maxRow] = await db
          .select({ maxNum: sql<number>`coalesce(max(${users.memberNumber}), 0)` })
          .from(users);
        const nextMemberNumber = Number(maxRow?.maxNum ?? 0) + 1;
        const displayName = sanitizeInitialDisplayName(rawCandidateName, {
          isAdmin: shouldBeAdmin,
          memberNumber: nextMemberNumber,
        });

        try {
          const inserted = await db
            .insert(users)
            .values({
              uid: params.uid,
              memberNumber: nextMemberNumber,
              email: params.email,
              canonicalEmail,
              emailVerified: Boolean(params.emailVerified),
              trialUsed: Boolean(priorTrialClaim),
              trialStartedAt: priorTrialClaim?.trialStartedAt ?? null,
              trialExpiresAt: priorTrialClaim?.trialExpiresAt ?? null,
              signupRiskScore: Math.max(0, Math.min(100, Math.round(params.signupRiskScore ?? 0))),
              displayName,
              photoUrl: params.photoUrl ?? null,
              role: shouldBeAdmin ? 'admin' : 'student',
            })
            .onConflictDoUpdate({
              target: users.uid,
              set: {
                email: params.email,
                canonicalEmail,
                ...(params.emailVerified === true ? { emailVerified: true } : {}),
                ...(priorTrialClaim
                  ? {
                      trialUsed: true,
                      trialStartedAt: priorTrialClaim.trialStartedAt,
                      trialExpiresAt: priorTrialClaim.trialExpiresAt,
                    }
                  : {}),
                updatedAt: new Date(),
              },
            })
            .returning();
          user = inserted[0];
          if (user?.role === 'admin') scheduleAdminClaimSync(user.id, 'first_sign_in');
          break;
        } catch (err) {
          // Another account already owns this email: retrying cannot help.
          if (isUserEmailUniqueViolation(err)) throw new EmailAlreadyRegisteredError();
          if (attempt === 2) throw err;
        }
      }
    }

    if (!user) {
      throw new Error('Failed to create or fetch user.');
    }

    // Ensure default free subscription row exists
    await db
      .insert(subscriptions)
      .values({
        userId: user.id,
        plan: 'free',
        status: 'active',
        provider: 'free',
      })
      .onConflictDoNothing({ target: subscriptions.userId });

    // Ensure default study plan exists
    await db
      .insert(studyPlans)
      .values({
        userId: user.id,
        title: 'My Digital SAT Study Plan',
        weeklyHours: 8,
        focusSubject: 'balanced',
        tasksJson: [
          {
            id: 'task-1',
            title: 'Complete 15 Reading & Writing questions in Craft and Structure',
            subject: 'reading-writing',
            completed: false,
            dueDay: 'Monday',
          },
          {
            id: 'task-2',
            title: 'Run a 10-question Math FLASH session at 45s/question',
            subject: 'math',
            completed: false,
            dueDay: 'Wednesday',
          },
          {
            id: 'task-3',
            title: 'Review incorrect questions from Mistake Review',
            subject: 'balanced',
            completed: false,
            dueDay: 'Friday',
          },
        ],
      })
      .onConflictDoNothing({ target: studyPlans.userId });

    return user;
  } catch (error) {
    if (error instanceof BannedAccountError || error instanceof EmailAlreadyRegisteredError) {
      throw error;
    }
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getUserByIdWithSubscription(userId: number) {
  try {
    let [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return null;
    if (isPermanentAdminEmail(user.email) && user.role !== 'admin' && user.emailVerified) {
      const [promoted] = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      if (promoted) {
        user = promoted;
        scheduleAdminClaimSync(promoted.id, 'auto_promotion');
      }
    }
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id))
      .limit(1);
    return {
      ...user,
      subscription: sub || {
        plan: 'free',
        status: 'active',
        provider: 'free',
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      },
    };
  } catch (error) {
    console.error('Database query failed in getUserByIdWithSubscription:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

export async function getUserWithSubscription(uid: string) {
  try {
    await backfillMemberNumbers();
    let [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) return null;
    if (isPermanentAdminEmail(user.email) && user.role !== 'admin' && user.emailVerified) {
      const [promoted] = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      if (promoted) {
        user = promoted;
        scheduleAdminClaimSync(promoted.id, 'auto_promotion');
      }
    }
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id))
      .limit(1);
    return {
      ...user,
      subscription: sub || {
        plan: 'free',
        status: 'active',
        provider: 'free',
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      },
    };
  } catch (error) {
    console.error('Database query failed in getUserWithSubscription:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

