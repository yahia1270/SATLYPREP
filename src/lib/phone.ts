export interface CountryDialOption {
  code: string;
  label: string;
}

export const PHONE_COUNTRY_CODES: CountryDialOption[] = [
  { code: '+20', label: 'Egypt (+20)' },
  { code: '+966', label: 'Saudi Arabia (+966)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+965', label: 'Kuwait (+965)' },
  { code: '+974', label: 'Qatar (+974)' },
  { code: '+962', label: 'Jordan (+962)' },
  { code: '+1', label: 'US / Canada (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: 'other', label: 'Other (+country code)' },
];

const E164_REGEX = /^\+[1-9]\d{7,14}$/;

/**
 * Normalizes user-entered or Firebase-returned phone numbers to canonical E.164 format
 * so formatting tricks (spaces, dashes, 00 prefix, local 01x vs +201x, or +2001x)
 * map to the exact same canonical key.
 */
export function normalizePhoneE164(
  rawInput: string,
  defaultCountryDialCode?: string
): { valid: true; e164: string; masked: string } | { valid: false; error: string } {
  let cleaned = String(rawInput || '')
    .trim()
    .replace(/[\s().-]/g, '');

  if (!cleaned) {
    return { valid: false, error: 'Please enter a valid mobile phone number.' };
  }

  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (!cleaned.startsWith('+')) {
    const digitsOnly = cleaned.replace(/\D/g, '');
    if (!digitsOnly) {
      return { valid: false, error: 'Please enter a valid mobile phone number.' };
    }

    const dial = (defaultCountryDialCode || '').trim();
    if (dial && dial !== 'other' && /^\+[1-9]\d{0,3}$/.test(dial)) {
      const dialDigits = dial.slice(1);
      if (digitsOnly.startsWith(dialDigits) && digitsOnly.length >= dialDigits.length + 7) {
        cleaned = `+${digitsOnly}`;
      } else {
        const national = digitsOnly.replace(/^0+/, '');
        cleaned = `${dial}${national}`;
      }
    } else if (/^01[0125]\d{8}$/.test(digitsOnly)) {
      cleaned = `+20${digitsOnly.slice(1)}`;
    } else if (/^201[0125]\d{8}$/.test(digitsOnly)) {
      cleaned = `+${digitsOnly}`;
    } else {
      return {
        valid: false,
        error: 'Include your country code (for example +201012345678 or +14155552671).',
      };
    }
  }

  // Strip stray non-digits after leading '+'
  cleaned = `+${cleaned.slice(1).replace(/\D/g, '')}`;

  // Normalize Egyptian numbers entered as +20010... -> +2010...
  if (/^\+200(1[0125]\d{8})$/.test(cleaned)) {
    cleaned = `+20${cleaned.slice(4)}`;
  }

  // Reject impossible Egypt mobile length/prefix when +201... is used
  if (cleaned.startsWith('+20') && !/^\+201[0125]\d{8}$/.test(cleaned)) {
    return {
      valid: false,
      error: 'Please enter a valid 11-digit Egyptian mobile number (010, 011, 012, or 015).',
    };
  }

  if (!E164_REGEX.test(cleaned)) {
    return {
      valid: false,
      error: 'Please enter a valid international phone number (8–15 digits with country code).',
    };
  }

  return {
    valid: true,
    e164: cleaned,
    masked: maskPhoneE164(cleaned),
  };
}

export function maskPhoneE164(e164: string): string {
  const clean = String(e164 || '').trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}
