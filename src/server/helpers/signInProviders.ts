import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { emailEquals } from '../../db/users.ts';
import { DISPOSABLE_EMAIL_MESSAGE, isDisposableEmailDomain } from '../../lib/emailCanonical.ts';

/**
 * Sign-in methods the SatlyPrep app actually offers. A new account may only come from one of
 * these. If someone turns on another Firebase method (anonymous, phone, a custom token…) or it is
 * on by accident, a token from it can't quietly create accounts that skip sign-up checks.
 */
export const ALLOWED_SIGN_IN_PROVIDERS: ReadonlySet<string> = new Set(['password', 'google.com', 'apple.com']);

export function isAllowedSignInProvider(provider: unknown): boolean {
  return typeof provider === 'string' && ALLOWED_SIGN_IN_PROVIDERS.has(provider);
}

export type NewAccountRefusal =
  | { code: 'SIGN_IN_METHOD_NOT_ALLOWED'; status: 403; error: string }
  | { code: 'DISPOSABLE_EMAIL_NOT_ALLOWED'; status: 403; error: string };

export const SIGN_IN_METHOD_MESSAGE =
  'This sign-in method is not supported. Please sign in with email and password, Google or Apple.';

/**
 * Checks for a non-password sign-in (password accounts already need a register ticket).
 * Existing accounts (matched by Firebase uid, or by email for a throwaway domain) are never
 * refused, so nobody already signed up is locked out.
 */
export async function checkNewNonPasswordAccount(params: {
  uid: string;
  email: string | null | undefined;
  provider: unknown;
}): Promise<NewAccountRefusal | null> {
  const providerAllowed = isAllowedSignInProvider(params.provider);
  const disposable = Boolean(params.email && isDisposableEmailDomain(params.email));
  if (providerAllowed && !disposable) return null;

  const [byUid] = await db.select({ id: users.id }).from(users).where(eq(users.uid, params.uid)).limit(1);
  if (byUid) return null;
  if (!providerAllowed) {
    return { code: 'SIGN_IN_METHOD_NOT_ALLOWED', status: 403, error: SIGN_IN_METHOD_MESSAGE };
  }
  const [byEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(emailEquals(users.email, params.email as string))
    .limit(1);
  if (byEmail) return null;
  return { code: 'DISPOSABLE_EMAIL_NOT_ALLOWED', status: 403, error: DISPOSABLE_EMAIL_MESSAGE };
}
