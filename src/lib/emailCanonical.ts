import { DISPOSABLE_DOMAINS_TEXT } from './disposableEmailDomains.generated.ts';

/**
 * Throwaway email domains we block ourselves, on top of the community list in
 * disposableEmailDomains.generated.ts (refresh it with `node scripts/update-disposable-domains.mjs`).
 * Add a domain here when a throwaway provider gets through before the next refresh.
 */
const EXTRA_DISPOSABLE_DOMAINS = [
  'burnermail.io',
  'spamgourmet.com',
  'temp-mail.io',
  'tempmail.com',
  'tempmail.net',
];

/**
 * Real mail providers that are never treated as throwaway, whatever the downloaded list says, so a
 * mistake upstream can never lock students out of signing up with their normal address.
 */
const NEVER_DISPOSABLE_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.sa',
  'hotmail.com',
  'hotmail.co.uk',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.co.uk',
  'ymail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'aol.com',
  'gmx.com',
  'gmx.de',
  'zoho.com',
  'yandex.com',
  'yandex.ru',
  'mail.ru',
  'fastmail.com',
  'tutanota.com',
  'tuta.io',
]);

const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set(
  [...DISPOSABLE_DOMAINS_TEXT.split('\n'), ...EXTRA_DISPOSABLE_DOMAINS]
    .map((d) => d.trim().toLowerCase())
    .filter((d) => d && !NEVER_DISPOSABLE_DOMAINS.has(d))
);

export function disposableDomainCount(): number {
  return DISPOSABLE_EMAIL_DOMAINS.size;
}

const PLUS_TAG_PROVIDERS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'fastmail.com',
  'yahoo.com',
  'ymail.com',
]);

/**
 * Normalizes an email address into its canonical identity key so users cannot
 * bypass per-account trial limits using case changes, Gmail dot tricks
 * (j.doe@gmail.com === jdoe@gmail.com), googlemail.com aliases, or "+tag" suffixes.
 */
export function canonicalizeEmail(rawEmail: string): string {
  const trimmed = rawEmail.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1) {
    return trimmed;
  }

  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);

  if (domain === 'googlemail.com') {
    domain = 'gmail.com';
  }

  if (domain === 'gmail.com') {
    const plusIdx = local.indexOf('+');
    if (plusIdx >= 0) {
      local = local.slice(0, plusIdx);
    }
    local = local.replace(/\./g, '');
  } else if (PLUS_TAG_PROVIDERS.has(domain)) {
    const plusIdx = local.indexOf('+');
    if (plusIdx >= 0) {
      local = local.slice(0, plusIdx);
    }
  }

  return `${local}@${domain}`;
}

export function extractEmailDomain(rawEmail: string): string {
  const trimmed = rawEmail.trim().toLowerCase();
  const atIdx = trimmed.lastIndexOf('@');
  if (atIdx < 0 || atIdx === trimmed.length - 1) return '';
  return trimmed.slice(atIdx + 1);
}

export function isDisposableEmailDomain(rawEmail: string): boolean {
  const domain = extractEmailDomain(rawEmail).replace(/\.+$/, '');
  if (!domain) return false;
  if (NEVER_DISPOSABLE_DOMAINS.has(domain)) return false;
  // The domain itself or any parent domain (mx.mailinator.com -> mailinator.com) on the list.
  const labels = domain.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    if (DISPOSABLE_EMAIL_DOMAINS.has(labels.slice(i).join('.'))) return true;
  }
  return false;
}

/** Shown to a student whose address is refused. Existing accounts are never affected. */
export const DISPOSABLE_EMAIL_MESSAGE =
  'Temporary or throwaway email addresses can\'t be used on SatlyPrep. Please sign up with the email you use every day, like Gmail or Outlook.';
