import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { and, count, desc, eq, gt, gte, isNull, lt, ne, sql } from 'drizzle-orm';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  adminGateSettings,
  emailLoginChallenges,
  trialClaims,
  userSessions,
  users,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import {
  BannedAccountError,
  EmailAlreadyRegisteredError,
  findBanRecord,
  getOrCreateUser,
  getUserWithSubscription,
} from '../../db/users.ts';
import {
  canonicalizeEmail,
  DISPOSABLE_EMAIL_MESSAGE,
  isDisposableEmailDomain,
} from '../../lib/emailCanonical.ts';
import { evaluateAbuseRiskScore, hashAntiAbuseSignal } from '../helpers/antiAbuse.ts';
import {
  getTurnstileSiteKey,
  isTurnstileConfigured,
  verifyTurnstileToken,
} from '../helpers/turnstile.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { validateStrongPassword } from '../../lib/passwordPolicy.ts';
import {
  AuthRequest,
  requireAdmin,
  requireAuth,
  requireAuthAllowUnverified,
  requiresEmailLoginOtp,
} from '../../middleware/auth.ts';
import {
  clearRateLimit,
  consumeRateLimit,
  createRateLimiter,
  getClientIp,
  getRateLimitClientIp,
} from '../middleware/rateLimit.ts';
import {
  logAuditedAlert,
  logDisposableEmailBlocked,
  logSecurityEvent,
  logTurnstileFailure,
  monitorEmitter,
} from '../helpers/securityAudit.ts';
import { recordDirectFirebaseRefusal, recordLoginFailure } from '../helpers/securityMonitor.ts';
import {
  ADMIN_GATE_LOCKOUT_MS,
  ADMIN_GATE_MAX_FAILURES,
  getAdminGateLockout,
  requireAdmin2faForSensitive,
} from '../helpers/adminSecurity.ts';
import {
  SATLY_CSRF_COOKIE,
  SATLY_SESSION_COOKIE,
  clearCsrfCookie,
  clearSessionCookie,
  createDbSession,
  currentFirebaseAuthTime,
  endFirebaseSignIns,
  findActiveDbSessionByRawToken,
  generateCsrfToken,
  isAdminGateFresh,
  isAdminSessionBindingValid,
  isFirebaseSignInEnded,
  listActiveUserSessions,
  parseCookies,
  revokeAllUserSessions,
  rotateDbSession,
  selectBearerBoundSession,
  setCsrfCookie,
  setSessionCookie,
  signOutDbSession,
  signOutOtherSessionsAfterPasswordChange,
} from '../helpers/sessions.ts';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  verifyAndConsumeBackupCode,
  verifyTotpCode,
} from '../helpers/totp.ts';
import { generateSixDigitOtp, hashOtpCode, verifyOtpCodeHash } from '../helpers/otp.ts';
import { isLegacyDefaultGateHash, validateAdminAccessCode } from '../helpers/adminGateConfig.ts';
import { consumeAuthTicket, issueAuthTicket } from '../helpers/authTickets.ts';
import { ensureDeviceId, hashDeviceId } from '../helpers/deviceId.ts';
import { isAppleSignInEnabled, checkNewNonPasswordAccount } from '../helpers/signInProviders.ts';
import { isEmailConfigured, sendTransactionalEmail } from '../services/email.ts';
import { countAdminPasskeys, deleteAllAdminPasskeys } from '../helpers/passkeys.ts';
import passkeyRoutes from './passkeys.ts';

const router = Router();

// Administrator passkeys (WebAuthn): /api/auth/passkeys/*
router.use('/passkeys', passkeyRoutes);

export function sanitizeAccountUser<T extends Record<string, unknown>>(
  user: T
): Omit<
  T,
  'twoFactorSecretEnc' | 'twoFactorPendingSecretEnc' | 'twoFactorBackupHashesJson'
> {
  const {
    twoFactorSecretEnc: _sec,
    twoFactorPendingSecretEnc: _pend,
    twoFactorBackupHashesJson: _bkp,
    ...safe
  } = user;
  return safe;
}

// Sign-ins are limited per account (SESSION_MINT_PER_ACCOUNT, checked after the Firebase token is
// verified) and only loosely per IP. A whole class behind one school Wi-Fi or a mobile carrier NAT
// shares one IP, and the old 25-per-IP limit refused the 26th student. The per-IP cap still stops
// one machine from spraying forged tokens.
export const SESSION_MINT_PER_IP = 300;
export const LOGIN_ATTEMPT_PER_IP = 300;
export const SESSION_MINT_PER_ACCOUNT = 20;
const SESSION_MINT_WINDOW_MS = 15 * 60 * 1000;

const sessionMintLimiter = createRateLimiter({
  bucket: 'auth-session',
  maxAttempts: SESSION_MINT_PER_IP,
  windowMs: SESSION_MINT_WINDOW_MS,
  message: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
  onLimitReached: (req, status) => {
    logAuditedAlert(`auth-rl:session:${getClientIp(req)}`, 60_000, {
      eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      endpoint: '/api/auth/session',
      details: { bucket: 'auth-session', limit: status.limit, retryAfterSeconds: status.retryAfterSeconds },
    });
  },
});

const logoutAllLimiter = createRateLimiter({
  bucket: 'auth-logout-all',
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return `${getRateLimitClientIp(req)}:${authReq.dbUser?.id ?? 'anon'}`;
  },
  message: 'Too many logout-all requests. Please wait a moment before retrying.',
});

const twoFactorVerifyLimiter = createRateLimiter({
  bucket: 'auth-2fa-verify',
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return `${getRateLimitClientIp(req)}:${authReq.dbUser?.id ?? 'anon'}`;
  },
  message: 'Too many two-factor verification attempts. Please wait 15 minutes and try again.',
});

// Per-account cap across every network. The per-IP limit above alone let someone who rotates
// addresses (or an IPv6 /64) keep guessing the 6-digit authenticator code.
export const TWO_FACTOR_PER_ACCOUNT_PER_HOUR = 20;
const twoFactorAccountLimiter = createRateLimiter({
  bucket: 'auth-2fa-verify-account',
  maxAttempts: TWO_FACTOR_PER_ACCOUNT_PER_HOUR,
  windowMs: 60 * 60 * 1000,
  keyFn: (req) => `user:${(req as AuthRequest).dbUser?.id ?? 'anon'}`,
  message: 'Too many two-factor attempts on this account. Please wait an hour and try again.',
});

// Same idea for the emailed sign-in code: a per-account cap across every network, so rotating
// addresses can't multiply the per-IP allowance.
export const EMAIL_LOGIN_PER_ACCOUNT_PER_HOUR = 20;
export const EMAIL_LOGIN_MAX_ATTEMPTS_PER_CODE = 5;
const emailLoginAccountLimiter = createRateLimiter({
  bucket: 'auth-email-login-verify-account',
  maxAttempts: EMAIL_LOGIN_PER_ACCOUNT_PER_HOUR,
  windowMs: 60 * 60 * 1000,
  keyFn: (req) => `user:${(req as AuthRequest).dbUser?.id ?? 'anon'}`,
  message: 'Too many sign-in code attempts on this account. Please wait an hour and try again.',
});

const adminGateVerifyLimiter = createRateLimiter({
  bucket: 'auth-admin-gate-verify',
  // Request-volume guard (per user, any IP). Wrong-code lockout is enforced separately via
  // getAdminGateLockout() so successful unlocks don't consume it.
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return authReq.dbUser?.id ? `user:${authReq.dbUser.id}` : `ip:${getRateLimitClientIp(req)}`;
  },
  message: 'Too many administrator access code attempts. Please wait 15 minutes and try again.',
});

const emailLoginVerifyLimiter = createRateLimiter({
  bucket: 'auth-email-login-verify',
  maxAttempts: 10,
  windowMs: 15 * 60 * 1000,
  keyFn: (req) => {
    const authReq = req as AuthRequest;
    return `${getRateLimitClientIp(req)}:${authReq.dbUser?.id ?? 'anon'}`;
  },
  message: 'Too many email login verification attempts. Please wait 15 minutes and try again.',
});

async function issueEmailLoginVerificationCode(params: {
  userId: number;
  sessionId: number;
  email: string;
}) {
  const code = generateSixDigitOtp();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);

  await db.insert(emailLoginChallenges).values({
    userId: params.userId,
    sessionId: params.sessionId,
    otpHash: hashOtpCode(code),
    attempts: 0,
    expiresAt,
    createdAt: now,
  });

  await sendTransactionalEmail({
    toEmail: params.email,
    subject: 'Your SatlyPrep Sign-In Verification Code',
    text: `Your SatlyPrep email sign-in verification code is ${code}. It expires in 10 minutes. If you did not try to sign in, you can safely ignore this message.`,
  });
}

// 0. Public authentication security config (only exposes public Turnstile site key, never secrets)
router.get('/security-config', (_req, res) => {
  res.json({
    turnstileEnabled: isTurnstileConfigured(),
    turnstileSiteKey: getTurnstileSiteKey(),
    appleSignInEnabled: isAppleSignInEnabled(),
  });
});

// 0b. Issue or return double-submit CSRF token cookie
router.get('/csrf', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  let csrfToken = String(cookies[SATLY_CSRF_COOKIE] || '').trim();
  if (!csrfToken) {
    csrfToken = generateCsrfToken();
    setCsrfCookie(res, req, csrfToken);
  }
  res.json({ csrfToken });
});

// 1. Password strength policy pre-validation (OWASP checks)
router.post('/password-policy', (req, res) => {
  const schema = z.object({
    password: z.string().max(256),
    email: z.string().max(200).optional(),
    displayName: z.string().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid password validation payload.' });
  }
  const result = validateStrongPassword(parsed.data.password, {
    email: parsed.data.email,
    displayName: parsed.data.displayName,
  });
  res.json(result);
});

// 2. Rate-limited login guard (tracks repeated failed sign-in attempts per IP + email)
router.post('/login-attempt', async (req, res) => {
  const schema = z.object({
    email: z.string().trim().email().max(200),
    action: z.enum(['check', 'failure', 'success']).default('check'),
    turnstileToken: z.string().max(4096).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const ip = getClientIp(req);
  // Keys use the /64 network for IPv6 clients (see getRateLimitClientIp).
  const rlIp = getRateLimitClientIp(req);
  const normEmail = parsed.data.email.toLowerCase();
  const attemptKey = `${rlIp}:${normEmail}`;

  // Overall throughput per IP. Each sign-in makes 2 calls (check + success), and a class on one
  // school or carrier-NAT IP shares this budget, so it is generous; per-account limits below
  // (login-fail, login-check, keyed IP + email) and recordLoginFailure stop guessing.
  const ipBudget = await consumeRateLimit({
    bucket: 'login-ip',
    key: rlIp,
    maxAttempts: LOGIN_ATTEMPT_PER_IP,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipBudget.allowed) {
    logAuditedAlert(`auth-rl:login-ip:${rlIp}`, 60_000, {
      eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      userEmail: normEmail,
      endpoint: '/api/auth/login-attempt',
      details: { bucket: 'login-ip', limit: ipBudget.limit, retryAfterSeconds: ipBudget.retryAfterSeconds },
    });
    res.setHeader('Retry-After', String(ipBudget.retryAfterSeconds));
    res.setHeader('RateLimit-Limit', String(ipBudget.limit));
    res.setHeader('RateLimit-Remaining', '0');
    return res.status(429).json({
      error: `Too many login attempts from this network. Try again in ${ipBudget.retryAfterSeconds}s.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: ipBudget.retryAfterSeconds,
    });
  }

  if (parsed.data.action === 'success') {
    await Promise.all([clearRateLimit('login-fail', attemptKey), clearRateLimit('login-check', attemptKey)]);
    return res.json({ allowed: true });
  }

  if (parsed.data.action === 'failure') {
    // Detects credential stuffing / distributed guessing across accounts and networks.
    recordLoginFailure({ ip: rlIp, email: normEmail, emit: monitorEmitter({ req }) });
    const failBudget = await consumeRateLimit({
      bucket: 'login-fail',
      key: attemptKey,
      maxAttempts: 5,
      windowMs: 15 * 60 * 1000,
    });
    res.setHeader('RateLimit-Limit', String(failBudget.limit));
    res.setHeader('RateLimit-Remaining', String(failBudget.remaining));
    if (!failBudget.allowed) {
      logAuditedAlert(`auth-rl:login-fail:${attemptKey}`, 60_000, {
        eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
        severity: 'alert',
        req,
        userEmail: normEmail,
        endpoint: '/api/auth/login-attempt',
        details: { bucket: 'login-fail', limit: failBudget.limit, retryAfterSeconds: failBudget.retryAfterSeconds },
      });
      res.setHeader('Retry-After', String(failBudget.retryAfterSeconds));
      return res.status(429).json({
        error: `Too many failed sign-in attempts. Account login is temporarily rate-limited for ${Math.ceil(
          failBudget.retryAfterSeconds / 60
        )} minute(s).`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: failBudget.retryAfterSeconds,
      });
    }
    return res.json({
      allowed: true,
      remainingAttempts: failBudget.remaining,
    });
  }

  // action === 'check' — check both prior failure lockout (without incrementing) and check frequency
  const failPeek = await consumeRateLimit({
    bucket: 'login-fail',
    key: attemptKey,
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    increment: false,
  });
  if (!failPeek.allowed) {
    res.setHeader('Retry-After', String(failPeek.retryAfterSeconds));
    res.setHeader('RateLimit-Limit', String(failPeek.limit));
    res.setHeader('RateLimit-Remaining', '0');
    return res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${Math.ceil(
        failPeek.retryAfterSeconds / 60
      )} minute(s) before trying again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: failPeek.retryAfterSeconds,
    });
  }

  const checkBudget = await consumeRateLimit({
    bucket: 'login-check',
    key: attemptKey,
    maxAttempts: 15,
    windowMs: 15 * 60 * 1000,
  });
  res.setHeader('RateLimit-Limit', String(checkBudget.limit));
  res.setHeader('RateLimit-Remaining', String(checkBudget.remaining));
  if (!checkBudget.allowed) {
    res.setHeader('Retry-After', String(checkBudget.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many sign-in attempts. Please wait ${Math.ceil(
        checkBudget.retryAfterSeconds / 60
      )} minute(s) and try again.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: checkBudget.retryAfterSeconds,
    });
  }

  if (isTurnstileConfigured()) {
    const tsResult = await verifyTurnstileToken({
      token: parsed.data.turnstileToken,
      remoteIp: ip,
      expectedAction: 'signin',
    });
    if (!tsResult.ok) {
      logTurnstileFailure({
        req,
        action: 'signin',
        code: tsResult.code,
        endpoint: '/api/auth/login-attempt',
        userEmail: normEmail,
      });
      return res.status(tsResult.status || 403).json({
        error: tsResult.error,
        code: tsResult.code,
      });
    }
  }

  // Proof that this sign-in passed the server-side checks; POST /api/auth/session requires it for
  // fresh password sign-ins, so calling Firebase directly cannot skip the checks above.
  const loginTicket = await issueAuthTicket({ kind: 'login', email: normEmail, ipAddress: ip });
  res.json({ allowed: true, loginTicket });
});

// 2b. Rate-limited registration guard (Turnstile + canonical email / disposable domain + supplementary device risk)
router.post('/register-attempt', async (req, res) => {
  const schema = z.object({
    email: z.string().trim().email().max(200),
    password: z.string().max(256),
    displayName: z.string().max(100).optional(),
    turnstileToken: z.string().max(4096).optional(),
    deviceFingerprintHash: z.string().trim().max(128).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address and password.' });
  }

  const ip = getClientIp(req);
  const normEmail = parsed.data.email.toLowerCase();
  const canonicalEmail = canonicalizeEmail(normEmail);

  const ipBudget = await consumeRateLimit({
    bucket: 'register-ip',
    key: getRateLimitClientIp(req),
    maxAttempts: 8,
    windowMs: 60 * 60 * 1000,
  });
  const emailBudget = await consumeRateLimit({
    bucket: 'register-email',
    key: canonicalEmail || normEmail,
    maxAttempts: 4,
    windowMs: 15 * 60 * 1000,
  });

  const blockedBudget = !ipBudget.allowed ? ipBudget : !emailBudget.allowed ? emailBudget : null;
  res.setHeader('RateLimit-Limit', String((blockedBudget || ipBudget).limit));
  res.setHeader('RateLimit-Remaining', String((blockedBudget || ipBudget).remaining));

  if (blockedBudget) {
    logAuditedAlert(`auth-rl:register:${ip}`, 60_000, {
      eventType: 'REGISTRATION_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      userEmail: normEmail,
      endpoint: '/api/auth/register-attempt',
      details: {
        limit: blockedBudget.limit,
        retryAfterSeconds: blockedBudget.retryAfterSeconds,
      },
    });
    res.setHeader('Retry-After', String(blockedBudget.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many registration attempts. Please try again in ${Math.ceil(
        blockedBudget.retryAfterSeconds / 60
      )} minute(s).`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: blockedBudget.retryAfterSeconds,
    });
  }

  if (isDisposableEmailDomain(normEmail)) {
    logDisposableEmailBlocked({ req, email: normEmail, endpoint: '/api/auth/register-attempt' });
    return res.status(400).json({
      error: DISPOSABLE_EMAIL_MESSAGE,
      code: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
    });
  }

  const passwordCheck = validateStrongPassword(parsed.data.password, {
    email: normEmail,
    displayName: parsed.data.displayName,
  });
  if (!passwordCheck.valid) {
    return res.status(400).json({
      error: passwordCheck.error || 'Please choose a stronger password.',
      code: 'WEAK_PASSWORD',
    });
  }

  const ban = await findBanRecord(null, normEmail);
  if (ban) {
    const err = new BannedAccountError(ban.reason);
    return res.status(403).json({
      error: err.message,
      code: 'ACCOUNT_BANNED',
      reason: err.reason,
    });
  }

  const tsResult = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    remoteIp: ip,
    expectedAction: 'signup',
  });
  if (!tsResult.ok) {
    logTurnstileFailure({
      req,
      action: 'signup',
      code: tsResult.code,
      endpoint: '/api/auth/register-attempt',
      userEmail: normEmail,
    });
    return res.status(tsResult.status || 403).json({
      error: tsResult.error,
      code: tsResult.code,
    });
  }

  const now = new Date();
  const ipHash = hashAntiAbuseSignal('ip', ip);
  const fpHash = hashAntiAbuseSignal('device', parsed.data.deviceFingerprintHash);
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  let recentSameIpClaims = 0;
  let recentSameDeviceClaims = 0;

  if (ipHash) {
    const [ipRow] = await db
      .select({ cnt: count() })
      .from(trialClaims)
      .where(and(eq(trialClaims.ipHash, ipHash), gte(trialClaims.createdAt, dayAgo)));
    recentSameIpClaims = Number(ipRow?.cnt ?? 0);
  }
  if (fpHash) {
    const [fpRow] = await db
      .select({ cnt: count() })
      .from(trialClaims)
      .where(and(eq(trialClaims.deviceFingerprintHash, fpHash), gte(trialClaims.createdAt, weekAgo)));
    recentSameDeviceClaims = Number(fpRow?.cnt ?? 0);
  }

  const risk = evaluateAbuseRiskScore({
    email: normEmail,
    recentSameIpClaims,
    recentSameDeviceClaims,
    hasDeviceFingerprint: Boolean(fpHash),
  });

  if (risk.riskLevel !== 'low') {
    void logSecurityEvent({
      eventType: 'SIGNUP_SUPPLEMENTARY_RISK_SIGNAL',
      severity: risk.riskLevel === 'high' ? 'warning' : 'info',
      req,
      userEmail: normEmail,
      endpoint: '/api/auth/register-attempt',
      details: {
        riskScore: risk.riskScore,
        riskLevel: risk.riskLevel,
        riskReasons: risk.riskReasons,
        blockedSolelyByDeviceFingerprint: risk.blockedSolelyByDeviceFingerprint,
      },
    });
  }

  // Proof that this registration passed the server-side checks. POST /api/auth/session refuses to
  // create an app account for a new email/password Firebase user without it.
  const registrationTicket = await issueAuthTicket({
    kind: 'register',
    email: normEmail,
    ipAddress: ip,
    riskScore: risk.riskScore,
  });

  res.json({
    allowed: true,
    riskScore: risk.riskScore,
    riskLevel: risk.riskLevel,
    registrationTicket,
  });
});

// 3. Strictly rate-limited password-reset guard (max 3 per 15 min per IP + email)
router.post('/password-reset', async (req, res) => {
  const schema = z.object({
    email: z.string().trim().email().max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const ip = getRateLimitClientIp(req);
  const normEmail = parsed.data.email.toLowerCase();

  const [perTarget, perIp] = await Promise.all([consumeRateLimit({
    bucket: 'password-reset',
    key: `${ip}:${normEmail}`,
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
  }), consumeRateLimit({
    bucket: 'password-reset-ip',
    key: ip,
    maxAttempts: 6,
    windowMs: 15 * 60 * 1000,
  })]);

  const blocked = !perTarget.allowed ? perTarget : !perIp.allowed ? perIp : null;
  res.setHeader('RateLimit-Limit', '3');
  res.setHeader('RateLimit-Remaining', String(perTarget.remaining));

  if (blocked) {
    logAuditedAlert(`auth-rl:pw-reset:${ip}:${normEmail}`, 60_000, {
      eventType: 'AUTH_RATE_LIMIT_EXCEEDED',
      severity: 'alert',
      req,
      userEmail: normEmail,
      endpoint: '/api/auth/password-reset',
      details: { bucket: 'password-reset', limit: blocked.limit, retryAfterSeconds: blocked.retryAfterSeconds },
    });
    res.setHeader('Retry-After', String(blocked.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many password reset requests. Please wait ${Math.ceil(
        blocked.retryAfterSeconds / 60
      )} minute(s) before requesting another reset link.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: blocked.retryAfterSeconds,
    });
  }

  res.json({
    allowed: true,
    remaining: perTarget.remaining,
    message: 'Password reset request permitted.',
  });
});

// 4. Rate-limited email verification resend guard
router.post('/verification-resend', async (req, res) => {
  const ip = getRateLimitClientIp(req);
  const emailHint =
    typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase().slice(0, 200)
      : 'unknown';
  const result = await consumeRateLimit({
    bucket: 'verification-resend',
    key: `${ip}:${emailHint}`,
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
  });
  res.setHeader('RateLimit-Limit', String(result.limit));
  res.setHeader('RateLimit-Remaining', String(result.remaining));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    return res.status(429).json({
      error: `Please wait ${result.retryAfterSeconds}s before requesting another verification email.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
  res.json({ allowed: true, remaining: result.remaining });
});

// 5. Mint HttpOnly / Secure / SameSite server session cookie from verified Firebase ID token
const SESSION_MINT_DEDUPE_MS = 30_000;
const recentSessionMints = new Map<
  string,
  { at: number; promise: ReturnType<typeof createDbSession> }
>();
function pruneRecentSessionMints() {
  const now = Date.now();
  for (const [k, v] of recentSessionMints) {
    if (now - v.at > SESSION_MINT_DEDUPE_MS) recentSessionMints.delete(k);
  }
}

router.post('/session', sessionMintLimiter, async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization Bearer token is required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const accountBudget = await consumeRateLimit({
      bucket: 'auth-session-account',
      key: decoded.uid,
      windowMs: SESSION_MINT_WINDOW_MS,
      maxAttempts: SESSION_MINT_PER_ACCOUNT,
      increment: true,
    });
    if (!accountBudget.allowed) {
      res.setHeader('Retry-After', String(accountBudget.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes before trying again.',
        code: 'RATE_LIMITED',
        retryAfterSeconds: accountBudget.retryAfterSeconds,
      });
    }
    const isPasswordProvider = decoded.firebase?.sign_in_provider === 'password';
    const signInAtMs = (decoded.auth_time || 0) * 1000;
    const ticketEmail = decoded.email || '';
    let consumedTicket: Awaited<ReturnType<typeof consumeAuthTicket>> = null;
    const refuse = (code: 'REGISTRATION_VERIFICATION_REQUIRED' | 'SIGN_IN_VERIFICATION_REQUIRED') => {
      void logSecurityEvent({
        eventType: 'AUTH_TICKET_MISSING_OR_INVALID',
        severity: 'warning',
        req,
        userEmail: ticketEmail || null,
        endpoint: '/api/auth/session',
        details: { code, provider: decoded.firebase?.sign_in_provider || null },
      });
      // Many of these from one network means someone is signing in through Firebase directly.
      recordDirectFirebaseRefusal({ ip: getClientIp(req), emit: monitorEmitter({ req }) });
      return res.status(403).json({
        error:
          code === 'REGISTRATION_VERIFICATION_REQUIRED'
            ? 'Please create your account from the SatlyPrep sign-up form.'
            : 'Please sign in again from the SatlyPrep sign-in form.',
        code,
      });
    };

    // Email/password accounts can only be created after POST /api/auth/register-attempt
    // (rate limits, Turnstile, disposable/ban checks, password policy). A Firebase account created
    // by calling Firebase Auth directly gets no app account.
    if (isPasswordProvider) {
      const [existingAppUser] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.uid, decoded.uid))
        .limit(1);
      if (!existingAppUser) {
        consumedTicket = ticketEmail
          ? await consumeAuthTicket({
              rawTicket: req.body?.authTicket,
              kinds: ['register'],
              email: ticketEmail,
              signInAtMs,
            })
          : null;
        if (!consumedTicket) return refuse('REGISTRATION_VERIFICATION_REQUIRED');
      }
    } else {
      // Google (and anything else) skips /register-attempt, so new accounts from a sign-in method
      // the app doesn't offer, or on throwaway domains, are refused here. Existing accounts keep
      // signing in as before.
      const refusal = await checkNewNonPasswordAccount({
        uid: decoded.uid,
        email: decoded.email,
        provider: decoded.firebase?.sign_in_provider,
      });
      if (refusal) {
        if (refusal.code === 'DISPOSABLE_EMAIL_NOT_ALLOWED') {
          logDisposableEmailBlocked({
            req,
            email: (decoded.email || '').toLowerCase(),
            endpoint: '/api/auth/session',
            provider: decoded.firebase?.sign_in_provider || null,
          });
        } else {
          void logSecurityEvent({
            eventType: 'SIGN_IN_METHOD_REFUSED',
            severity: 'warning',
            req,
            userEmail: decoded.email || null,
            endpoint: '/api/auth/session',
            details: { provider: decoded.firebase?.sign_in_provider || null },
          });
        }
        return res.status(refusal.status).json({ error: refusal.error, code: refusal.code });
      }
    }
    // Risk score is computed by the server at register-attempt, never taken from the client.
    const signupRiskScore = consumedTicket?.riskScore ?? 0;
    await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@users.satly.app`,
      emailVerified: decoded.email_verified === true,
      enforcePasswordEmailVerified: isPasswordProvider,
      displayName: decoded.name || null,
      photoUrl: decoded.picture || null,
      signupRiskScore,
    });

    const dbUser = await getUserWithSubscription(decoded.uid);
    if (!dbUser) {
      return res.status(401).json({ error: 'Unable to initialize user account.' });
    }
    if (dbUser.isBanned) {
      const err = new BannedAccountError(dbUser.banReason);
      return res.status(403).json({
        error: err.message,
        code: 'ACCOUNT_BANNED',
        reason: err.reason,
      });
    }

    if (dbUser.sessionInvalidatedBefore) {
      const invalidatedMs = new Date(dbUser.sessionInvalidatedBefore).getTime();
      const authTimeMs = (decoded.auth_time || 0) * 1000;
      if (authTimeMs > 0 && authTimeMs < invalidatedMs - 1000) {
        clearSessionCookie(res, req);
        return res.status(401).json({
          error: 'Your session was signed out from all devices. Please sign in again.',
          code: 'SESSION_REVOKED',
        });
      }
    }

    // A sign-in that was signed out (logout, revoked device, password change) cannot open a new
    // session with its leftover Firebase token. Signing in again starts a new sign-in.
    if (await isFirebaseSignInEnded(dbUser.id, decoded.auth_time)) {
      clearSessionCookie(res, req);
      clearCsrfCookie(res, req);
      return res.status(401).json({
        error: 'You signed out on this device. Please sign in again.',
        code: 'SESSION_REVOKED',
      });
    }

    // Check if an existing active HttpOnly session cookie already exists for this user
    const cookies = parseCookies(req.headers.cookie);
    const cookieSessionToken = String(cookies[SATLY_SESSION_COOKIE] || '').trim();
    let session: Awaited<ReturnType<typeof findActiveDbSessionByRawToken>> = null;
    if (cookieSessionToken) {
      const candidateSession = await findActiveDbSessionByRawToken(cookieSessionToken);
      if (
        candidateSession &&
        candidateSession.userId === dbUser.id &&
        !(
          dbUser.sessionInvalidatedBefore &&
          new Date(candidateSession.createdAt).getTime() <
            new Date(dbUser.sessionInvalidatedBefore).getTime()
        ) &&
        (dbUser.role !== 'admin' || isAdminSessionBindingValid(candidateSession, req))
      ) {
        session = candidateSession;
      }
    }

    const forceNew = Boolean(req.body?.forceNew);
    const authTimeMs = (decoded.auth_time || 0) * 1000;
    const isFreshSignInEvent =
      session && authTimeMs > 0 && authTimeMs > new Date(session.createdAt).getTime() + 1000;
    const shouldRotateExisting = Boolean(session && (forceNew || isFreshSignInEvent));

    let csrfToken = String(cookies[SATLY_CSRF_COOKIE] || '').trim();
    const userAgent = String(req.headers['user-agent'] || '');
    const requiresEmailOtpOnFreshPasswordSignIn = requiresEmailLoginOtp(decoded, dbUser);
    const signInAuthTime = typeof decoded.auth_time === 'number' ? decoded.auth_time : null;
    // A NEW password sign-in may only open a session with a ticket from POST /login-attempt (or the
    // registration ticket already consumed above for a brand-new account).
    const hasFreshSignInTicket = async () =>
      Boolean(consumedTicket) ||
      Boolean(
        ticketEmail &&
          (await consumeAuthTicket({
            rawTicket: req.body?.authTicket,
            kinds: ['login', 'register'],
            email: ticketEmail,
            signInAtMs,
          }))
      );
    const deviceIdHash = hashDeviceId(ensureDeviceId(req, res));

    if (shouldRotateExisting && session) {
      if (isPasswordProvider && isFreshSignInEvent && !(await hasFreshSignInTicket())) {
        return refuse('SIGN_IN_VERIFICATION_REQUIRED');
      }
      const emailLoginVerified = requiresEmailOtpOnFreshPasswordSignIn ? false : true;
      const rotated = await rotateDbSession({
        oldSessionId: session.id,
        userId: dbUser.id,
        userAgent,
        ipAddress: getClientIp(req),
        twoFactorVerified: !dbUser.twoFactorEnabled,
        emailLoginVerified,
        adminGateVerified: false,
        firebaseAuthTime: signInAuthTime,
        deviceIdHash,
      });
      session = rotated.session;
      setSessionCookie(res, req, rotated.rawToken);
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
      recentSessionMints.delete(`${dbUser.id}|${decoded.iat}|${userAgent}`);
      if (!emailLoginVerified) {
        await issueEmailLoginVerificationCode({
          userId: dbUser.id,
          sessionId: session.id,
          email: dbUser.email,
        }).catch((err) => {
          console.error('Failed to send email login OTP:', err);
        });
      }
    } else if (!session) {
      // Cookie-less reload of a sign-in that already has its own session: reuse it (no new mint).
      const boundCandidates = signInAuthTime
        ? await db
            .select()
            .from(userSessions)
            .where(
              and(
                eq(userSessions.userId, dbUser.id),
                isNull(userSessions.revokedAt),
                gt(userSessions.expiresAt, new Date())
              )
            )
            .orderBy(desc(userSessions.id))
            .limit(20)
        : [];
      const bound = selectBearerBoundSession(boundCandidates, {
        userId: dbUser.id,
        authTime: decoded.auth_time,
        isAdmin: dbUser.role === 'admin',
        bindingOk: (s) => isAdminSessionBindingValid(s, req),
      });
      if (bound) {
        session = bound;
        if (!csrfToken) {
          csrfToken = generateCsrfToken();
          setCsrfCookie(res, req, csrfToken);
        }
      }
    }
    if (!session) {
      const emailLoginVerified = requiresEmailOtpOnFreshPasswordSignIn ? false : true;
      // One sign-in = one session. If the same Firebase ID token (same iat) on the same device
      // already minted a session moments ago (e.g. onAuthStateChanged + explicit sign-in call
      // racing), reuse that mint instead of creating a duplicate.
      const dedupeKey = `${dbUser.id}|${decoded.iat}|${userAgent}`;
      pruneRecentSessionMints();
      let mint = recentSessionMints.get(dedupeKey);
      let mintedFreshNow = false;
      if (!mint) {
        if (isPasswordProvider && !(await hasFreshSignInTicket())) {
          return refuse('SIGN_IN_VERIFICATION_REQUIRED');
        }
        mintedFreshNow = true;
        mint = {
          at: Date.now(),
          promise: createDbSession({
            userId: dbUser.id,
            userAgent,
            ipAddress: getClientIp(req),
            twoFactorVerified: !dbUser.twoFactorEnabled,
            emailLoginVerified,
            adminGateVerified: false,
            firebaseAuthTime: signInAuthTime,
            deviceIdHash,
          }),
        };
        recentSessionMints.set(dedupeKey, mint);
        mint.promise.catch(() => recentSessionMints.delete(dedupeKey));
      }
      const created = await mint.promise;
      const [fresh] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, created.session.id))
        .limit(1);
      session = fresh && !fresh.revokedAt ? fresh : created.session;
      setSessionCookie(res, req, created.rawToken);
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
      if (mintedFreshNow && !session.emailLoginVerified) {
        await issueEmailLoginVerificationCode({
          userId: dbUser.id,
          sessionId: session.id,
          email: dbUser.email,
        }).catch((err) => {
          console.error('Failed to send email login OTP:', err);
        });
      }
    } else {
      // Reusing this device's cookie session for the same sign-in: record which Firebase sign-in
      // it belongs to (sessions created before this column existed have none).
      if (session.firebaseAuthTime == null && signInAuthTime) {
        await db
          .update(userSessions)
          .set({ firebaseAuthTime: signInAuthTime })
          .where(and(eq(userSessions.id, session.id), isNull(userSessions.firebaseAuthTime)));
        session = { ...session, firebaseAuthTime: signInAuthTime };
      }
      if (!csrfToken) {
        csrfToken = generateCsrfToken();
        setCsrfCookie(res, req, csrfToken);
      }
    }

    const emailLoginVerified = session.emailLoginVerified ?? true;
    const requiresEmailLoginVerify = Boolean(dbUser.emailVerified && !emailLoginVerified);
    const twoFactorVerified = dbUser.twoFactorEnabled ? session.twoFactorVerified : true;
    const requiresTwoFactor =
      dbUser.role === 'admin' && dbUser.twoFactorEnabled && !twoFactorVerified;
    const adminGateVerified =
      dbUser.role === 'admin' ? isAdminGateFresh(session) : true;
    const requiresAdminGate = dbUser.role === 'admin' && !adminGateVerified;
    const requiresTwoFactorEnrollment = dbUser.role === 'admin' && !dbUser.twoFactorEnabled;
    const passkeysRegistered =
      dbUser.role === 'admin' && dbUser.twoFactorEnabled ? await countAdminPasskeys(dbUser.id) : 0;

    res.json({
      user: sanitizeAccountUser(dbUser),
      sessionId: session.id,
      csrfToken,
      emailVerified: dbUser.emailVerified,
      security: {
        emailVerified: dbUser.emailVerified,
        emailLoginVerified,
        requiresEmailLoginVerify,
        twoFactorEnabled: dbUser.twoFactorEnabled,
        twoFactorVerified,
        requiresTwoFactor,
        adminGateVerified,
        requiresAdminGate,
        requiresTwoFactorEnrollment,
        passkeysRegistered,
      },
    });
  } catch (error) {
    if (error instanceof BannedAccountError) {
      return res.status(403).json({
        error: error.message,
        code: 'ACCOUNT_BANNED',
        reason: error.reason,
      });
    }
    if (error instanceof EmailAlreadyRegisteredError) {
      return res.status(409).json({ error: error.message, code: error.code });
    }
    console.error('Error in POST /api/auth/session:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
});

// 5b. Verify email sign-in 6-digit verification code (when transactional email is configured)
router.post(
  '/email-login/verify',
  requireAuthAllowUnverified,
  emailLoginVerifyLimiter,
  emailLoginAccountLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const session = req.dbSession;
      if (!session) {
        return res.status(401).json({ error: 'Active sign-in session not found.' });
      }
      if (session.emailLoginVerified) {
        return res.json({ verified: true });
      }

      const schema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter the 6-digit verification code from your email.' });
      }

      const now = new Date();
      const [challenge] = await db
        .select()
        .from(emailLoginChallenges)
        .where(
          and(
            eq(emailLoginChallenges.userId, user.id),
            eq(emailLoginChallenges.sessionId, session.id),
            isNull(emailLoginChallenges.consumedAt),
            gt(emailLoginChallenges.expiresAt, now)
          )
        )
        .orderBy(desc(emailLoginChallenges.id))
        .limit(1);

      if (!challenge) {
        return res.status(400).json({ error: 'Verification code expired. Click Resend Code to get a new one.' });
      }

      // Reserve this guess atomically before checking it. A read-then-write counter let parallel
      // requests all see the same count and together make far more than 5 guesses on one code.
      const [reserved] = await db
        .update(emailLoginChallenges)
        .set({ attempts: sql`${emailLoginChallenges.attempts} + 1` })
        .where(
          and(
            eq(emailLoginChallenges.id, challenge.id),
            isNull(emailLoginChallenges.consumedAt),
            lt(emailLoginChallenges.attempts, EMAIL_LOGIN_MAX_ATTEMPTS_PER_CODE)
          )
        )
        .returning({ attempts: emailLoginChallenges.attempts });
      if (!reserved) {
        return res.status(429).json({
          error: 'Too many incorrect codes. Click Resend Code to generate a fresh verification code.',
        });
      }

      const matches = verifyOtpCodeHash(parsed.data.code, challenge.otpHash);
      if (!matches) {
        return res.status(400).json({ error: 'Invalid verification code. Please try again.' });
      }

      // Consume once: a second parallel request with the same right code finds it already used.
      const [consumed] = await db
        .update(emailLoginChallenges)
        .set({ consumedAt: now })
        .where(and(eq(emailLoginChallenges.id, challenge.id), isNull(emailLoginChallenges.consumedAt)))
        .returning({ id: emailLoginChallenges.id });
      if (!consumed) {
        return res.status(400).json({ error: 'Verification code expired. Click Resend Code to get a new one.' });
      }

      await Promise.all([
        clearRateLimit('auth-email-login-verify', `${getRateLimitClientIp(req)}:${user.id}`),
        clearRateLimit('auth-email-login-verify-account', `user:${user.id}`),
      ]);

      const rotated = await rotateDbSession({
        oldSessionId: session.id,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: session.twoFactorVerified,
        emailLoginVerified: true,
        adminGateVerified: false,
        firebaseAuthTime: currentFirebaseAuthTime(req),
      });
      setSessionCookie(res, req, rotated.rawToken);
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);

      res.json({ verified: true, csrfToken });
    } catch (error) {
      console.error('Error in POST /api/auth/email-login/verify:', error);
      res.status(500).json({ error: 'Failed to verify sign-in code.' });
    }
  }
);

router.post(
  '/email-login/resend',
  requireAuthAllowUnverified,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const session = req.dbSession;
      if (!session) {
        return res.status(401).json({ error: 'Active sign-in session not found.' });
      }
      if (session.emailLoginVerified) {
        return res.json({ sent: true, alreadyVerified: true });
      }
      if (!isEmailConfigured()) {
        return res.status(400).json({ error: 'Email delivery is not configured.' });
      }

      const rl = await consumeRateLimit({
        bucket: 'auth-email-login-resend',
        key: `${getRateLimitClientIp(req)}:${user.id}`,
        maxAttempts: 3,
        windowMs: 10 * 60 * 1000,
      });
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Please wait ${rl.retryAfterSeconds}s before requesting another code.`,
        });
      }

      await issueEmailLoginVerificationCode({
        userId: user.id,
        sessionId: session.id,
        email: user.email,
      });

      res.json({ sent: true });
    } catch (error) {
      console.error('Error in POST /api/auth/email-login/resend:', error);
      res.status(500).json({ error: 'Failed to resend sign-in verification code.' });
    }
  }
);

// 6. Log out current session & clear HttpOnly cookie.
// Also ends the Firebase sign-in behind it, so that sign-in's ID or refresh token cannot call the
// API (Bearer) or open a new session afterwards. The client sends its Bearer token too, which
// covers sessions created before sign-ins were recorded and requests that had no cookie.
router.post('/logout', async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const cookieSessionToken = String(cookies[SATLY_SESSION_COOKIE] || '').trim();
    if (cookieSessionToken) {
      const session = await findActiveDbSessionByRawToken(cookieSessionToken);
      if (session) {
        await signOutDbSession(session.id, session.userId, 'logout');
      }
    }

    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
    if (bearerToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const [appUser] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.uid, decoded.uid))
          .limit(1);
        if (appUser) {
          await endFirebaseSignIns(appUser.id, [decoded.auth_time], 'logout');
          // The same sign-in may also hold a session that this request had no cookie for.
          const bound = await db
            .select({ id: userSessions.id })
            .from(userSessions)
            .where(
              and(
                eq(userSessions.userId, appUser.id),
                eq(userSessions.firebaseAuthTime, decoded.auth_time),
                isNull(userSessions.revokedAt)
              )
            );
          for (const b of bound) await signOutDbSession(b.id, appUser.id, 'logout');
        }
      } catch {
        // An expired or invalid token cannot be used anyway; the cookie part above still ran.
      }
    }

    clearSessionCookie(res, req);
    clearCsrfCookie(res, req);
    res.json({ loggedOut: true });
  } catch (error) {
    console.error('Error in POST /api/auth/logout:', error);
    clearSessionCookie(res, req);
    clearCsrfCookie(res, req);
    res.json({ loggedOut: true });
  }
});

// 7. Log out from ALL devices (revokes all DB sessions + invalidates prior Firebase auth_time tokens)
router.post(
  '/logout-all',
  requireAuth,
  logoutAllLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await revokeAllUserSessions(user.id);
      clearSessionCookie(res, req);
      clearCsrfCookie(res, req);

      // Best-effort Firebase refresh-token revocation (non-blocking if Starter-tier IAM restricts it)
      adminAuth.revokeRefreshTokens(user.uid).catch(() => {});

      res.json({
        loggedOutAll: true,
        message: 'All active sessions on every device have been signed out.',
      });
    } catch (error) {
      console.error('Error in POST /api/auth/logout-all:', error);
      res.status(500).json({ error: 'Failed to revoke sessions across devices.' });
    }
  }
);

// 8. List active device sessions for current user
router.get('/sessions', requireAuthAllowUnverified, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const currentSessionId = req.dbSession?.id ?? null;
    const rows = await listActiveUserSessions(user.id);
    res.json({
      sessions: rows.map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        ipAddress: s.ipAddress || 'Hidden',
        twoFactorVerified: s.twoFactorVerified,
        createdAt: s.createdAt.toISOString(),
        lastSeenAt: s.lastSeenAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: currentSessionId !== null && s.id === currentSessionId,
      })),
    });
  } catch (error) {
    console.error('Error in GET /api/auth/sessions:', error);
    res.status(500).json({ error: 'Failed to load active sessions.' });
  }
});

// 9. Revoke a single active session
router.delete('/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sessionId = Number(req.params.id);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }
    const user = req.dbUser!;
    const ok = await signOutDbSession(sessionId, user.id, 'session_revoked');
    if (!ok) {
      return res.status(404).json({ error: 'Active session not found.' });
    }
    const isCurrent = req.dbSession?.id === sessionId;
    if (isCurrent) {
      clearSessionCookie(res, req);
      clearCsrfCookie(res, req);
    }
    res.json({ revoked: true, isCurrent });
  } catch (error) {
    console.error('Error in DELETE /api/auth/sessions/:id:', error);
    res.status(500).json({ error: 'Failed to revoke session.' });
  }
});

// 9b. After the password is changed in the browser (Firebase updatePassword), sign out every
// OTHER device: their sessions are revoked and their sign-ins ended, so a token or cookie taken
// before the change stops working. This device stays signed in. It only ever signs out the
// caller's own other devices, which "Revoke" on the Security page already allows one by one.
router.post(
  '/password-changed',
  requireAuth,
  logoutAllLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      // Re-entering the current password starts a new Firebase sign-in; keep this device bound to it.
      let currentAuthTime: number | null = req.firebaseUser?.auth_time ?? null;
      if (currentAuthTime === null) {
        const authHeader = req.headers.authorization;
        const bearerToken =
          authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
        if (bearerToken) {
          try {
            const decoded = await adminAuth.verifyIdToken(bearerToken);
            if (decoded.uid === user.uid) currentAuthTime = decoded.auth_time ?? null;
          } catch {
            // Keep the session's own sign-in time.
          }
        }
      }
      const signedOut = await signOutOtherSessionsAfterPasswordChange({
        userId: user.id,
        currentSessionId: req.dbSession?.id ?? null,
        currentAuthTime: currentAuthTime ?? req.dbSession?.firebaseAuthTime ?? null,
      });
      void logSecurityEvent({
        eventType: 'PASSWORD_CHANGED_SESSIONS_ENDED',
        severity: 'info',
        req,
        userId: user.id,
        userEmail: user.email,
        endpoint: '/api/auth/password-changed',
        details: { signedOutSessions: signedOut },
      });
      res.json({ signedOutOtherDevices: signedOut });
    } catch (error) {
      console.error('Error in POST /api/auth/password-changed:', error);
      res.status(500).json({ error: 'Failed to sign out your other devices.' });
    }
  }
);

// 10. Administrator Two-Factor Authentication (TOTP + bcrypt-hashed backup codes)
router.post('/2fa/setup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (user.role !== 'admin') {
      return res.status(403).json({
        error: 'Two-factor authentication setup is reserved for administrator accounts.',
      });
    }
    if (!req.dbSession || !req.twoFactorVerified) {
      return res.status(403).json({
        error: 'A verified administrator session is required before managing two-factor setup.',
        code: 'TWO_FACTOR_REQUIRED',
      });
    }
    // Enrolling an authenticator needs the access code first, so a stolen password alone
    // cannot attach an attacker's authenticator to an admin account.
    if (!req.adminGateVerified) {
      return res.status(403).json({
        error: 'Enter the administrator access code before setting up two-factor authentication.',
        code: 'ADMIN_GATE_REQUIRED',
      });
    }
    if (user.twoFactorEnabled) {
      return res.status(409).json({
        error: 'Two-factor authentication is already enabled on this account. Disable existing 2FA before setting up a new authenticator.',
        code: 'TWO_FACTOR_ALREADY_ENABLED',
      });
    }

    const secret = generateTotpSecret();
    const otpauthUri = buildOtpAuthUri({
      email: user.email,
      secret,
      issuer: 'SatlyPrep',
    });
    const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
      margin: 1,
      width: 220,
      errorCorrectionLevel: 'M',
    });

    await db
      .update(users)
      .set({
        twoFactorPendingSecretEnc: encryptTotpSecret(secret),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    res.json({
      qrDataUrl,
      manualSecret: secret,
      issuer: 'SatlyPrep',
      accountEmail: user.email,
    });
  } catch (error) {
    console.error('Error in POST /api/auth/2fa/setup:', error);
    res.status(500).json({ error: 'Failed to initialize two-factor setup.' });
  }
});

router.post(
  '/2fa/enable',
  requireAuth,
  twoFactorVerifyLimiter,
  twoFactorAccountLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      if (!req.dbSession || !req.twoFactorVerified) {
        return res.status(403).json({
          error: 'A verified administrator session is required to enable two-factor authentication.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }
      if (!req.adminGateVerified) {
        return res.status(403).json({
          error: 'Enter the administrator access code before enabling two-factor authentication.',
          code: 'ADMIN_GATE_REQUIRED',
        });
      }
      if (user.twoFactorEnabled) {
        return res.status(409).json({
          error: 'Two-factor authentication is already enabled on this account.',
          code: 'TWO_FACTOR_ALREADY_ENABLED',
        });
      }
      const schema = z.object({ code: z.string().trim().min(6).max(20) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' });
      }

      if (!user.twoFactorPendingSecretEnc) {
        return res.status(400).json({
          error: 'No pending two-factor setup found. Click Set Up 2FA to generate a new QR code.',
        });
      }

      const secret = decryptTotpSecret(user.twoFactorPendingSecretEnc);
      if (!secret) {
        return res.status(400).json({
          error: 'Pending two-factor setup expired. Please start setup again.',
        });
      }

      if (!verifyTotpCode(secret, parsed.data.code)) {
        return res.status(400).json({ error: 'Invalid 6-digit verification code. Try again.' });
      }

      const { plaintextCodes, hashedCodes } = await generateBackupCodes(8);
      const now = new Date();

      await db
        .update(users)
        .set({
          twoFactorEnabled: true,
          twoFactorSecretEnc: encryptTotpSecret(secret),
          twoFactorPendingSecretEnc: null,
          twoFactorBackupHashesJson: hashedCodes,
          twoFactorEnabledAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, user.id));

      await db
        .update(userSessions)
        .set({ twoFactorVerified: true, lastSeenAt: now })
        .where(and(eq(userSessions.id, req.dbSession.id), eq(userSessions.userId, user.id)));

      // Any other pre-existing sessions must complete TOTP verification now that 2FA is active
      await db
        .update(userSessions)
        .set({ twoFactorVerified: false })
        .where(and(eq(userSessions.userId, user.id), ne(userSessions.id, req.dbSession.id)));

      void logSecurityEvent({
        eventType: 'ADMIN_2FA_ENABLED',
        severity: 'warning',
        req,
        endpoint: 'POST /api/auth/2fa/enable',
      });

      res.json({
        enabled: true,
        backupCodes: plaintextCodes,
      });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/enable:', error);
      res.status(500).json({ error: 'Failed to enable two-factor authentication.' });
    }
  }
);

router.post(
  '/2fa/verify',
  requireAuth,
  twoFactorVerifyLimiter,
  twoFactorAccountLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin' || !user.twoFactorEnabled || !user.twoFactorSecretEnc) {
        return res.status(400).json({ error: 'Two-factor authentication is not enabled on this account.' });
      }
      // Verification must elevate THIS sign-in's own session, never mint a fresh verified one.
      if (!req.dbSession) {
        return res.status(401).json({
          error: 'Active sign-in session not found. Please sign in again.',
          code: 'SESSION_REQUIRED',
        });
      }

      const schema = z.object({ code: z.string().trim().min(6).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter your 6-digit authenticator code or backup code.' });
      }

      const secret = decryptTotpSecret(user.twoFactorSecretEnc);
      if (!secret) {
        await db
          .update(users)
          .set({
            twoFactorEnabled: false,
            twoFactorSecretEnc: null,
            twoFactorBackupHashesJson: [],
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));
        await deleteAllAdminPasskeys(user.id);
        return res.status(400).json({
          error: 'Two-factor authentication was automatically reset due to a server key update. Please sign in again and re-enable 2FA in Account Settings.',
          code: '2FA_KEY_RESET',
        });
      }

      const candidate = parsed.data.code;
      let verified = verifyTotpCode(secret, candidate);
      let usedBackupCode = false;
      let remainingBackupCodesCount = Array.isArray(user.twoFactorBackupHashesJson)
        ? user.twoFactorBackupHashesJson.length
        : 0;

      if (!verified && Array.isArray(user.twoFactorBackupHashesJson)) {
        const backupResult = await verifyAndConsumeBackupCode(
          candidate,
          user.twoFactorBackupHashesJson
        );
        if (backupResult.matched) {
          verified = true;
          usedBackupCode = true;
          remainingBackupCodesCount = backupResult.remainingHashes.length;
          await db
            .update(users)
            .set({
              twoFactorBackupHashesJson: backupResult.remainingHashes,
              updatedAt: new Date(),
            })
            .where(eq(users.id, user.id));
        }
      }

      if (!verified) {
        return res.status(400).json({
          error: 'Invalid verification or recovery code.',
        });
      }

      await Promise.all([
        clearRateLimit('auth-2fa-verify', `${getRateLimitClientIp(req)}:${user.id}`),
        clearRateLimit('auth-2fa-verify-account', `user:${user.id}`),
      ]);

      const rotated = await rotateDbSession({
        oldSessionId: req.dbSession.id,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: true,
        emailLoginVerified: req.dbSession.emailLoginVerified,
        adminGateVerified: false,
        firebaseAuthTime: currentFirebaseAuthTime(req),
      });
      setSessionCookie(res, req, rotated.rawToken);
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);

      res.json({
        verified: true,
        usedBackupCode,
        remainingBackupCodesCount,
        csrfToken,
      });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/verify:', error);
      res.status(500).json({ error: 'Failed to verify two-factor code.' });
    }
  }
);

router.post(
  '/2fa/disable',
  requireAuth,
  twoFactorVerifyLimiter,
  twoFactorAccountLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      if (!user.twoFactorEnabled || !user.twoFactorSecretEnc) {
        return res.status(400).json({ error: 'Two-factor authentication is not currently enabled.' });
      }
      if (!req.dbSession || !req.twoFactorVerified) {
        return res.status(403).json({
          error: 'Verify your current session with 2FA before disabling two-factor authentication.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }

      const schema = z.object({ code: z.string().trim().min(6).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Confirm with a current 6-digit authenticator code or backup code.' });
      }

      const secret = decryptTotpSecret(user.twoFactorSecretEnc);
      if (!secret) {
        return res.status(500).json({ error: 'Unable to validate stored 2FA secret.' });
      }

      let valid = verifyTotpCode(secret, parsed.data.code);
      if (!valid && Array.isArray(user.twoFactorBackupHashesJson)) {
        const bkp = await verifyAndConsumeBackupCode(
          parsed.data.code,
          user.twoFactorBackupHashesJson
        );
        valid = bkp.matched;
      }
      if (!valid) {
        return res.status(400).json({ error: 'Invalid 2FA verification code.' });
      }

      await db
        .update(users)
        .set({
          twoFactorEnabled: false,
          twoFactorSecretEnc: null,
          twoFactorPendingSecretEnc: null,
          twoFactorBackupHashesJson: [],
          twoFactorEnabledAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));
      // Passkeys only stand in for the authenticator code, so they go with it.
      await deleteAllAdminPasskeys(user.id);

      void logSecurityEvent({
        eventType: 'ADMIN_2FA_DISABLED',
        severity: 'alert',
        req,
        endpoint: 'POST /api/auth/2fa/disable',
      });

      res.json({ disabled: true });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/disable:', error);
      res.status(500).json({ error: 'Failed to disable two-factor authentication.' });
    }
  }
);

router.post(
  '/2fa/backup-codes/regenerate',
  requireAuth,
  twoFactorVerifyLimiter,
  twoFactorAccountLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin' || !user.twoFactorEnabled || !user.twoFactorSecretEnc) {
        return res.status(400).json({ error: 'Enable two-factor authentication first.' });
      }
      if (!req.dbSession || !req.twoFactorVerified) {
        return res.status(403).json({
          error: 'Verify your current session with 2FA before regenerating backup codes.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }

      const schema = z.object({ code: z.string().trim().min(6).max(20) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a current 6-digit authenticator code.' });
      }

      const secret = decryptTotpSecret(user.twoFactorSecretEnc);
      if (!secret || !verifyTotpCode(secret, parsed.data.code)) {
        return res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
      }

      const { plaintextCodes, hashedCodes } = await generateBackupCodes(8);
      await db
        .update(users)
        .set({
          twoFactorBackupHashesJson: hashedCodes,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      void logSecurityEvent({
        eventType: 'ADMIN_2FA_BACKUP_CODES_REGENERATED',
        severity: 'warning',
        req,
        endpoint: 'POST /api/auth/2fa/backup-codes/regenerate',
      });

      res.json({ backupCodes: plaintextCodes });
    } catch (error) {
      console.error('Error in POST /api/auth/2fa/backup-codes/regenerate:', error);
      res.status(500).json({ error: 'Failed to regenerate backup codes.' });
    }
  }
);

// 11. Administrator Session Access Gate & SMS-verified Code Rotation
router.post(
  '/admin-gate/verify',
  requireAuth,
  adminGateVerifyLimiter,
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator privileges required.' });
      }
      // The unlock is bound to the caller's own session (same user, same sign-in); without one
      // there is nothing to elevate, so never mint a new gate-verified session here.
      if (!req.dbSession || req.dbSession.userId !== user.id) {
        return res.status(401).json({
          error: 'Active sign-in session not found. Please sign in again.',
          code: 'SESSION_REQUIRED',
        });
      }
      await ensureSeeded();
      if (user.twoFactorEnabled && (!req.dbSession || !req.twoFactorVerified)) {
        return res.status(403).json({
          error: 'Verify two-factor authentication before entering the administrator access code.',
          code: 'TWO_FACTOR_REQUIRED',
        });
      }

      // Strict per-user lockout: 5 wrong codes → 15 minutes locked (persisted in security logs,
      // so it survives restarts and can't be reset by switching IP address).
      const lockout = await getAdminGateLockout(user.id);
      if (lockout.locked) {
        res.setHeader('Retry-After', String(lockout.retryAfterSeconds));
        return res.status(429).json({
          error: `Too many incorrect access codes. Administrator access is locked for ${Math.ceil(
            lockout.retryAfterSeconds / 60
          )} more minute(s).`,
          code: 'ADMIN_GATE_LOCKED',
          retryAfterSeconds: lockout.retryAfterSeconds,
        });
      }

      const schema = z.object({ code: z.string().trim().min(4).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter the administrator access code.' });
      }

      const [gateRow] = await db.select().from(adminGateSettings).limit(1);
      // Fail closed: no code configured, or still the old public default code.
      if (!gateRow || isLegacyDefaultGateHash(gateRow.codeHash)) {
        return res.status(503).json({
          error:
            'The administrator access code has not been securely configured. Ask the site operator to set ADMIN_ACCESS_CODE and restart the server.',
          code: 'ADMIN_GATE_NOT_CONFIGURED',
        });
      }

      const matched = await bcrypt.compare(parsed.data.code, gateRow.codeHash);
      if (!matched) {
        await logSecurityEvent({
          eventType: 'ADMIN_GATE_FAILED',
          severity: 'warning',
          req,
          endpoint: 'POST /api/auth/admin-gate/verify',
          details: { failureNumber: lockout.failures + 1 },
        });
        const remaining = ADMIN_GATE_MAX_FAILURES - (lockout.failures + 1);
        if (remaining <= 0) {
          await logSecurityEvent({
            eventType: 'ADMIN_GATE_LOCKOUT',
            severity: 'alert',
            req,
            endpoint: 'POST /api/auth/admin-gate/verify',
            details: { lockoutMinutes: ADMIN_GATE_LOCKOUT_MS / 60_000 },
          });
          return res.status(429).json({
            error: 'Too many incorrect access codes. Administrator access is locked for 15 minutes.',
            code: 'ADMIN_GATE_LOCKED',
            retryAfterSeconds: ADMIN_GATE_LOCKOUT_MS / 1000,
          });
        }
        return res.status(400).json({
          error: `Invalid administrator access code. ${remaining} attempt${
            remaining === 1 ? '' : 's'
          } left before a 15-minute lockout.`,
        });
      }

      await clearRateLimit('auth-admin-gate-verify', `user:${user.id}`);

      // Rotate the session token and bind the elevated admin-gate unlock strictly to THIS session.
      // Any captured pre-unlock session token is immediately revoked.
      const rotated = await rotateDbSession({
        oldSessionId: req.dbSession.id,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: user.twoFactorEnabled ? Boolean(req.dbSession.twoFactorVerified) : true,
        emailLoginVerified: req.dbSession.emailLoginVerified,
        adminGateVerified: true,
        firebaseAuthTime: currentFirebaseAuthTime(req),
      });
      setSessionCookie(res, req, rotated.rawToken);
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);

      await logSecurityEvent({
        eventType: 'ADMIN_GATE_UNLOCKED',
        severity: 'info',
        req,
        endpoint: 'POST /api/auth/admin-gate/verify',
      });

      res.json({
        verified: true,
        csrfToken,
        security: {
          emailVerified: Boolean(user.emailVerified),
          twoFactorEnabled: user.twoFactorEnabled,
          twoFactorVerified: user.twoFactorEnabled ? Boolean(rotated.session.twoFactorVerified) : true,
          requiresTwoFactor: false,
          adminGateVerified: true,
          requiresAdminGate: false,
          backupCodesRemaining: Array.isArray(user.twoFactorBackupHashesJson)
            ? user.twoFactorBackupHashesJson.length
            : 0,
        },
      });
    } catch (error) {
      console.error('Error in POST /api/auth/admin-gate/verify:', error);
      res.status(500).json({ error: 'Failed to verify administrator access code.' });
    }
  }
);

router.post('/admin-gate/lock', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    await db
      .update(userSessions)
      .set({ adminGateVerified: false, adminGateVerifiedAt: null })
      .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));

    let csrfToken: string | undefined;
    if (req.dbSession) {
      const rotated = await rotateDbSession({
        oldSessionId: req.dbSession.id,
        userId: user.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ipAddress: getClientIp(req),
        twoFactorVerified: user.twoFactorEnabled ? Boolean(req.dbSession.twoFactorVerified) : true,
        emailLoginVerified: req.dbSession.emailLoginVerified,
        adminGateVerified: false,
        firebaseAuthTime: currentFirebaseAuthTime(req),
      });
      setSessionCookie(res, req, rotated.rawToken);
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, req, csrfToken);
    }

    res.json({ locked: true, ...(csrfToken ? { csrfToken } : {}) });
  } catch (error) {
    console.error('Error in POST /api/auth/admin-gate/lock:', error);
    res.status(500).json({ error: 'Failed to lock administrator session.' });
  }
});

router.get('/admin-gate/status', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [gateRow] = await db.select().from(adminGateSettings).limit(1);
    res.json({
      updatedAt: gateRow?.updatedAt?.toISOString() ?? null,
      updatedByEmail: gateRow?.updatedByEmail ?? null,
    });
  } catch (error) {
    console.error('Error in GET /api/auth/admin-gate/status:', error);
    res.status(500).json({ error: 'Failed to load administrator gate status.' });
  }
});

router.post(
  '/admin-gate/change-code',
  requireAuth,
  requireAdmin,
  adminGateVerifyLimiter,
  requireAdmin2faForSensitive('change the administrator access code'),
  async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = req.dbUser!;
      const schema = z.object({
        currentCode: z.string().trim().min(4).max(64),
        newCode: z
          .string()
          .trim()
          .refine((v) => validateAdminAccessCode(v).ok, {
            message:
              'New administrator access code must be 8–64 characters (letters, numbers or symbols, no spaces) and not digits only.',
          }),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid code change payload.',
        });
      }

      const { currentCode, newCode } = parsed.data;

      const [gateRow] = await db.select().from(adminGateSettings).limit(1);
      if (!gateRow || isLegacyDefaultGateHash(gateRow.codeHash)) {
        return res.status(503).json({
          error: 'The administrator access code has not been securely configured.',
          code: 'ADMIN_GATE_NOT_CONFIGURED',
        });
      }

      const currentMatches = await bcrypt.compare(currentCode, gateRow.codeHash);
      if (!currentMatches) {
        return res.status(400).json({ error: 'Current administrator access code is incorrect.' });
      }

      if (currentCode === newCode) {
        return res.status(400).json({ error: 'New code must differ from the current code.' });
      }

      const now = new Date();
      const newHash = await bcrypt.hash(newCode, 12);

      await db.transaction(async (tx) => {
        await tx
          .update(adminGateSettings)
          .set({
            codeHash: newHash,
            updatedByUserId: user.id,
            updatedByEmail: user.email,
            updatedAt: now,
          })
          .where(eq(adminGateSettings.id, gateRow.id));

        // Require all other admin sessions to re-verify using the new access code
        await tx
          .update(userSessions)
          .set({ adminGateVerified: false, adminGateVerifiedAt: null })
          .where(ne(userSessions.userId, user.id));
      });

      await logSecurityEvent({
        eventType: 'ADMIN_GATE_CODE_CHANGED',
        severity: 'alert',
        req,
        endpoint: 'POST /api/auth/admin-gate/change-code',
      });

      res.json({
        changed: true,
        updatedAt: now.toISOString(),
      });
    } catch (error) {
      console.error('Error in POST /api/auth/admin-gate/change-code:', error);
      res.status(500).json({ error: 'Failed to update administrator access code.' });
    }
  }
);

export default router;
