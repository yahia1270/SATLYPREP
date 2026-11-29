export const REFERRAL_REWARD_DAYS = 3;
export const REFERRAL_REQUIRED_QUESTIONS = 25;
export const REFERRAL_MAX_PER_USER = 5;
export const REFERRAL_NEW_USER_WINDOW_MS = 24 * 60 * 60 * 1000;
export const PENDING_REFERRAL_STORAGE_KEY = 'satly_pending_ref_code';

export function normalizeReferralCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function isValidReferralCodeFormat(code: string): boolean {
  return /^[A-Z0-9-]{4,32}$/.test(code);
}

export function buildReferralInviteUrl(code: string, origin?: string): string {
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  const cleanCode = normalizeReferralCode(code);
  if (!baseOrigin) return `/?ref=${encodeURIComponent(cleanCode)}`;
  return `${baseOrigin}/?ref=${encodeURIComponent(cleanCode)}`;
}

export function maskReferredEmail(email: string): string {
  const trimmed = (email || '').trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}
