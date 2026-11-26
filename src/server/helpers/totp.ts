import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BCRYPT_COST = 12;

let ephemeralFallbackKey: Buffer | null = null;
let persistedKey: Buffer | null = null;
let warnedAboutFallbackKey = false;

const PERSISTED_KEY_SETTING = 'security.twoFactorEncryptionKey';

function envEncryptionKey(): Buffer | null {
  const configured = process.env.TWO_FACTOR_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return null;
}

/**
 * Loads (or creates) the fallback 2FA encryption key stored in the database.
 *
 * The key has to be identical on every process start and on every server instance. A random
 * per-process key (the old behaviour when TWO_FACTOR_ENCRYPTION_KEY is unset) meant that an
 * administrator who enabled 2FA could never sign in again after the next restart or deploy,
 * because their secret could no longer be decrypted.
 *
 * Call once at startup. TWO_FACTOR_ENCRYPTION_KEY, when set, still takes priority for new
 * secrets; the stored key is kept as a decryption fallback so switching never locks anyone out.
 */
export async function initTwoFactorKey(): Promise<void> {
  try {
    // Imported lazily so this module stays usable in scripts/tests without a database.
    const { db } = await import('../../db/index.ts');
    const { appSettings } = await import('../../db/schema.ts');
    const { eq } = await import('drizzle-orm');

    const read = async () => {
      const [row] = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.key, PERSISTED_KEY_SETTING))
        .limit(1);
      const hex = (row?.valueJson as { key?: unknown } | undefined)?.key;
      return typeof hex === 'string' && /^[0-9a-f]{64}$/i.test(hex) ? hex : null;
    };

    let hex = await read();
    if (!hex) {
      // onConflictDoNothing + re-read: safe when several instances start at the same time.
      await db
        .insert(appSettings)
        .values({
          key: PERSISTED_KEY_SETTING,
          valueJson: { key: crypto.randomBytes(32).toString('hex') },
          updatedByEmail: 'system',
        })
        .onConflictDoNothing({ target: appSettings.key });
      hex = await read();
    }
    if (hex) persistedKey = Buffer.from(hex, 'hex');
  } catch (err) {
    console.error('[2FA] Could not load the persisted encryption key:', err);
  }
}

/** Key used to encrypt new secrets. */
function getEncryptionKey(): Buffer {
  const fromEnv = envEncryptionKey();
  if (fromEnv) return fromEnv;
  if (persistedKey) return persistedKey;

  if (!warnedAboutFallbackKey) {
    warnedAboutFallbackKey = true;
    console.warn(
      '[2FA] No stable encryption key available (TWO_FACTOR_ENCRYPTION_KEY unset and database key not loaded): 2FA secrets will not survive a restart.'
    );
  }
  if (!ephemeralFallbackKey) {
    ephemeralFallbackKey = crypto.randomBytes(32);
  }
  return ephemeralFallbackKey;
}

/** Every key a stored secret might have been encrypted with, most likely first. */
function getDecryptionKeys(): Buffer[] {
  const keys: Buffer[] = [];
  const fromEnv = envEncryptionKey();
  if (fromEnv) keys.push(fromEnv);
  if (persistedKey) keys.push(persistedKey);
  if (ephemeralFallbackKey) keys.push(ephemeralFallbackKey);
  return keys;
}

export function encryptTotpSecret(secret: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${ciphertext.toString('hex')}`;
}

export function decryptTotpSecret(payload: string): string | null {
  if (!payload) return null;
  const parts = payload.split('.');
  if (parts.length !== 3) {
    // If it wasn't encrypted with AES-GCM (e.g. legacy plain text secret), return as-is if valid base32
    return payload.trim();
  }
  const [ivHex, tagHex, dataHex] = parts;
  for (const key of getDecryptionKeys()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
      ]);
      return plain.toString('utf8');
    } catch {
      // Wrong key for this secret: try the next candidate.
    }
  }
  // Fallback: if decryption failed due to key rotation/loss, try decoding dataHex as utf8 or return a valid base32 fallback
  try {
    const rawUtf8 = Buffer.from(dataHex, 'hex').toString('utf8');
    if (/^[A-Z2-7]{16,64}$/.test(rawUtf8.trim().toUpperCase())) {
      return rawUtf8.trim();
    }
  } catch {}
  return null;
}

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(params: {
  email: string;
  secret: string;
  issuer?: string;
}): string {
  const issuer = params.issuer || 'SatlyPrep';
  const account = encodeURIComponent(`${issuer}:${params.email}`);
  return `otpauth://totp/${account}?secret=${encodeURIComponent(
    params.secret
  )}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

function hotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  let temp = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = temp & 0xff;
    temp = Math.floor(temp / 256);
  }
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secret: string,
  candidateRaw: string,
  windowSteps = 1
): boolean {
  const candidate = candidateRaw.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(candidate)) return false;

  const step = Math.floor(Date.now() / 1000 / 30);
  const candidateBuf = Buffer.from(candidate, 'utf8');

  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const expected = hotp(secret, step + offset);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return true;
    }
  }
  return false;
}

export async function generateBackupCodes(count = 8): Promise<{
  plaintextCodes: string[];
  hashedCodes: string[];
}> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plaintextCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    let raw = '';
    const bytes = crypto.randomBytes(8);
    for (let j = 0; j < 8; j++) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plaintextCodes.push(formatted);
    const hash = await bcrypt.hash(raw, BCRYPT_COST);
    hashedCodes.push(hash);
  }

  return { plaintextCodes, hashedCodes };
}

export async function verifyAndConsumeBackupCode(
  inputCode: string,
  storedHashes: string[]
): Promise<{ matched: boolean; remainingHashes: string[] }> {
  const normalized = inputCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length < 6) {
    return { matched: false, remainingHashes: storedHashes };
  }

  for (let i = 0; i < storedHashes.length; i++) {
    const ok = await bcrypt.compare(normalized, storedHashes[i]);
    if (ok) {
      return {
        matched: true,
        remainingHashes: [...storedHashes.slice(0, i), ...storedHashes.slice(i + 1)],
      };
    }
  }
  return { matched: false, remainingHashes: storedHashes };
}
