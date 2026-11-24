export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
  reason?: 'format' | 'bad_word' | 'admin_impersonation';
}

const INVISIBLE_CHAR_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

// Substring-matched severe profanity / slurs / explicit terms (checked against compact normalized string)
const BAD_SUBSTRINGS = [
  'fuck',
  'fuk',
  'fck',
  'phuck',
  'shit',
  'sh1t',
  'bitch',
  'btch',
  'cunt',
  'slut',
  'whore',
  'dickhead',
  'cocksuck',
  'motherfuck',
  'nigger',
  'nigga',
  'nigg',
  'faggot',
  'faggit',
  'retard',
  'chink',
  'wetback',
  'tranny',
  'rapist',
  'molest',
  'pedophil',
  'pedo',
  'porn',
  'hentai',
  'dildo',
  'blowjob',
  'handjob',
  'jackoff',
  'jerkoff',
  'cumshot',
  'jizz',
  'boobies',
  'titties',
  'pussy',
  'vagina',
  'penis',
  'ballsack',
  'scrotum',
  'arsehole',
  'asshole',
  'ashole',
  'bastard',
  'douche',
  'skank',
  'twat',
  'wanker',
  'bollocks',
  'schlong',
  'clitoris',
  'orgasm',
  'ejaculat',
  'swastika',
  'nazi',
  'hitler',
  'killyourself',
  'killurself',
  'schoolshoot',
];

// Token-matched offensive/explicit words (matched on word boundaries so normal names like Cassidy/Hassan/Devin are safe)
const BAD_TOKENS = new Set([
  'ass',
  'asses',
  'arse',
  'cock',
  'cocks',
  'dick',
  'dicks',
  'tit',
  'tits',
  'cum',
  'cums',
  'fag',
  'fags',
  'hoe',
  'hoes',
  'sex',
  'sexy',
  'nude',
  'nudes',
  'naked',
  'boob',
  'boobs',
  'piss',
  'crap',
  'damn',
  'hell',
  'stfu',
  'gtfo',
  'wtf',
  'milf',
  'dilf',
  'thot',
  'cuck',
  'turd',
  'prick',
  'rape',
  'spic',
  'kike',
  'kkk',
  'isis',
  'kys',
  'anus',
  'meth',
  'cocaine',
  'heroin',
]);

// Substring-matched unambiguous admin/impersonation words
const ADMIN_SUBSTRINGS = [
  'admin',
  'admln',
  'administrator',
  'admlnistrator',
  'moderator',
  'sysadmin',
  'webmaster',
  'superuser',
  'sysop',
  'satlystaff',
  'satlyteam',
  'satlyofficial',
  'officialsatly',
  'satlyprepstaff',
  'satlyprepteam',
  'satlyprepofficial',
  'officialsatlyprep',
  'staffmember',
];

// Token-matched admin/staff/authority keywords (checked on separated words & collapsed single-letter spans)
const ADMIN_TOKENS = new Set([
  'admin',
  'admins',
  'admln',
  'administrator',
  'administrators',
  'mod',
  'mods',
  'moderator',
  'moderators',
  'staff',
  'owner',
  'owners',
  'founder',
  'founders',
  'cofounder',
  'ceo',
  'creator',
  'developer',
  'developers',
  'dev',
  'devs',
  'sysop',
  'system',
  'support',
  'official',
  'satly',
  'satlyprep',
  'root',
  'superuser',
  'supervisor',
  'gm',
  'gamemaster',
  'verified',
]);

function normalizeLeet(input: string, oneAs: 'i' | 'l' = 'i'): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, oneAs)
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i')
    .replace(/\|/g, 'i');
}

function collapseSpacedSingleChars(tokens: string[]): string[] {
  const result: string[] = [];
  let buf = '';
  for (const t of tokens) {
    if (t.length === 1 && /[a-z0-9]/.test(t)) {
      buf += t;
    } else {
      if (buf.length >= 2) result.push(buf);
      buf = '';
      result.push(t);
    }
  }
  if (buf.length >= 2) result.push(buf);
  return result;
}

function extractTokens(raw: string, oneAs: 'i' | 'l' = 'i'): string[] {
  // Split camelCase boundaries before normalizing digits->letters
  const splitCamel = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

  const mapped = normalizeLeet(splitCamel, oneAs);
  const rawTokens = mapped
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const collapsed = collapseSpacedSingleChars(rawTokens);

  // Also strip leading/trailing digits for tokens like "admin123" or "mod2"
  const expanded = new Set<string>();
  for (const t of [...rawTokens, ...collapsed]) {
    expanded.add(t);
    const alphaOnly = t.replace(/[^a-z]/g, '');
    if (alphaOnly.length >= 2) {
      expanded.add(alphaOnly);
    }
  }
  return Array.from(expanded);
}

function compactAlpha(raw: string, oneAs: 'i' | 'l' = 'i'): string {
  return normalizeLeet(raw, oneAs).replace(/[^a-z]/g, '');
}

function compactAlphaNum(raw: string, oneAs: 'i' | 'l' = 'i'): string {
  return normalizeLeet(raw, oneAs).replace(/[^a-z0-9]/g, '');
}

function containsBadWord(raw: string): boolean {
  const variants = [
    compactAlpha(raw, 'i'),
    compactAlphaNum(raw, 'i'),
    compactAlpha(raw, 'l'),
  ];

  for (const v of variants) {
    if (BAD_SUBSTRINGS.some((word) => v.includes(word))) {
      return true;
    }
  }

  const tokens = [
    ...extractTokens(raw, 'i'),
    ...extractTokens(raw, 'l'),
  ];
  for (const t of tokens) {
    if (BAD_TOKENS.has(t)) {
      return true;
    }
  }

  return false;
}

function containsAdminImpersonation(raw: string): boolean {
  const variants = [
    compactAlpha(raw, 'i'),
    compactAlphaNum(raw, 'i'),
    compactAlpha(raw, 'l'),
  ];

  for (const v of variants) {
    if (ADMIN_SUBSTRINGS.some((word) => v.includes(word))) {
      return true;
    }
  }

  const tokens = [
    ...extractTokens(raw, 'i'),
    ...extractTokens(raw, 'l'),
  ];
  for (const t of tokens) {
    if (ADMIN_TOKENS.has(t)) {
      return true;
    }
  }

  return false;
}

export function normalizeDisplayName(raw: string): string {
  return raw
    .replace(INVISIBLE_CHAR_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateDisplayName(
  rawName: string,
  options: { isAdmin?: boolean } = {}
): UsernameValidationResult {
  const normalized = normalizeDisplayName(rawName);
  const isAdmin = Boolean(options.isAdmin);

  if (normalized.length < 2) {
    return {
      valid: false,
      normalized,
      reason: 'format',
      error: 'Username must be at least 2 characters long.',
    };
  }

  if (normalized.length > 40) {
    return {
      valid: false,
      normalized,
      reason: 'format',
      error: 'Username cannot exceed 40 characters.',
    };
  }

  if (!/[\p{L}\p{N}]{1,}/u.test(normalized) || (normalized.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2) {
    return {
      valid: false,
      normalized,
      reason: 'format',
      error: 'Username must contain at least 2 letters or numbers.',
    };
  }

  if (/(https?:\/\/|www\.|\.(com|net|org|io|gg|xyz|co)\b)/i.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'format',
      error: 'Usernames cannot contain links or website addresses.',
    };
  }

  if (containsBadWord(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'bad_word',
      error: 'Please choose an appropriate username without offensive or inappropriate language.',
    };
  }

  if (!isAdmin && containsAdminImpersonation(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'admin_impersonation',
      error: 'Admin, moderator, staff, and official SatlyPrep usernames are reserved for administrators.',
    };
  }

  return { valid: true, normalized };
}

export function sanitizeInitialDisplayName(
  rawName: string | null | undefined,
  options: { isAdmin?: boolean; memberNumber?: number } = {}
): string {
  const candidate = normalizeDisplayName(rawName || '');
  const check = validateDisplayName(candidate, { isAdmin: options.isAdmin });
  if (check.valid) {
    return check.normalized;
  }
  return options.memberNumber ? `Student #${options.memberNumber}` : 'Student';
}

export const USERNAME_COOLDOWN_DAYS = 14;
export const USERNAME_COOLDOWN_MS = USERNAME_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export function getUsernameCooldownStatus(
  usernameUpdatedAt: string | Date | null | undefined,
  role?: string | null
): {
  isLocked: boolean;
  unlocksAt: Date | null;
  remainingMs: number;
  remainingLabel: string | null;
} {
  if (role === 'admin' || !usernameUpdatedAt) {
    return { isLocked: false, unlocksAt: null, remainingMs: 0, remainingLabel: null };
  }
  const updatedMs = new Date(usernameUpdatedAt).getTime();
  if (Number.isNaN(updatedMs)) {
    return { isLocked: false, unlocksAt: null, remainingMs: 0, remainingLabel: null };
  }
  const unlocksAtMs = updatedMs + USERNAME_COOLDOWN_MS;
  const remainingMs = unlocksAtMs - Date.now();
  if (remainingMs <= 0) {
    return { isLocked: false, unlocksAt: null, remainingMs: 0, remainingLabel: null };
  }

  const totalHours = Math.ceil(remainingMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  let remainingLabel: string;
  if (days > 0) {
    remainingLabel = hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  } else if (totalHours > 1) {
    remainingLabel = `${totalHours}h`;
  } else {
    remainingLabel = 'less than 1h';
  }

  return {
    isLocked: true,
    unlocksAt: new Date(unlocksAtMs),
    remainingMs,
    remainingLabel,
  };
}
