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
import {
  DEFAULT_MONTHLY_PRICE_EGP,
  normalizeMonthlyPriceEgp,
} from '../lib/subscriptionPlans.ts';
import {
  PENDING_REFERRAL_STORAGE_KEY,
  isValidReferralCodeFormat,
  normalizeReferralCode,
} from '../lib/referrals.ts';

export type AuthModalMode = 'signin' | 'signup' | 'reset';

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
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
  requiresTwoFactor: boolean;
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
      return 'Sign-in window was closed before completing authentication.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: AccountProfile | null;
  securityStatus: SecurityStatus;
  subscription: AccountSubscription | null;
  isPremium: boolean;
  inGracePeriod: boolean;
  usage: DailyUsage | null;
  paymobConfigured: boolean;
  recurringConfigured: boolean;
  monthlyPriceEgp: number;
  pendingReferralCode: string | null;
  loading: boolean;
  authError: string | null;
  upgradePrompt: UpgradePromptState | null;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  openUpgradePrompt: (message?: string) => void;
  dismissUpgradePrompt: () => void;
  clearPendingReferralCode: () => void;
  signInWithGoogle: () => Promise<void>;
  emailSignIn: (email: string, password: string) => Promise<void>;
  emailSignUp: (params: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  verifyAdminTwoFactor: (code: string) => Promise<{
    usedBackupCode: boolean;
    remainingBackupCodesCount: number;
  }>;
  signOut: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  refreshPricing: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const DEFAULT_SECURITY_STATUS: SecurityStatus = {
  emailVerified: true,
  twoFactorEnabled: false,
  twoFactorVerified: true,
  requiresTwoFactor: false,
  backupCodesRemaining: 0,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [securityStatus, setSecurityStatus] = useState<SecurityStatus>(DEFAULT_SECURITY_STATUS);
  const [subscription, setSubscription] = useState<AccountSubscription | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [inGracePeriod, setInGracePeriod] = useState(false);
  const [usage, setUsage] = useState<DailyUsage | null>(null);
  const [paymobConfigured, setPaymobConfigured] = useState(false);
  const [recurringConfigured, setRecurringConfigured] = useState(false);
  const [monthlyPriceEgp, setMonthlyPriceEgp] = useState<number>(DEFAULT_MONTHLY_PRICE_EGP);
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
  const [authError, setAuthError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<UpgradePromptState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const sessionMintedUidRef = useRef<string | null>(null);

  const openAuthModal = useCallback((mode: AuthModalMode = 'signin') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const clearSignedInState = useCallback(() => {
    sessionMintedUidRef.current = null;
    setProfile(null);
    setSecurityStatus(DEFAULT_SECURITY_STATUS);
    setSubscription(null);
    setIsPremium(false);
    setInGracePeriod(false);
    setUsage(null);
  }, []);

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
      };
      if (data.monthlyPriceEgp !== undefined) {
        setMonthlyPriceEgp(normalizeMonthlyPriceEgp(data.monthlyPriceEgp));
      }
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

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const currentUser = auth.currentUser;
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (currentUser) {
        const token = await currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Request failed (${res.status})`;
        if (data.code === 'FREE_LIMIT_REACHED' || data.code === 'PREMIUM_REQUIRED') {
          setUpgradePrompt({ message, code: data.code });
        }
        if (data.code === 'SESSION_REVOKED') {
          fbSignOut(auth).catch(() => {});
          setFirebaseUser(null);
          clearSignedInState();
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
    [clearSignedInState]
  );

  const mintServerSession = useCallback(
    async (user: User, opts: { forceNew?: boolean; forceRefreshToken?: boolean } = {}) => {
      const token = await user.getIdToken(Boolean(opts.forceRefreshToken));
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ forceNew: Boolean(opts.forceNew) }),
      });
      const data = await res.json().catch(() => ({}));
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
    []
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

      const data = await apiFetch<{
        user: AccountProfile;
        security?: SecurityStatus;
        subscription: AccountSubscription;
        isPremium: boolean;
        inGracePeriod?: boolean;
        usage: DailyUsage;
        billing: {
          paymobConfigured: boolean;
          recurringConfigured?: boolean;
          monthlyPriceEgp?: number;
        };
      }>('/api/account/me');
      setProfile(data.user);
      setSecurityStatus(
        data.security || {
          emailVerified: Boolean(data.user.emailVerified ?? true),
          twoFactorEnabled: false,
          twoFactorVerified: true,
          requiresTwoFactor: false,
          backupCodesRemaining: 0,
        }
      );
      setSubscription(data.subscription);
      setIsPremium(data.isPremium);
      setInGracePeriod(Boolean(data.inGracePeriod ?? data.subscription?.inGracePeriod));
      setUsage(data.usage);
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
            await fetch('/api/account/referrals/claim', {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ code: storedCode }),
            });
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
      if (code === 'ACCOUNT_BANNED' || code === 'SESSION_REVOKED') {
        try {
          await fbSignOut(auth);
        } catch {
          // Ignore signOut cleanup error
        }
        setFirebaseUser(null);
        clearSignedInState();
      }
    }
  }, [apiFetch, clearPendingReferralCode, clearSignedInState, mintServerSession]);

  useEffect(() => {
    refreshPricing();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await refreshAccount();
      } else {
        clearSignedInState();
      }
      setLoading(false);
    });
    return () => unsub();
  }, [clearSignedInState, refreshAccount, refreshPricing]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      sessionMintedUidRef.current = null;
      await mintServerSession(cred.user, { forceNew: true });
      await refreshAccount();
      setAuthModalOpen(false);
    } catch (err) {
      console.error('Google sign-in failed:', err);
      setAuthError(mapFirebaseAuthError(err));
      throw err;
    }
  };

  const emailSignIn = async (email: string, password: string) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    const checkRes = await fetch('/api/auth/login-attempt', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email: cleanEmail, action: 'check' }),
    });
    if (!checkRes.ok) {
      const checkErr = await checkRes.json().catch(() => ({}));
      throw new Error(checkErr.error || 'Too many login attempts. Please wait and try again.');
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      await fetch('/api/auth/login-attempt', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: cleanEmail, action: 'success' }),
      }).catch(() => {});

      sessionMintedUidRef.current = null;
      await mintServerSession(cred.user, { forceNew: true });
      await refreshAccount();
      setAuthModalOpen(false);
    } catch (err) {
      const failRes = await fetch('/api/auth/login-attempt', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: cleanEmail, action: 'failure' }),
      }).catch(() => null);

      if (failRes && failRes.status === 429) {
        const rateData = await failRes.json().catch(() => ({}));
        throw new Error(
          rateData.error || 'Too many failed login attempts. Please wait 15 minutes and try again.'
        );
      }
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const emailSignUp = async (params: {
    displayName: string;
    email: string;
    password: string;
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

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      }
      await sendEmailVerification(cred.user).catch(() => {});
      sessionMintedUidRef.current = null;
      await mintServerSession(cred.user, { forceNew: true, forceRefreshToken: true });
      await refreshAccount();
      setAuthModalOpen(false);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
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

  const signOut = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // Ignore network errors during logout cleanup
    }
    await fbSignOut(auth);
    clearSignedInState();
    setAuthError(null);
  };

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
        subscription,
        isPremium,
        inGracePeriod,
        usage,
        paymobConfigured,
        recurringConfigured,
        monthlyPriceEgp,
        pendingReferralCode,
        loading,
        authError,
        upgradePrompt,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        openUpgradePrompt,
        dismissUpgradePrompt,
        clearPendingReferralCode,
        signInWithGoogle,
        emailSignIn,
        emailSignUp,
        requestPasswordReset,
        resendVerificationEmail,
        refreshEmailVerification,
        verifyAdminTwoFactor,
        signOut,
        logoutAllDevices,
        deleteAccount,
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
