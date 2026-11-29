function fallbackHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fall through to deterministic fallback hash
    }
  }
  return fallbackHashHex(input);
}

let cachedFingerprintPromise: Promise<string | null> | null = null;

/**
 * Generates a one-way hashed supplementary device signal in browser memory without storing
 * raw attributes or persisting identifiers in localStorage. Treated purely as a soft risk
 * signal on the server and never used as the sole reason to block an account.
 */
export function getDeviceFingerprintHash(): Promise<string | null> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return Promise.resolve(null);
  }
  if (!cachedFingerprintPromise) {
    cachedFingerprintPromise = (async () => {
      try {
        const tz =
          typeof Intl !== 'undefined'
            ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
            : '';
        const screenRes =
          typeof window.screen !== 'undefined'
            ? `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`
            : '';
        const parts = [
          navigator.language || '',
          Array.isArray(navigator.languages) ? navigator.languages.join(',') : '',
          navigator.platform || '',
          String(navigator.hardwareConcurrency ?? ''),
          String(navigator.maxTouchPoints ?? ''),
          String(new Date().getTimezoneOffset()),
          tz,
          screenRes,
        ];
        return await sha256Hex(parts.join('|'));
      } catch {
        return null;
      }
    })();
  }
  return cachedFingerprintPromise;
}
