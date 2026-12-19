import React, { useCallback, useEffect, useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { validateStrongPassword } from '../lib/passwordPolicy.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { AdminPasskeysPanel } from './AdminPasskeysPanel.tsx';

interface ActiveSessionItem {
  id: number;
  userAgent: string;
  ipAddress: string;
  twoFactorVerified: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export function AccountSecuritySection() {
  const {
    firebaseUser,
    profile,
    securityStatus,
    apiFetch,
    refreshAccount,
    logoutAllDevices,
    resendVerificationEmail,
    refreshEmailVerification,
  } = useAuth();

  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  // Change password state (email/password accounts)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Admin 2FA state
  const [setupData, setSetupData] = useState<{
    qrDataUrl: string;
    manualSecret: string;
    accountEmail: string;
  } | null>(null);
  const [enableCode, setEnableCode] = useState('');
  const [backupCodesOnce, setBackupCodesOnce] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackups, setCopiedBackups] = useState(false);
  const [regenCode, setRegenCode] = useState('');
  const [showRegenForm, setShowRegenForm] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);

  const [secFeedback, setSecFeedback] = useState<string | null>(null);
  const [secError, setSecError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    if (!profile) return;
    setSessionsLoading(true);
    try {
      const data = await apiFetch<{ sessions: ActiveSessionItem[] }>('/api/auth/sessions');
      setSessions(data.sessions || []);
    } catch {
      // Non-blocking
    } finally {
      setSessionsLoading(false);
    }
  }, [apiFetch, profile]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  if (!profile) return null;

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'password')
  );
  const hasGoogleProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'google.com')
  );
  const hasAppleProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'apple.com')
  );
  const providerLabel = [
    hasGoogleProvider ? 'Google' : null,
    hasAppleProvider ? 'Apple' : null,
    hasPasswordProvider || (!hasGoogleProvider && !hasAppleProvider) ? 'Email & Password' : null,
  ]
    .filter(Boolean)
    .join(' & ');

  const passwordCheck = validateStrongPassword(newPassword, {
    email: profile.email,
    displayName: profile.displayName,
  });

  const handleRevokeSession = async (sessionId: number) => {
    setRevokingId(sessionId);
    setSecError(null);
    setSecFeedback(null);
    try {
      const res = await apiFetch<{ revoked: boolean; isCurrent: boolean }>(
        `/api/auth/sessions/${sessionId}`,
        { method: 'DELETE' }
      );
      if (res.isCurrent) {
        await refreshAccount();
      } else {
        await loadSessions();
        setSecFeedback('Device session revoked.');
      }
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to revoke session.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    setSecError(null);
    try {
      await logoutAllDevices();
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Failed to log out from all devices.');
      setLoggingOutAll(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError(null);
    setSecFeedback(null);
    if (!auth.currentUser || !auth.currentUser.email) {
      setSecError('You must be signed in to update your password.');
      return;
    }
    if (!passwordCheck.valid) {
      setSecError(passwordCheck.error || 'Please use a stronger password.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecError('New passwords do not match.');
      return;
    }
    setPasswordBusy(true);
    try {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      // Sign out every other device so a session or token taken before the change stops working.
      let signedOutOthers = 0;
      try {
        const res = await apiFetch<{ signedOutOtherDevices: number }>('/api/auth/password-changed', {
          method: 'POST',
        });
        signedOutOthers = res.signedOutOtherDevices || 0;
      } catch {
        // The password itself changed; "Log out of all devices" below still works.
      }
      setSecFeedback(
        signedOutOthers > 0
          ? `Password updated. Your other ${signedOutOthers === 1 ? 'device was' : `${signedOutOthers} devices were`} signed out.`
          : 'Password updated successfully.'
      );
      void loadSessions();
    } catch (err) {
      setSecError(
        err instanceof Error
          ? err.message
          : 'Could not update password. Verify your current password.'
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleStart2FASetup = async () => {
    setTwoFactorBusy(true);
    setSecError(null);
    setSecFeedback(null);
    try {
      const res = await apiFetch<{
        qrDataUrl: string;
        manualSecret: string;
        accountEmail: string;
      }>('/api/auth/2fa/setup', { method: 'POST' });
      setSetupData(res);
      setEnableCode('');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Unable to start 2FA setup.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFactorBusy(true);
    setSecError(null);
    setSecFeedback(null);
    try {
      const res = await apiFetch<{ enabled: boolean; backupCodes: string[] }>(
        '/api/auth/2fa/enable',
        {
          method: 'POST',
          body: JSON.stringify({ code: enableCode.trim() }),
        }
      );
      setSetupData(null);
      setEnableCode('');
      setBackupCodesOnce(res.backupCodes);
      await refreshAccount();
      await loadSessions();
      setSecFeedback(
        'Two-factor authentication is now enabled. Save your one-time recovery codes below.'
      );
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Invalid 6-digit verification code.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleRegenerateBackups = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFactorBusy(true);
    setSecError(null);
    try {
      const res = await apiFetch<{ backupCodes: string[] }>(
        '/api/auth/2fa/backup-codes/regenerate',
        {
          method: 'POST',
          body: JSON.stringify({ code: regenCode.trim() }),
        }
      );
      setBackupCodesOnce(res.backupCodes);
      setRegenCode('');
      setShowRegenForm(false);
      await refreshAccount();
      setSecFeedback('Fresh recovery backup codes generated. Previous codes are invalidated.');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Unable to regenerate backup codes.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFactorBusy(true);
    setSecError(null);
    try {
      await apiFetch('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ code: disableCode.trim() }),
      });
      setDisableCode('');
      setShowDisableForm(false);
      setBackupCodesOnce(null);
      await refreshAccount();
      setSecFeedback('Two-factor authentication has been disabled on your admin account. Any passkeys were removed.');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Unable to disable 2FA.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Account Security &amp; Sessions</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Protected sign-in, verified email status, active device sessions, and administrator 2FA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Provider:{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {providerLabel}
            </span>
          </span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          {securityStatus.emailVerified ? (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Email Verified</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Email Unverified</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await resendVerificationEmail();
                    setSecFeedback('Verification link sent.');
                  } catch (err) {
                    setSecError(err instanceof Error ? err.message : 'Unable to send email.');
                  }
                }}
                className="underline hover:no-underline"
              >
                Resend
              </button>
              <button
                type="button"
                onClick={() => refreshEmailVerification()}
                className="underline hover:no-underline"
              >
                Check
              </button>
            </span>
          )}
        </div>
      </div>

      {secError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {secError}
        </div>
      )}
      {secFeedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
          {secFeedback}
        </div>
      )}

      {/* Password Update (for Email/Password accounts) */}
      {hasPasswordProvider && (
        <form
          onSubmit={handleChangePassword}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>Change Account Password</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{showPasswords ? 'Hide' : 'Show'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              aria-label="Current password"
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <input
              aria-label="New password"
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New strong password (12+ chars)"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <input
              aria-label="Type new password again"
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Confirm new password"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          {newPassword.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Strength: {passwordCheck.strengthLabel}
              </span>
              {passwordCheck.checks.map((c) => (
                <span
                  key={c.id}
                  className={`inline-flex items-center gap-1 ${
                    c.met ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Check className="h-3 w-3" />
                  <span>{c.label}</span>
                </span>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={passwordBusy}
              className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {passwordBusy ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      )}

      {/* Active Sessions & Log Out From All Devices */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Laptop className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>Active Device Sessions ({sessions.length})</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Sessions are stored in HttpOnly, Secure cookies and can be terminated globally at any time.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSessions}
              disabled={sessionsLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3 w-3 ${sessionsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleLogoutAll}
              disabled={loggingOutAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{loggingOutAll ? 'Signing out all...' : 'Log out from all devices'}</span>
            </button>
          </div>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
            {sessionsLoading ? 'Loading active sessions...' : 'No active browser sessions recorded.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{s.userAgent}</span>
                    {s.isCurrent && (
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        · Current session
                      </span>
                    )}
                    {profile.role === 'admin' && s.twoFactorVerified && securityStatus.twoFactorEnabled && (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        · 2FA verified
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    IP: {s.ipAddress} · Last active {new Date(s.lastSeenAt).toLocaleString()}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={revokingId === s.id}
                  onClick={() => handleRevokeSession(s.id)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  {revokingId === s.id ? 'Revoking...' : s.isCurrent ? 'Sign Out' : 'Revoke'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Administrator Two-Factor Authentication (2FA) */}
      {profile.role === 'admin' && (
        <div className="rounded-xl border border-violet-200/80 dark:border-violet-900/60 bg-violet-50/40 dark:bg-violet-950/20 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                <span>Administrator Two-Factor Authentication (2FA)</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {securityStatus.twoFactorEnabled
                  ? `Protected with Authenticator App (TOTP). ${securityStatus.backupCodesRemaining} recovery backup code(s) remaining.`
                  : 'Protect administrator endpoints with a 6-digit TOTP authenticator app and bcrypt-hashed recovery codes.'}
              </p>
            </div>

            {!securityStatus.twoFactorEnabled && !setupData && (
              <button
                type="button"
                disabled={twoFactorBusy}
                onClick={handleStart2FASetup}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{twoFactorBusy ? 'Preparing...' : 'Set Up 2FA'}</span>
              </button>
            )}

            {securityStatus.twoFactorEnabled && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowRegenForm((v) => !v);
                    setShowDisableForm(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Regenerate Backup Codes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDisableForm((v) => !v);
                    setShowRegenForm(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  Disable 2FA
                </button>
              </div>
            )}
          </div>

          {/* Pending QR Code Setup */}
          {setupData && (
            <form
              onSubmit={handleEnable2FA}
              className="rounded-xl border border-violet-200 dark:border-violet-800/70 bg-white dark:bg-slate-900 p-4 space-y-4"
            >
              <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                <img
                  src={setupData.qrDataUrl}
                  alt="Scan 2FA QR Code with Authenticator app"
                  className="h-44 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2 shrink-0"
                />
                <div className="space-y-3 flex-1 min-w-0">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      1. Scan with Google Authenticator, 1Password, or Authy
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Or enter this setup key manually:
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <code className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                        {setupData.manualSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(setupData.manualSecret);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{copiedSecret ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="two-factor-enable-code" className="block text-xs font-semibold text-slate-900 dark:text-white mb-1">
                      2. Enter the 6-digit code from your app to activate
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="two-factor-enable-code"
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={8}
                        value={enableCode}
                        onChange={(e) => setEnableCode(e.target.value)}
                        placeholder="123456"
                        className="w-40 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tracking-widest"
                      />
                      <button
                        type="submit"
                        disabled={twoFactorBusy || enableCode.trim().length < 6}
                        className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        {twoFactorBusy ? 'Verifying...' : 'Verify & Enable 2FA'}
                      </button>
                      <button
                        type="button"
                        disabled={twoFactorBusy}
                        onClick={() => {
                          setSetupData(null);
                          setEnableCode('');
                        }}
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* One-Time Recovery Backup Codes Display */}
          {backupCodesOnce && backupCodesOnce.length > 0 && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span>Save Your Single-Use Recovery Backup Codes</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(backupCodesOnce.join('\n'));
                      setCopiedBackups(true);
                      setTimeout(() => setCopiedBackups(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[11px] font-semibold text-amber-900 dark:text-amber-200"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedBackups ? 'Copied All' : 'Copy All'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupCodesOnce(null)}
                    className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 underline"
                  >
                    I&apos;ve saved them
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Each code works once if you lose access to your authenticator app. Store them safely — they are hashed and cannot be viewed again.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {backupCodesOnce.map((code) => (
                  <div
                    key={code}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-mono font-semibold text-center text-slate-900 dark:text-slate-100"
                  >
                    {code}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Regenerate Backup Codes Form */}
          {showRegenForm && (
            <form
              onSubmit={handleRegenerateBackups}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3"
            >
              <input
                aria-label="Authenticator code to make new backup codes"
                type="text"
                required
                value={regenCode}
                onChange={(e) => setRegenCode(e.target.value)}
                placeholder="Enter current 6-digit authenticator code"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={twoFactorBusy}
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {twoFactorBusy ? 'Generating...' : 'Confirm & Regenerate'}
              </button>
            </form>
          )}

          {/* Disable 2FA Form */}
          {showDisableForm && (
            <form
              onSubmit={handleDisable2FA}
              className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3"
            >
              <input
                aria-label="Authenticator or backup code to turn off two-step sign-in"
                type="text"
                required
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="6-digit authenticator code or backup code"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={twoFactorBusy}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {twoFactorBusy ? 'Disabling...' : 'Confirm Disable 2FA'}
              </button>
            </form>
          )}

          {securityStatus.twoFactorEnabled && <AdminPasskeysPanel />}
        </div>
      )}
    </section>
  );
}
