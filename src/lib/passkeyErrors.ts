/**
 * Browsers refuse passkeys inside a frame from another site (for example the AI Studio preview),
 * failing at once with NotAllowedError and no Windows Hello prompt.
 */
export function isFramedPage(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true; // a cross-origin parent throws on access
  }
}

export const FRAMED_PASSKEY_MESSAGE =
  'Passkeys do not work while SatlyPrep is shown inside another page (such as the AI Studio preview). Open the site in its own tab and try again.';

/** A user-facing message for an error from startRegistration / startAuthentication. */
export function describePasskeyError(err: unknown, action: 'setup' | 'verify'): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') {
    if (isFramedPage()) return FRAMED_PASSKEY_MESSAGE;
    return action === 'setup'
      ? 'Passkey setup was cancelled or timed out. If no Windows Hello window appeared, check that a PIN or fingerprint is set up in Windows Settings > Accounts > Sign-in options.'
      : 'Passkey prompt was cancelled or timed out. Try again or use your authenticator code.';
  }
  if (name === 'InvalidStateError' && action === 'setup') {
    return 'This device already has a passkey for your account.';
  }
  if (name === 'SecurityError') {
    return 'This address cannot use passkeys. Open the site at its main domain and try again.';
  }
  if (err instanceof Error && err.message) return err.message;
  return action === 'setup' ? 'Could not add passkey.' : 'Passkey verification failed.';
}
