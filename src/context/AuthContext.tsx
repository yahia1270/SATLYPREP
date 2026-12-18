import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { validateStrongPassword } from '../lib/passwordPolicy.ts';
import { getDeviceFingerprintHash } from '../lib/deviceFingerprint.ts';
import {
  DEFAULT_MONTHLY_PRICE_EGP,
  normalizeMonthlyPriceEgp,
} from '../lib/subscriptionPlans.ts';
import {
  PENDING_REFERRAL_STORAGE_KEY,
  isValidReferralCodeFormat,
  normalizeReferralCode,
} from '../lib/referrals.ts';
import type { SessionPolicyDTO } from '../lib/newsTypes.ts';
import { type HideableTabId, sanitizeHiddenTabs } from '../lib/uiSettings.ts';
import type { ActivePromoDTO } from '../lib/promoTypes.ts';
import {
  LEGAL_DOCUMENTS_VERSION,
  PENDING_LEGAL_ACCEPT_KEY,
  type LegalStatus,
} from '../lib/legal.ts';

export type AuthModalMode = 'signin' | 'signup' | 'reset';

export interface SecurityConfig {
  turnstileEnabled: boolean;
  turnstileSiteKey: string;
}

export interface AccountProfile {
  id: number;
  uid: string;
  memberNumber: number | null;
  email: string;
  emailVerified?: boolean;
  displayName: string;
  usernameUpdatedAt: string | null;
  photoUrl: string | null;
  role: 'student' | 'admin';
  trialUsed: boolean;
  trialStartedAt?: string | null;
  trialExpiresAt?: string | null;
  trialEligible?: boolean;
  trialIneligibleReason?: string | null;
  targetScore: number;
  previousScore: number | null;
  gradeLevel: string | null;
  focusSection: 'balanced' | 'reading-writing' | 'math' | null;
  weeklyStudyHours: number | null;
  studyGoal: string;
  dailyQuestionGoal: number;
  examDate: string | null;
  onboardingCompleted: boolean;
  onboardingCompletedAt: string | null;
  createdAt?: string;
}

export interface SecurityStatus {
  emailVerified: boolean;
  emailLoginVerified?: boolean;
  requiresEmailLoginVerify?: boolean;
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
  requiresTwoFactor: boolean;
  adminGateVerified: boolean;
  requiresAdminGate: boolean;
  backupCodesRemaining: number;
}

export interface AccountSubscription {
  plan: 'free' | 'premium';
  planId?: string;
  billingType?: 'one_time' | 'recurring';
  status: string;
  provider: string;
  autoRenew?: boolean;
  startsAt?: string | null;
  expiresAt?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  cancelledAt?: string | null;
  gracePeriodEndsAt?: string | null;
  inGracePeriod?: boolean;
}

export interface DailyUsage {
  dailyQuestionAttempts: number;
  dailyQuestionLimit: number;
  dailyRushSessions: number;
  dailyRushLimit: number;
  bookmarkCount: number;
  bookmarkLimit: number;
}

export interface UpgradePromptState {
  message: string;
  code: string;
}

export function isUpgradeRequiredError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === 'FREE_LIMIT_REACHED' || code === 'PREMIUM_REQUIRED';
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/too-many-requests':
      return 'Too many attempts from this device. Please wait a few minutes and try again.';
    case 'auth/weak-password':
      return 'Password does not meet security requirements. Use 12+ characters with uppercase, lowercase, numbers, and symbols.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Allow popups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact satlysupport@gmail.com.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in your Firebase project console. Please open your Firebase Console > Authentication > Sign-in method and enable Email/Password, or use "Continue with Google".';
    case 'auth/unauthorized-domain':
      return 'This website address is not authorized for sign-in in your Firebase console. Please add this domain in Firebase Console > Authentication > Settings > Authorized domains.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists using a different sign-in method. Try signing in another way.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign in again and retry.';
    case 'auth/internal-error':
      return 'Firebase Authentication internal error (auth/internal-error). Please verify in your Firebase Console (Authentication > Sign-in method) that Google and Email/Password providers are enabled and this domain is added to Authorized domains.';
    default:
      // Strip Firebase's technical prefix, e.g. "Firebase: Error (auth/xyz)."
      return err instanceof Error && err.message && !/^Firebase: /i.test(err.message)
        ? err.message
        : 'Authentication failed. Please try again.';
  }
}

export type PaddlePublicConfig =
  | { enabled: false }
  | {
      enabled: true;
      environment: 'sandbox' | 'production';
      clientToken: string;
      monthlyPriceUsd: number;
      currency: string;
      /** 'subscription': USD checkout sells auto-renewing plans priced from Paddle's catalog. */
      mode: 'subscription' | 'one_time';
      subscriptionPlans: PaddleSubscriptionPlan[];
    };

export interface PaddleSubscriptionPlan {
  key: string;
  months: number;
  amountCents: number;
  currency: string;
  trialDays: number;
}

function parsePaddleSubscriptionPlans(raw: unknown): PaddleSubscriptionPlan[] {
  if (!Array.isArray(raw)) return [];
  const plans: PaddleSubscriptionPlan[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (
      typeof r.key !== 'string' ||
      !/^(1m|3m|6m|12m)$/.test(r.key) ||
      typeof r.months !== 'number' ||
      !(r.months > 0) ||
      typeof r.amountCents !== 'number' ||
      !(r.amountCents > 0)
    ) {
      continue;
    }
    plans.push({
      key: r.key,
      months: r.months,
      amountCents: r.amountCents,
      currency: typeof r.currency === 'string' ? r.currency : 'USD',
      trialDays: typeof r.trialDays === 'number' && r.trialDays > 0 ? r.trialDays : 0,
    });
  }
  return plans;
}

function parsePaddlePublicConfig(raw: unknown): PaddlePublicConfig {
  if (!raw || typeof raw !== 'object') return { enabled: false };
  const r = raw as Record<string, unknown>;
  if (
    r.enabled !== true ||
    (r.environment !== 'sandbox' && r.environment !== 'production') ||
    typeof r.clientToken !== 'string' ||
    !r.clientToken ||
    typeof r.monthlyPriceUsd !== 'number' ||
    !(r.monthlyPriceUsd > 0)
  ) {
    return { enabled: false };
  }
  const subscriptionPlans = parsePaddleSubscriptionPlans(r.subscriptionPlans);
  const mode = r.mode === 'subscription' ? 'subscription' : 'one_time';
  if (mode === 'subscription' && subscriptionPlans.length === 0) return { enabled: false };
  return {
    enabled: true,
    environment: r.environment,
    clientToken: r.clientToken,
    monthlyPriceUsd: r.monthlyPriceUsd,
    currency: typeof r.currency === 'string' ? r.currency : 'USD',
    mode,
    subscriptionPlans,
  };
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: AccountProfile | null;
  securityStatus: SecurityStatus;
  securityConfig: SecurityConfig;
  subscription: AccountSubscription | null;
  isPremium: boolean;
  inGracePeriod: boolean;
  usage: DailyUsage | null;
  paymobConfigured: boolean;
  recurringConfigured: boolean;
  monthlyPriceEgp: number;
  /** Paddle USD card checkout for students outside Egypt; { enabled: false } when not set up. */
  paddle: PaddlePublicConfig;
  pendingReferralCode: string | null;
  loading: boolean;
  /**
   * True once Firebase has said whether someone is signed in (firebaseUser is then known), which
   * can be well before `loading` ends for a signed-in student whose account is still loading.
   */
  authResolved: boolean;
  authError: string | null;
  upgradePrompt: UpgradePromptState | null;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  trialModalOpen: boolean;
  openTrialModal: (onActivated?: () => void | Promise<void>) => void;
  closeTrialModal: () => void;
  notifyTrialActivated: () => Promise<void>;
  openUpgradePrompt: (message?: string) => void;
  dismissUpgradePrompt: () => void;
  clearPendingReferralCode: () => void;
  signInWithGoogle: () => Promise<void>;
  emailSignIn: (email: string, password: string, turnstileToken?: string | null) => Promise<void>;
  emailSignUp: (params: {
    displayName: string;
    email: string;
    password: string;
    turnstileToken?: string | null;
  }) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  verifyEmailLoginCode: (code: string) => Promise<void>;
  resendEmailLoginCode: () => Promise<void>;
  verifyAdminTwoFactor: (code: string) => Promise<{
    usedBackupCode: boolean;
    remainingBackupCodesCount: number;
  }>;
  verifyAdminGate: (code: string) => Promise<void>;
  lockAdminSession: () => Promise<void>;
  sessionPolicy: SessionPolicyDTO;
  sessionTimeoutWarningSeconds: number | null;
  sessionTimedOutNotice: string | null;
  extendActiveSession: () => Promise<void>;
  dismissSessionTimedOutNotice: () => void;
  signOut: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** Terms & Privacy acceptance status for the signed-in user (null when signed out). */
  legalStatus: LegalStatus | null;
  acceptLegal: () => Promise<void>;
  hiddenTabs: HideableTabId[];
  refreshUiSettings: () => Promise<void>;
  activePromo: ActivePromoDTO | null;
  refreshActivePromo: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  refreshPricing: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const DEFAULT_SESSION_POLICY: SessionPolicyDTO = {
  studentIdleTimeoutMinutes: 30,
  adminIdleTimeoutMinutes: 15,
  idleWarningSeconds: 60,
};

const DEFAULT_SECURITY_STATUS: SecurityStatus = {
  emailVerified: true,
  emailLoginVerified: true,
  requiresEmailLoginVerify: false,
  twoFactorEnabled: false,
  twoFactorVerified: true,
  requiresTwoFactor: false,
  adminGateVerified: true,
  requiresAdminGate: false,
  backupCodesRemaining: 0,
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Identical GET requests fired by several components on the same page load (or by an effect that
 * re-runs) share one network request. Responses are reused for a short window only, and any
 * non-GET request clears the cache so mutations are never followed by stale reads.
 */
const GET_DEDUPE_WINDOW_MS = 4000;
const recentGetCache = new Map<string, { promise: Promise<unknown>; at: number; pending: boolean }>();

/**
 * Last good response per user+URL, kept for the whole browser session. Pages read it with
 * peekStaleGet() to paint instantly when you navigate back, then refresh in the background
 * (stale-while-revalidate). It is keyed by user id, so accounts never see each other's data.
 */
const staleGetCache = new Map<string, unknown>();
const STALE_CACHE_MAX_ENTRIES = 60;

export function peekStaleGet<T>(url: string): T | null {
  const key = `${auth.currentUser?.uid ?? 'anon'}|${url}`;
  return staleGetCache.has(key) ? (structuredClone(staleGetCache.get(key)) as T) : null;
}

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const raw = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus>(DEFAULT_SECURITY_STATUS);
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig>(() => {
    const envSiteKey =
      typeof import.meta !== 'undefined' &&
      typeof (import.meta as { env?: Record<string, string | undefined> }).env
        ?.VITE_TURNSTILE_SITE_KEY === 'string'
        ? (
            import.meta as { env?: Record<string, string | undefined> }
          ).env!.VITE_TURNSTILE_SITE_KEY!.trim()
        : '';
    return {
      turnstileEnabled: Boolean(envSiteKey),
      turnstileSiteKey: envSiteKey,
    };
  });
  const [subscription, setSubscription] = useState<AccountSubscription | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [inGracePeriod, setInGracePeriod] = useState(false);
  const [usage, setUsage] = useState<DailyUsage | null>(null);
  const [legalStatus, setLegalStatus] = useState<LegalStatus | null>(null);
  const [paymobConfigured, setPaymobConfigured] = useState(false);
  const [recurringConfigured, setRecurringConfigured] = useState(false);
  const [monthlyPriceEgp, setMonthlyPriceEgp] = useState<number>(DEFAULT_MONTHLY_PRICE_EGP);
  const [paddle, setPaddle] = useState<PaddlePublicConfig>({ enabled: false });
  const [pendingReferralCode, setPendingReferralCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = normalizeReferralCode(params.get('ref'));
      if (fromUrl && isValidReferralCodeFormat(fromUrl)) {
        window.localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, fromUrl);
        params.delete('ref');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return fromUrl;
      }
      const stored = normalizeReferralCode(
        window.localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY)
      );
      return stored && isValidReferralCodeFormat(stored) ? stored : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [authResolved, setAuthResolved] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<UpgradePromptState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [trialModalOpen, setTrialModalOpen] = useState(false);
  const trialActivatedCallbackRef = useRef<(() => void | Promise<void>) | null>(null);
  const [sessionPolicy, setSessionPolicy] = useState<SessionPolicyDTO>(DEFAULT_SESSION_POLICY);
  const [hiddenTabs, setHiddenTabs] = useState<HideableTabId[]>([]);
  const [activePromo, setActivePromo] = useState<ActivePromoDTO | null>(null);
  const [sessionTimeoutWarningSeconds, setSessionTimeoutWarningSeconds] = useState<number | null>(
    null
  );
  const [sessionTimedOutNotice, setSessionTimedOutNotice] = useState<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const sessionMintedUidRef = useRef<string | null>(null);
  const csrfTokenRef = useRef<string | null>(null);
  const suppressAutoMintRef = useRef<boolean>(false);

  const getActiveCsrfToken = useCallback((): string | null => {
    return readCookieValue('satly_csrf') || csrfTokenRef.current;
  }, []);

  /** Asks the server for the CSRF token cookie (it issues one if missing) and remembers it. */
  const fetchCsrfToken = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/csrf', {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data?.csrfToken === 'string' && data.csrfToken) {
        csrfTokenRef.current = data.csrfToken;
        return data.csrfToken;
      }
    } catch {
      // Network error: the caller's request fails as before.
    }
    return null;
  }, []);

  /** Headers for the few raw fetch() calls that do not go through apiFetch. */
  const csrfHeaders = useCallback((): Record<string, string> => {
    const token = getActiveCsrfToken();
    return token ? { 'X-CSRF-Token': token } : {};
  }, [getActiveCsrfToken]);

  const openAuthModal = useCallback((mode: AuthModalMode = 'signin') => {
    setSessionTimedOutNotice(null);
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const openTrialModal = useCallback((onActivated?: () => void | Promise<void>) => {
    trialActivatedCallbackRef.current = onActivated || null;
    setTrialModalOpen(true);
  }, []);

  const closeTrialModal = useCallback(() => {
    setTrialModalOpen(false);
    trialActivatedCallbackRef.current = null;
  }, []);

  const notifyTrialActivated = useCallback(async () => {
    const cb = trialActivatedCallbackRef.current;
    trialActivatedCallbackRef.current = null;
    if (cb) {
      await Promise.resolve(cb()).catch(() => {});
    }
  }, []);

  const dismissSessionTimedOutNotice = useCallback(() => {
    setSessionTimedOutNotice(null);
  }, []);

  const refreshActivePromo = useCallback(async () => {
    try {
      const res = await fetch('/api/account/active-promo', { credentials: 'include' });
      if (!res.ok) {
        setActivePromo(null);
        return;
      }
      const data = (await res.json()) as { promo?: ActivePromoDTO | null };
      setActivePromo(data.promo ?? null);
    } catch {
      setActivePromo(null);
    }
  }, []);

  const clearSignedInState = useCallback(() => {
    sessionMintedUidRef.current = null;
    csrfTokenRef.current = null;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('satly_session_token');
      } catch {
        // Ignore storage errors
      }
    }
    setProfile(null);
    setLegalStatus(null);
    setSecurityStatus(DEFAULT_SECURITY_STATUS);
    setSessionPolicy(DEFAULT_SESSION_POLICY);
    setSubscription(null);
    setIsPremium(false);
    setInGracePeriod(false);
    setUsage(null);
    void refreshActivePromo();
  }, [refreshActivePromo]);

  const clearPendingReferralCode = useCallback(() => {
    setPendingReferralCode(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const refreshPricing = useCallback(async () => {
    try {
      const res = await fetch('/api/account/pricing', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        monthlyPriceEgp?: number;
        paymobConfigured?: boolean;
        recurringConfigured?: boolean;
        paddle?: unknown;
      };
      if (data.monthlyPriceEgp !== undefined) {
        setMonthlyPriceEgp(normalizeMonthlyPriceEgp(data.monthlyPriceEgp));
      }
      setPaddle(parsePaddlePublicConfig(data.paddle));
      if (typeof data.paymobConfigured === 'boolean') {
        setPaymobConfigured(data.paymobConfigured);
      }
      if (typeof data.recurringConfigured === 'boolean') {
        setRecurringConfigured(data.recurringConfigured);
      }
    } catch {
      // Non-blocking fallback to default pricing
    }
  }, []);

  const refreshUiSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/account/ui-settings', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as { hiddenTabs?: unknown };
      setHiddenTabs(sanitizeHiddenTabs(data.hiddenTabs));
    } catch {
      // Non-blocking fallback to default visible tabs
    }
  }, []);

  const refreshSecurityConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/security-config', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as Partial<SecurityConfig>;
      setSecurityConfig({
        turnstileEnabled: Boolean(data.turnstileEnabled),
        turnstileSiteKey: typeof data.turnstileSiteKey === 'string' ? data.turnstileSiteKey : '',
      });
    } catch {
      // Non-blocking fallback to build-time site key
    }
  }, []);

  const openUpgradePrompt = useCallback((message?: string) => {
    setUpgradePrompt({
      message:
        message ||
        'Upgrade to SatlyPrep Pro to unlock full step-by-step explanations and unlimited SAT practice.',
      code: 'PREMIUM_REQUIRED',
    });
  }, []);

  const dismissUpgradePrompt = useCallback(() => {
    setUpgradePrompt(null);
  }, []);

  const apiFetchRaw = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const currentUser = auth.currentUser;
      const method = (options.method || 'GET').toUpperCase();
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
        const csrfToken = getActiveCsrfToken();
        if (csrfToken && !headers.has('X-CSRF-Token')) {
          headers.set('X-CSRF-Token', csrfToken);
        }
      }
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      let res = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
      let data = await res.json().catch(() => ({}));
      if (
        res.status === 403 &&
        data?.code === 'CSRF_FAILED' &&
        method !== 'GET' &&
        method !== 'HEAD' &&
        method !== 'OPTIONS'
      ) {
        // The CSRF token cookie can be missing (cleared, or from an older session): fetch a
        // fresh one and try once more.
        const fresh = await fetchCsrfToken();
        if (fresh) {
          headers.set('X-CSRF-Token', fresh);
          res = await fetch(url, { ...options, headers, credentials: 'include' });
          data = await res.json().catch(() => ({}));
        }
      }
      if (typeof data?.csrfToken === 'string' && data.csrfToken) {
        csrfTokenRef.current = data.csrfToken;
      }
      if (!res.ok) {
        const message = data.error || `Request failed (${res.status})`;
        if (data.code === 'FREE_LIMIT_REACHED' || data.code === 'PREMIUM_REQUIRED') {
          setUpgradePrompt({ message, code: data.code });
        }
        if (data.code === 'EMAIL_NOT_VERIFIED' && typeof window !== 'undefined') {
          // Trial / Premium checkout need a verified email: ask App to open the verify dialog.
          window.dispatchEvent(new CustomEvent('satly:verify-email-required'));
        }
        if (data.code === 'SESSION_REVOKED') {
          fbSignOut(auth).catch(() => {});
          setFirebaseUser(null);
          clearSignedInState();
          setSessionTimeoutWarningSeconds(null);
          setSessionTimedOutNotice(
            message || 'Your session has been signed out or expired. Please sign in again.'
          );
          setAuthError(message);
        }
        const err = new Error(message) as Error & {
          status?: number;
          code?: string;
        };
        err.status = res.status;
        err.code = data.code;
        throw err;
      }
      return data as T;
    },
    [clearSignedInState, fetchCsrfToken, getActiveCsrfToken]
  );

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const method = (options.method || 'GET').toUpperCase();
      const isPlainGet = method === 'GET' && !options.body;
      if (!isPlainGet) {
        // Any mutation may change server state: drop cached GET responses.
        recentGetCache.clear();
      } else {
        const cacheKey = `${auth.currentUser?.uid ?? 'anon'}|${url}`;
        const hit = recentGetCache.get(cacheKey);
        if (hit && (hit.pending || Date.now() - hit.at < GET_DEDUPE_WINDOW_MS)) {
          return hit.promise.then((data) => structuredClone(data) as T);
        }
        const entry: { promise: Promise<unknown>; at: number; pending: boolean } = {
          promise: Promise.resolve(),
          at: Date.now(),
          pending: true,
        };
        entry.promise = apiFetchRaw<T>(url, options).then(
          (data) => {
            entry.pending = false;
            entry.at = Date.now();
            if (staleGetCache.size >= STALE_CACHE_MAX_ENTRIES && !staleGetCache.has(cacheKey)) {
              const oldest = staleGetCache.keys().next().value;
              if (oldest !== undefined) staleGetCache.delete(oldest);
            }
            staleGetCache.set(cacheKey, data);
            return data;
          },
          (err) => {
            recentGetCache.delete(cacheKey);
            throw err;
          }
        );
        recentGetCache.set(cacheKey, entry);
        return entry.promise.then((data) => structuredClone(data) as T);
      }
      return apiFetchRaw<T>(url, options);
    },
    [apiFetchRaw]
  );

  const mintServerSessionRaw = useCallback(
    async (
      user: User,
      opts: { forceNew?: boolean; forceRefreshToken?: boolean; authTicket?: string } = {}
    ) => {
      const token = await user.getIdToken(Boolean(opts.forceRefreshToken));
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${token}`,
      };
      const csrfToken = getActiveCsrfToken();
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          forceNew: Boolean(opts.forceNew),
          // Server-issued proof that this sign-in/registration passed the server-side checks.
          ...(opts.authTicket ? { authTicket: opts.authTicket } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (typeof data?.csrfToken === 'string' && data.csrfToken) {
        csrfTokenRef.current = data.csrfToken;
      }
      if (!res.ok) {
        const err = new Error(data.error || 'Failed to establish secure session.') as Error & {
          code?: string;
          status?: number;
        };
        err.code = data.code;
        err.status = res.status;
        throw err;
      }
      sessionMintedUidRef.current = user.uid;
    },
    [getActiveCsrfToken]
  );

  const mintInFlightRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);

  const mintServerSession = useCallback(
    (
      user: User,
      opts: { forceNew?: boolean; forceRefreshToken?: boolean; authTicket?: string } = {}
    ) => {
      // A Google sign-in fires both onAuthStateChanged (→ refreshAccount) and the explicit
      // sign-in handler. Share one in-flight request per user so one sign-in = one session.
      const inflight = mintInFlightRef.current;
      if (inflight && inflight.uid === user.uid && !opts.forceRefreshToken && !opts.authTicket) {
        return inflight.promise;
      }
      const promise = mintServerSessionRaw(user, opts).finally(() => {
        if (mintInFlightRef.current?.promise === promise) mintInFlightRef.current = null;
      });
      mintInFlightRef.current = { uid: user.uid, promise };
      return promise;
    },
    [mintServerSessionRaw]
  );

  const refreshAccount = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      clearSignedInState();
      return;
    }
    try {
      if (sessionMintedUidRef.current !== currentUser.uid) {
        await mintServerSession(currentUser);
      }

      // An explicit refresh (after email verification, admin gate/2FA, sign-in...) must never be
      // answered from the short-lived GET de-dupe cache, or the UI keeps showing the old state.
      recentGetCache.clear();
      const data = await apiFetch<{
        user: AccountProfile;
        security?: SecurityStatus;
        sessionPolicy?: Partial<SessionPolicyDTO>;
        subscription: AccountSubscription;
        isPremium: boolean;
        inGracePeriod?: boolean;
        usage: DailyUsage;
        legal?: LegalStatus;
        hiddenTabs?: unknown;
        billing: {
          paymobConfigured: boolean;
          recurringConfigured?: boolean;
          monthlyPriceEgp?: number;
        };
      }>('/api/account/me');
      setProfile(data.user);
      if (data.hiddenTabs !== undefined) {
        setHiddenTabs(sanitizeHiddenTabs(data.hiddenTabs));
      }
      setSecurityStatus(
        data.security || {
          emailVerified: Boolean(data.user.emailVerified ?? true),
          twoFactorEnabled: false,
          twoFactorVerified: true,
          requiresTwoFactor: false,
          adminGateVerified: data.user.role !== 'admin',
          requiresAdminGate: data.user.role === 'admin',
          backupCodesRemaining: 0,
        }
      );
      if (data.sessionPolicy) {
        const studentMins = Number(data.sessionPolicy.studentIdleTimeoutMinutes);
        const adminMins = Number(data.sessionPolicy.adminIdleTimeoutMinutes);
        const warnSecs = Number(data.sessionPolicy.idleWarningSeconds);
        setSessionPolicy({
          studentIdleTimeoutMinutes:
            Number.isFinite(studentMins) && studentMins >= 2 && studentMins <= 240
              ? Math.round(studentMins)
              : DEFAULT_SESSION_POLICY.studentIdleTimeoutMinutes,
          adminIdleTimeoutMinutes:
            Number.isFinite(adminMins) && adminMins >= 2 && adminMins <= 240
              ? Math.round(adminMins)
              : DEFAULT_SESSION_POLICY.adminIdleTimeoutMinutes,
          idleWarningSeconds:
            Number.isFinite(warnSecs) && warnSecs >= 15 && warnSecs <= 180
              ? Math.round(warnSecs)
              : DEFAULT_SESSION_POLICY.idleWarningSeconds,
        });
      }
      setSubscription(data.subscription);
      setIsPremium(data.isPremium);
      if (data.isPremium) {
        setActivePromo(null);
      } else {
        void refreshActivePromo();
      }
      setInGracePeriod(Boolean(data.inGracePeriod ?? data.subscription?.inGracePeriod));
      setUsage(data.usage);
      setLegalStatus(data.legal ?? null);
      // The visitor ticked "I agree" on the sign-up form before the account existed: record it.
      if (data.legal?.needsAcceptance && typeof window !== 'undefined') {
        let pending: string | null = null;
        try {
          pending = window.sessionStorage.getItem(PENDING_LEGAL_ACCEPT_KEY);
        } catch {
          pending = null;
        }
        if (pending === data.legal.requiredVersion) {
          try {
            const accepted = await apiFetch<{ legal: LegalStatus }>('/api/account/legal/accept', {
              method: 'POST',
              body: JSON.stringify({ version: pending, agreed: true }),
            });
            setLegalStatus(accepted.legal);
          } catch {
            // The acceptance popup will ask again.
          }
          try {
            window.sessionStorage.removeItem(PENDING_LEGAL_ACCEPT_KEY);
          } catch {
            // ignore
          }
        }
      }
      setPaymobConfigured(Boolean(data.billing?.paymobConfigured));
      setRecurringConfigured(Boolean(data.billing?.recurringConfigured));
      if (data.billing?.monthlyPriceEgp !== undefined) {
        setMonthlyPriceEgp(normalizeMonthlyPriceEgp(data.billing.monthlyPriceEgp));
      }
      setAuthError(null);

      // Process any pending ?ref= code automatically once verified & authenticated
      if (
        typeof window !== 'undefined' &&
        (data.security?.emailVerified ?? data.user.emailVerified ?? true)
      ) {
        const storedCode = normalizeReferralCode(
          window.localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY)
        );
        if (storedCode && isValidReferralCodeFormat(storedCode)) {
          try {
            const token = await currentUser.getIdToken();
            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${token}`,
            };
            const csrfToken = getActiveCsrfToken();
            if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
            const claimRes = await fetch('/api/account/referrals/claim', {
              method: 'POST',
              credentials: 'include',
              headers,
              body: JSON.stringify({ code: storedCode }),
            });
            if (claimRes.ok) {
              const claimData = (await claimRes.json().catch(() => null)) as {
                status?: string;
              } | null;
              if (claimData?.status === 'credited') {
                const updatedMe = await apiFetch<{
                  subscription: AccountSubscription;
                  isPremium: boolean;
                }>('/api/account/me').catch(() => null);
                if (updatedMe) {
                  setSubscription(updatedMe.subscription);
                  setIsPremium(updatedMe.isPremium);
                  if (updatedMe.isPremium) {
                    setActivePromo(null);
                  }
                }
              }
            }
          } catch {
            // Non-blocking; ignore network errors and clear stale pending token below
          } finally {
            clearPendingReferralCode();
          }
        }
      }
    } catch (err) {
      console.error('Failed to load SATLY account:', err);
      const code = (err as { code?: string })?.code;
      const message = err instanceof Error ? err.message : 'Account sync failed';
      setAuthError(message);
      if (
        code === 'ACCOUNT_BANNED' ||
        code === 'SESSION_REVOKED' ||
        code === 'SIGN_IN_VERIFICATION_REQUIRED' ||
        code === 'REGISTRATION_VERIFICATION_REQUIRED' ||
        code === 'DISPOSABLE_EMAIL_NOT_ALLOWED'
      ) {
        try {
          await fbSignOut(auth);
        } catch {
          // Ignore signOut cleanup error
        }
        setFirebaseUser(null);
        clearSignedInState();
        setSessionTimeoutWarningSeconds(null);
        if (code === 'SESSION_REVOKED' || code === 'SIGN_IN_VERIFICATION_REQUIRED') {
          setSessionTimedOutNotice(
            message || 'Your session has been signed out or expired. Please sign in again.'
          );
        }
      }
    }
  }, [apiFetch, clearPendingReferralCode, clearSignedInState, getActiveCsrfToken, mintServerSession]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('satly_session_token');
      } catch {
        // Ignore storage errors
      }
    }
    refreshPricing();
    refreshUiSettings();
    void refreshSecurityConfig();
    void refreshActivePromo();
    const onUiSettingsUpdated = () => {
      void refreshUiSettings();
    };
    const onNewsOrPromoUpdated = () => {
      void refreshActivePromo();
    };
    window.addEventListener('satly:ui-settings-updated', onUiSettingsUpdated);
    window.addEventListener('satly:news-updated', onNewsOrPromoUpdated);
    window.addEventListener('satly:account-updated', onNewsOrPromoUpdated);
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthResolved(true);
      if (suppressAutoMintRef.current && user) {
        return;
      }
      if (user) {
        await refreshAccount();
      } else {
        clearSignedInState();
      }
      setLoading(false);
    });
    return () => {
      window.removeEventListener('satly:ui-settings-updated', onUiSettingsUpdated);
      window.removeEventListener('satly:news-updated', onNewsOrPromoUpdated);
      window.removeEventListener('satly:account-updated', onNewsOrPromoUpdated);
      unsub();
    };
  }, [clearSignedInState, refreshAccount, refreshActivePromo, refreshPricing, refreshSecurityConfig, refreshUiSettings]);

  /** Firebase accepted the credentials but our server refused/failed to open a session. */
  const abortPartialSignIn = async () => {
    await fbSignOut(auth).catch(() => {});
    setFirebaseUser(null);
    clearSignedInState();
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    suppressAutoMintRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      try {
        sessionMintedUidRef.current = null;
        await mintServerSession(cred.user, { forceNew: true });
      } catch (mintErr) {
        await abortPartialSignIn();
        throw mintErr;
      }
      await refreshAccount();
      setAuthModalOpen(false);
    } catch (err) {
      console.error('Google sign-in failed:', err);
      const friendly = mapFirebaseAuthError(err);
      setAuthError(friendly);
      throw new Error(friendly);
    } finally {
      suppressAutoMintRef.current = false;
      setLoading(false);
    }
  };

  const emailSignIn = async (email: string, password: string, turnstileToken?: string | null) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    const checkRes = await fetch('/api/auth/login-attempt', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...csrfHeaders(),
      },
      body: JSON.stringify({
        email: cleanEmail,
        action: 'check',
        turnstileToken: turnstileToken || undefined,
      }),
    });
    if (!checkRes.ok) {
      const checkErr = await checkRes.json().catch(() => ({}));
      throw new Error(checkErr.error || 'Too many login attempts. Please wait and try again.');
    }
    const checkData = (await checkRes.json().catch(() => ({}))) as { loginTicket?: string };
    const loginTicket = typeof checkData.loginTicket === 'string' ? checkData.loginTicket : undefined;

    suppressAutoMintRef.current = true;
    try {
      let cred: Awaited<ReturnType<typeof signInWithEmailAndPassword>>;
      try {
        cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      } catch (err) {
        // Only a rejected email/password counts toward the failed-attempt lockout. Provider or
        // network problems (e.g. auth/operation-not-allowed) are not the user's fault.
        const code = (err as { code?: string })?.code || '';
        const isCredentialError =
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found' ||
          code === 'auth/invalid-email';
        if (isCredentialError) {
          const failRes = await fetch('/api/auth/login-attempt', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...csrfHeaders(),
            },
            body: JSON.stringify({ email: cleanEmail, action: 'failure' }),
          }).catch(() => null);

          if (failRes && failRes.status === 429) {
            const rateData = await failRes.json().catch(() => ({}));
            throw new Error(
              rateData.error || 'Too many failed login attempts. Please wait 15 minutes and try again.'
            );
          }
        }
        throw new Error(mapFirebaseAuthError(err));
      }

      await fetch('/api/auth/login-attempt', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...csrfHeaders(),
        },
        body: JSON.stringify({ email: cleanEmail, action: 'success' }),
      }).catch(() => {});

      await cred.user.reload().catch(() => {});
      if (!cred.user.emailVerified) {
        try {
          const guardRes = await fetch('/api/auth/verification-resend', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...csrfHeaders(),
            },
            body: JSON.stringify({ email: cred.user.email || cleanEmail }),
          });
          if (guardRes.ok) {
            await sendEmailVerification(cred.user).catch(() => {});
          }
        } catch {
          // Non-blocking: user can still click Resend Email on verification modal
        }
      }

      try {
        sessionMintedUidRef.current = null;
        await mintServerSession(cred.user, {
          forceNew: true,
          forceRefreshToken: Boolean(cred.user.emailVerified),
          authTicket: loginTicket,
        });
      } catch (mintErr) {
        // e.g. banned account or server error: don't leave a half signed-in Firebase user behind
        await abortPartialSignIn();
        throw new Error(mapFirebaseAuthError(mintErr));
      }
      await refreshAccount();
      setAuthModalOpen(false);
    } finally {
      suppressAutoMintRef.current = false;
      setLoading(false);
    }
  };

  const emailSignUp = async (params: {
    displayName: string;
    email: string;
    password: string;
    turnstileToken?: string | null;
  }) => {
    setAuthError(null);
    const cleanName = params.displayName.trim();
    const cleanEmail = params.email.trim();

    const localCheck = validateStrongPassword(params.password, {
      email: cleanEmail,
      displayName: cleanName,
    });
    if (!localCheck.valid) {
      throw new Error(localCheck.error || 'Please choose a stronger password.');
    }

    const policyRes = await fetch('/api/auth/password-policy', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...csrfHeaders(),
      },
      body: JSON.stringify({
        password: params.password,
        email: cleanEmail,
        displayName: cleanName,
      }),
    });
    const policyData = await policyRes.json().catch(() => ({ valid: true }));
    if (!policyRes.ok || policyData.valid === false) {
      throw new Error(policyData.error || 'Password does not meet security requirements.');
    }

    const deviceFingerprintHash = await getDeviceFingerprintHash().catch(() => null);
    const registerRes = await fetch('/api/auth/register-attempt', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...csrfHeaders(),
      },
      body: JSON.stringify({
        email: cleanEmail,
        // Checked against the password policy on the server too (not only in the browser).
        password: params.password,
        displayName: cleanName || undefined,
        turnstileToken: params.turnstileToken || undefined,
        deviceFingerprintHash: deviceFingerprintHash || undefined,
      }),
    });
    const registerData = (await registerRes.json().catch(() => ({}))) as {
      allowed?: boolean;
      error?: string;
      registrationTicket?: string;
    };
    if (!registerRes.ok || registerData.allowed === false) {
      throw new Error(
        registerData.error || 'Registration could not be completed right now. Please try again.'
      );
    }

    const registrationTicket =
      typeof registerData.registrationTicket === 'string' ? registerData.registrationTicket : undefined;

    suppressAutoMintRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      }
      await sendEmailVerification(cred.user).catch(() => {});
      try {
        sessionMintedUidRef.current = null;
        await mintServerSession(cred.user, {
          forceNew: true,
          forceRefreshToken: true,
          authTicket: registrationTicket,
        });
      } catch (mintErr) {
        await abortPartialSignIn();
        throw mintErr;
      }
      await refreshAccount();
      setAuthModalOpen(false);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    } finally {
      suppressAutoMintRef.current = false;
      setLoading(false);
    }
  };

  const requestPasswordReset = async (email: string) => {
    const cleanEmail = email.trim();
    const guardRes = await fetch('/api/auth/password-reset', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...csrfHeaders(),
      },
      body: JSON.stringify({ email: cleanEmail }),
    });
    const guardData = await guardRes.json().catch(() => ({}));
    if (!guardRes.ok) {
      throw new Error(
        guardData.error || 'Too many password reset requests. Please try again later.'
      );
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      // Avoid enumerating whether an account exists for unknown emails
      const code = (err as { code?: string })?.code;
      if (code === 'auth/user-not-found') {
        return;
      }
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) {
      throw new Error('Sign in first to resend a verification email.');
    }
    const guardRes = await fetch('/api/auth/verification-resend', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...csrfHeaders(),
      },
      body: JSON.stringify({ email: auth.currentUser.email || '' }),
    });
    const guardData = await guardRes.json().catch(() => ({}));
    if (!guardRes.ok) {
      throw new Error(
        guardData.error || 'Please wait before requesting another verification email.'
      );
    }
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const refreshEmailVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) {
      await mintServerSession(auth.currentUser, { forceRefreshToken: true });
      await refreshAccount();
      return true;
    }
    return false;
  };

  const verifyEmailLoginCode = async (code: string) => {
    const res = await apiFetch<{ verified: boolean; csrfToken?: string }>(
      '/api/auth/email-login/verify',
      {
        method: 'POST',
        body: JSON.stringify({ code }),
      }
    );
    if (res.csrfToken) {
      csrfTokenRef.current = res.csrfToken;
    }
    setSecurityStatus((prev) => ({
      ...prev,
      emailLoginVerified: true,
      requiresEmailLoginVerify: false,
    }));
    await refreshAccount();
  };

  const resendEmailLoginCode = async () => {
    await apiFetch('/api/auth/email-login/resend', {
      method: 'POST',
    });
  };

  const verifyAdminTwoFactor = async (code: string) => {
    const result = await apiFetch<{
      verified: boolean;
      usedBackupCode: boolean;
      remainingBackupCodesCount: number;
    }>('/api/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    await refreshAccount();
    return {
      usedBackupCode: Boolean(result.usedBackupCode),
      remainingBackupCodesCount: Number(result.remainingBackupCodesCount ?? 0),
    };
  };

  const verifyAdminGate = async (code: string) => {
    const data = await apiFetch<{
      verified: boolean;
      csrfToken?: string;
      security?: SecurityStatus;
    }>('/api/auth/admin-gate/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    if (data.csrfToken) {
      csrfTokenRef.current = data.csrfToken;
    }
    setSecurityStatus((prev) => ({
      ...prev,
      adminGateVerified: true,
      requiresAdminGate: false,
      ...(data.security || {}),
    }));
    await refreshAccount();
  };

  const lockAdminSession = async () => {
    const data = await apiFetch<{ locked: boolean; csrfToken?: string }>('/api/auth/admin-gate/lock', {
      method: 'POST',
    });
    if (data.csrfToken) {
      csrfTokenRef.current = data.csrfToken;
    }
    setSecurityStatus((prev) => ({
      ...prev,
      adminGateVerified: false,
      requiresAdminGate: true,
    }));
    await refreshAccount();
  };

  const performSignOut = useCallback(
    async (preserveTimeoutNotice = false) => {
      try {
        const headers: Record<string, string> = {
          'X-Requested-With': 'XMLHttpRequest',
        };
        const csrfToken = getActiveCsrfToken();
        if (csrfToken) {
          headers['X-CSRF-Token'] = csrfToken;
        }
        // Lets the server end this Firebase sign-in even without a session cookie, so the token
        // cannot be reused after signing out.
        const idToken = await auth.currentUser?.getIdToken().catch(() => null);
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
          headers,
        });
      } catch {
        // Ignore network errors during logout cleanup
      }
      await fbSignOut(auth).catch(() => {});
      setFirebaseUser(null);
      clearSignedInState();
      setSessionTimeoutWarningSeconds(null);
      if (!preserveTimeoutNotice) {
        setSessionTimedOutNotice(null);
      }
      setAuthError(null);
    },
    [clearSignedInState, getActiveCsrfToken]
  );

  const signOut = useCallback(async () => {
    await performSignOut(false);
  }, [performSignOut]);

  const extendActiveSession = useCallback(async () => {
    const now = Date.now();
    lastActivityRef.current = now;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('satly_last_activity_at', String(now));
      } catch {
        // Ignore storage errors
      }
    }
    setSessionTimeoutWarningSeconds(null);
    await refreshAccount();
  }, [refreshAccount]);

  useEffect(() => {
    if (!firebaseUser || !profile) {
      setSessionTimeoutWarningSeconds(null);
      return;
    }

    const isAdmin = profile.role === 'admin';
    const ACTIVITY_KEY = 'satly_last_activity_at';
    const timeoutMinutes = isAdmin
      ? sessionPolicy.adminIdleTimeoutMinutes
      : sessionPolicy.studentIdleTimeoutMinutes;
    const IDLE_TIMEOUT_MS = Math.max(2, timeoutMinutes) * 60 * 1000;
    const WARNING_WINDOW_MS = Math.min(
      Math.max(15, sessionPolicy.idleWarningSeconds) * 1000,
      Math.floor(IDLE_TIMEOUT_MS / 2)
    );

    const now = Date.now();
    lastActivityRef.current = now;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(ACTIVITY_KEY, String(now));
      } catch {
        // Ignore storage errors
      }
    }

    let lastStorageWrite = now;
    const recordActivity = () => {
      // Once the final countdown popout is visible, require clicking the action button
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS - WARNING_WINDOW_MS) {
        return;
      }
      const ts = Date.now();
      lastActivityRef.current = ts;
      if (typeof window !== 'undefined' && ts - lastStorageWrite >= 3000) {
        lastStorageWrite = ts;
        try {
          window.localStorage.setItem(ACTIVITY_KEY, String(ts));
        } catch {
          // Ignore storage errors
        }
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }

    let timedOutTriggered = false;
    const interval = window.setInterval(() => {
      if (timedOutTriggered) return;
      try {
        const storedRaw = window.localStorage.getItem(ACTIVITY_KEY);
        const storedTs = storedRaw ? Number(storedRaw) : 0;
        if (storedTs > lastActivityRef.current) {
          lastActivityRef.current = storedTs;
        }
      } catch {
        // Ignore storage errors
      }

      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        timedOutTriggered = true;
        setSessionTimeoutWarningSeconds(null);
        if (isAdmin) {
          setSessionTimedOutNotice(
            `Your administrator session timed out after ${timeoutMinutes} minutes of inactivity. Please sign in again.`
          );
          void performSignOut(true);
        } else {
          const resetTs = Date.now();
          lastActivityRef.current = resetTs;
          try {
            window.localStorage.setItem(ACTIVITY_KEY, String(resetTs));
          } catch {
            // Ignore storage errors
          }
          window.location.reload();
        }
      } else if (elapsed >= IDLE_TIMEOUT_MS - WARNING_WINDOW_MS) {
        const secsLeft = Math.max(1, Math.ceil((IDLE_TIMEOUT_MS - elapsed) / 1000));
        setSessionTimeoutWarningSeconds(secsLeft);
      } else {
        setSessionTimeoutWarningSeconds((prev) => (prev !== null ? null : prev));
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      for (const ev of events) {
        window.removeEventListener(ev, recordActivity);
      }
    };
  }, [
    firebaseUser,
    performSignOut,
    profile,
    sessionPolicy.adminIdleTimeoutMinutes,
    sessionPolicy.idleWarningSeconds,
    sessionPolicy.studentIdleTimeoutMinutes,
  ]);

  const logoutAllDevices = async () => {
    await apiFetch('/api/auth/logout-all', { method: 'POST' });
    try {
      await fbSignOut(auth);
    } catch {
      // Ignore Firebase signOut cleanup errors
    }
    setFirebaseUser(null);
    clearSignedInState();
    setAuthError(null);
  };

  const acceptLegal = useCallback(async () => {
    const res = await apiFetch<{ legal: LegalStatus }>('/api/account/legal/accept', {
      method: 'POST',
      body: JSON.stringify({ version: LEGAL_DOCUMENTS_VERSION, agreed: true }),
    });
    setLegalStatus(res.legal);
  }, [apiFetch]);

  const deleteAccount = async () => {
    await apiFetch('/api/account/me', { method: 'DELETE' });
    if (auth.currentUser) {
      try {
        await deleteUser(auth.currentUser);
      } catch {
        // Ignore if already deleted server-side or requires recent login; signOut below clears session
      }
    }
    try {
      await fbSignOut(auth);
    } catch {
      // Ignore signOut cleanup error if user token was already invalidated
    }
    setFirebaseUser(null);
    clearSignedInState();
    setAuthError(null);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        securityStatus,
        securityConfig,
        subscription,
        isPremium,
        inGracePeriod,
        usage,
        paymobConfigured,
        recurringConfigured,
        monthlyPriceEgp,
        paddle,
        pendingReferralCode,
        loading,
        authResolved,
        authError,
        upgradePrompt,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        trialModalOpen,
        openTrialModal,
        closeTrialModal,
        notifyTrialActivated,
        openUpgradePrompt,
        dismissUpgradePrompt,
        clearPendingReferralCode,
        signInWithGoogle,
        emailSignIn,
        emailSignUp,
        requestPasswordReset,
        resendVerificationEmail,
        refreshEmailVerification,
        verifyEmailLoginCode,
        resendEmailLoginCode,
        verifyAdminTwoFactor,
        verifyAdminGate,
        lockAdminSession,
        sessionPolicy,
        sessionTimeoutWarningSeconds,
        sessionTimedOutNotice,
        extendActiveSession,
        dismissSessionTimedOutNotice,
        signOut,
        logoutAllDevices,
        deleteAccount,
        legalStatus,
        acceptLegal,
        hiddenTabs,
        refreshUiSettings,
        activePromo,
        refreshActivePromo,
        refreshAccount,
        refreshPricing,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
