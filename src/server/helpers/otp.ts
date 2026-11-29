import crypto from 'crypto';

let ephemeralOtpSecret: Buffer | null = null;

function getOtpHmacSecret(): Buffer {
  const configured =
    process.env.OTP_HMAC_SECRET?.trim() || process.env.TWO_FACTOR_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(`satly-otp:${configured}`).digest();
  }
  if (!ephemeralOtpSecret) {
    ephemeralOtpSecret = crypto.randomBytes(32);
  }
  return ephemeralOtpSecret;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(code: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${salt}:${code.trim()}`)
    .digest('hex');
  return `${salt}:${digest}`;
}

export function verifyOtpCodeHash(candidate: string, storedHash: string): boolean {
  const cleanCandidate = candidate.trim();
  if (!/^\d{6}$/.test(cleanCandidate)) return false;

  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actualHex = crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${salt}:${cleanCandidate}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(actualHex, 'hex');
  if (expectedBuf.length === 0 || expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
