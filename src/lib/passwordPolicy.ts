export interface PasswordCheckItem {
  id: string;
  label: string;
  met: boolean;
}

export interface PasswordValidationResult {
  valid: boolean;
  score: number;
  strengthLabel: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  checks: PasswordCheckItem[];
  error?: string;
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234',
  'password123!',
  'p@ssword1234',
  '123456789012',
  'qwertyuiop12',
  'qwerty123456',
  'admin1234567',
  'welcome12345',
  'letmein12345',
  'satlyprep123',
  'satlyprep2025',
  'satlyprep2026',
  'iloveyou1234',
  'abc123456789',
]);

export function validateStrongPassword(
  password: string,
  context?: { email?: string; displayName?: string }
): PasswordValidationResult {
  const value = typeof password === 'string' ? password : '';
  const trimmedLower = value.trim().toLowerCase();

  const hasMinLength = value.length >= 12;
  const withinMaxLength = value.length <= 128;
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasDigit = /[0-9]/.test(value);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(value);

  const emailLocal = context?.email?.split('@')[0]?.trim().toLowerCase() || '';
  const cleanName = context?.displayName?.trim().toLowerCase() || '';
  const containsPersonalInfo =
    (emailLocal.length >= 3 && trimmedLower.includes(emailLocal)) ||
    (cleanName.length >= 3 && trimmedLower.includes(cleanName));

  const isCommon = COMMON_WEAK_PASSWORDS.has(trimmedLower);

  const checks: PasswordCheckItem[] = [
    { id: 'length', label: 'At least 12 characters', met: hasMinLength && withinMaxLength },
    { id: 'upper', label: 'At least 1 uppercase letter (A–Z)', met: hasUpper },
    { id: 'lower', label: 'At least 1 lowercase letter (a–z)', met: hasLower },
    { id: 'digit', label: 'At least 1 number (0–9)', met: hasDigit },
    { id: 'special', label: 'At least 1 special character (!@#$...)', met: hasSpecial },
    {
      id: 'personal',
      label: 'Does not contain your email, name, or common passwords',
      met: !containsPersonalInfo && !isCommon,
    },
  ];

  const metCount = checks.filter((c) => c.met).length;
  const valid = checks.every((c) => c.met) && value.length >= 12 && value.length <= 128;

  let strengthLabel: PasswordValidationResult['strengthLabel'] = 'Very Weak';
  if (valid && value.length >= 16) strengthLabel = 'Very Strong';
  else if (valid) strengthLabel = 'Strong';
  else if (metCount >= 4) strengthLabel = 'Fair';
  else if (metCount >= 2) strengthLabel = 'Weak';

  let error: string | undefined;
  if (!withinMaxLength) {
    error = 'Password must be 128 characters or fewer.';
  } else if (!hasMinLength) {
    error = 'Password must be at least 12 characters long.';
  } else if (!hasUpper || !hasLower || !hasDigit || !hasSpecial) {
    error = 'Password must include uppercase, lowercase, number, and special character.';
  } else if (isCommon) {
    error = 'This password is too common. Choose a more unique password.';
  } else if (containsPersonalInfo) {
    error = 'Password must not contain your email or username.';
  }

  return {
    valid,
    score: metCount,
    strengthLabel,
    checks,
    error,
  };
}
