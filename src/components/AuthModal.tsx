import React, { useEffect, useState } from 'react';
import { LEGAL_DOCUMENTS_VERSION, PENDING_LEGAL_ACCEPT_KEY } from '../lib/legal.ts';
import { EscapeToClose } from '../hooks/useEscapeToClose.ts';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AuthModalMode, useAuth } from '../context/AuthContext.tsx';
import { validateStrongPassword } from '../lib/passwordPolicy.ts';
import { TurnstileWidget } from './TurnstileWidget.tsx';

export function AuthModal() {
  const {
    authModalOpen,
    authModalMode,
    closeAuthModal,
    securityConfig,
    signInWithGoogle,
    signInWithApple,
    emailSignIn,
    emailSignUp,
    requestPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<AuthModalMode>(authModalMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  // Must be declared before the early return below: hooks may not be called conditionally,
  // otherwise opening the modal changes the hook count and React crashes the whole page.
  const [legalAgreed, setLegalAgreed] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  useEffect(() => {
    if (authModalOpen) {
      setMode(authModalMode);
      setError(null);
      setResetSent(false);
      setTurnstileToken(null);
      setTurnstileResetKey((prev) => prev + 1);
    }
  }, [authModalMode, authModalOpen]);

  if (!authModalOpen) return null;

  const needsTurnstile = Boolean(
    mode !== 'reset' && securityConfig.turnstileEnabled && securityConfig.turnstileSiteKey
  );

  const passwordCheck = validateStrongPassword(password, {
    email,
    displayName,
  });

  const strengthColor =
    passwordCheck.strengthLabel === 'Very Strong'
      ? 'bg-emerald-500'
      : passwordCheck.strengthLabel === 'Strong'
      ? 'bg-blue-600'
      : passwordCheck.strengthLabel === 'Fair'
      ? 'bg-amber-500'
      : 'bg-red-500';

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setError(null);
    setResetSent(false);
    setTurnstileToken(null);
    setTurnstileResetKey((prev) => prev + 1);
  };

  // Sign-up requires agreeing to the Terms & Privacy Policy. The agreement is remembered for this
  // tab and saved to the account as soon as it exists (see refreshAccount in AuthContext).
  const rememberLegalAgreement = () => {
    try {
      window.sessionStorage.setItem(PENDING_LEGAL_ACCEPT_KEY, LEGAL_DOCUMENTS_VERSION);
    } catch {
      // If storage is blocked, the acceptance popup will ask after sign-up.
    }
  };

  const handleOAuth = async (signIn: () => Promise<void>, label: string) => {
    if (mode === 'signup') {
      if (!legalAgreed) {
        setError('Please agree to the Terms & Conditions and Privacy Policy to create an account.');
        return;
      }
      rememberLegalAgreement();
    }
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : `${label} sign-in failed.`);
    } finally {
      setBusy(false);
    }
  };
  const handleGoogle = () => handleOAuth(signInWithGoogle, 'Google');
  const handleApple = () => handleOAuth(signInWithApple, 'Apple');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'reset') {
      if (!email.trim()) {
        setError('Please enter your account email address.');
        return;
      }
      setBusy(true);
      try {
        await requestPasswordReset(email);
        setResetSent(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to send reset email.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'signup') {
      if (displayName.trim().length < 2) {
        setError('Please enter a display name (at least 2 characters).');
        return;
      }
      if (!passwordCheck.valid) {
        setError(passwordCheck.error || 'Please use a stronger password.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!legalAgreed) {
        setError('Please agree to the Terms & Conditions and Privacy Policy to create an account.');
        return;
      }
      if (needsTurnstile && !turnstileToken) {
        setError('Please complete the verification check below before creating your account.');
        return;
      }
      rememberLegalAgreement();
      setBusy(true);
      try {
        await emailSignUp({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          turnstileToken,
        });
      } catch (err) {
        setTurnstileToken(null);
        setTurnstileResetKey((prev) => prev + 1);
        setError(err instanceof Error ? err.message : 'Could not create account.');
      } finally {
        setBusy(false);
      }
      return;
    }

    // signin
    if (!email.trim() || !password) {
      setError('Enter both your email and password.');
      return;
    }
    if (needsTurnstile && !turnstileToken) {
      setError('Please complete the verification check below before signing in.');
      return;
    }
    setBusy(true);
    try {
      await emailSignIn(email, password, turnstileToken);
    } catch (err) {
      setTurnstileToken(null);
      setTurnstileResetKey((prev) => prev + 1);
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={() => !busy && closeAuthModal()}
    >
      <EscapeToClose enabled={!busy} onClose={closeAuthModal} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="satly-auth-modal-title"
        className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="satly-auth-modal-title"
                className="text-base font-display font-bold text-slate-900 dark:text-white"
              >
                {mode === 'signin'
                  ? 'Sign in to SatlyPrep'
                  : mode === 'signup'
                  ? 'Create Your Student Account'
                  : 'Reset Your Password'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'signin'
                  ? 'Protected sessions across Question Bank, FLASH & Practice Tests'
                  : mode === 'signup'
                  ? 'Email verification & strong password protection enabled'
                  : 'We will email you a secure password reset link'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={closeAuthModal}
            aria-label="Close authentication modal"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        {mode !== 'reset' && (
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => switchMode('signin')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'signin'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => switchMode('signup')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'signup'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign up
            </button>
          </div>
        )}

        {mode === 'signup' && (
          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={legalAgreed}
              onChange={(e) => setLegalAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
              aria-describedby="signup-legal-note"
            />
            <span id="signup-legal-note">
              I agree to the{' '}
              <a href="/#terms" target="_blank" rel="noopener" className="font-semibold text-blue-600 dark:text-blue-400 underline">
                Terms &amp; Conditions
              </a>{' '}
              and{' '}
              <a href="/#privacy" target="_blank" rel="noopener" className="font-semibold text-blue-600 dark:text-blue-400 underline">
                Privacy Policy
              </a>
              . I am 18 or older, or my parent or guardian has agreed to them for me.
            </span>
          </label>
        )}

        {/* Google Trusted OAuth */}
        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={busy || (mode === 'signup' && !legalAgreed)}
              onClick={handleGoogle}
              className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 transition-colors disabled:opacity-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            {securityConfig.appleSignInEnabled && (
              <button
                type="button"
                disabled={busy || (mode === 'signup' && !legalAgreed)}
                onClick={handleApple}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-900 dark:border-white bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-sm font-semibold text-white dark:text-slate-900 transition-colors disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M16.37 12.78c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.09-2.01-3.76-2.04-1.6-.16-3.12.94-3.93.94-.81 0-2.06-.92-3.39-.89-1.74.03-3.35 1.01-4.25 2.57-1.81 3.14-.46 7.79 1.3 10.34.86 1.25 1.89 2.65 3.24 2.6 1.3-.05 1.79-.84 3.36-.84 1.57 0 2.01.84 3.38.81 1.4-.02 2.29-1.27 3.14-2.53.99-1.45 1.4-2.86 1.42-2.93-.03-.01-2.72-1.04-2.73-4.12ZM13.79 5.14c.71-.87 1.2-2.07 1.06-3.27-1.03.04-2.28.69-3.02 1.55-.66.77-1.24 2-1.09 3.18 1.15.09 2.33-.58 3.05-1.46Z" />
                </svg>
                <span>Continue with Apple</span>
              </button>
            )}


            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
              <span className="px-3 bg-white dark:bg-slate-900 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                or email &amp; password
              </span>
              <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
            </div>
          </>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'reset' && resetSent ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                If a SatlyPrep account is registered for <span className="font-semibold">{email.trim()}</span>, a password reset email has been sent. Check your inbox and spam folder.
              </span>
            </div>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-your-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Your name
                </label>
                <div className="relative">
                  <UserIcon className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-your-name"
                    type="text"
                    required
                    maxLength={40}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? '12+ chars, upper, lower, # & symbol' : 'Enter password'}
                    className="w-full pl-9 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <>
                <div>
                  <label htmlFor="auth-type-password-again" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Type password again
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-type-password-again"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter strong password"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>
                </div>

                {/* Live Password Strength Meter & Checklist */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Password strength
                    </span>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      {passwordCheck.strengthLabel}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${strengthColor}`}
                      style={{ width: `${Math.round((passwordCheck.score / 6) * 100)}%` }}
                    />
                  </div>
                  <ul className="space-y-1">
                    {passwordCheck.checks.map((item) => (
                      <li
                        key={item.id}
                        className={`flex items-center gap-1.5 text-[11px] ${
                          item.met
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Check
                          className={`h-3 w-3 shrink-0 ${
                            item.met ? 'opacity-100' : 'opacity-30'
                          }`}
                        />
                        <span>{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            {needsTurnstile && (
              <TurnstileWidget
                siteKey={securityConfig.turnstileSiteKey}
                action={mode === 'signup' ? 'signup' : 'signin'}
                resetKey={turnstileResetKey}
                onTokenChange={setTurnstileToken}
                onLoadError={(msg) => {
                  if (msg) setError(msg);
                }}
              />
            )}

            <button
              type="submit"
              disabled={busy || (mode === 'signup' && !legalAgreed) || (needsTurnstile && !turnstileToken)}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {busy
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : 'Send Reset Link'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => switchMode('signin')}
                className="w-full py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Back to sign in
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
