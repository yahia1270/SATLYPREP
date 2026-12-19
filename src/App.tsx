import React, { Suspense, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { NavRoute, SidebarLayout } from './components/SidebarLayout.tsx';
import { isRouteHidden } from './lib/uiSettings.ts';
import { LegalAcceptanceModal } from './components/LegalAcceptanceModal.tsx';
import { UpgradePromptModal } from './components/UpgradePromptModal.tsx';
import { StudentOnboardingModal } from './components/StudentOnboardingModal.tsx';
import { CustomSurveyPopupModal } from './components/CustomSurveyPopupModal.tsx';
import { NewsPopupModal } from './components/NewsPopupModal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { TrialActivationModal } from './components/TrialActivationModal.tsx';
import { lazyWithRetry } from './lib/lazyWithRetry.ts';
import { PageErrorBoundary } from './components/PageErrorBoundary.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { isWaitingForHomeDecision, shouldShowLanding } from './lib/landingPage.ts';
import { applyPageMeta } from './lib/pageMeta.ts';
import {
  hashRouteForPath,
  isInPageHash,
  isKnownPagePath,
  isPaymentResultPath,
  resolveLocation,
} from './lib/siteRoutes.ts';

// Lazy: pulls in the question engine, KaTeX and annotation code, which shouldn't block first paint.
const DailyChallengePopup = lazyWithRetry(() =>
  import('./components/DailyQuestions.tsx').then((m) => ({ default: m.DailyChallengePopup }))
);
const DashboardPage = lazyWithRetry(() =>
  import('./pages/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage }))
);
const QuestionBankHomePage = lazyWithRetry(() =>
  import('./pages/QuestionBankHomePage.tsx').then((m) => ({ default: m.QuestionBankHomePage }))
);
const SubjectBankPage = lazyWithRetry(() =>
  import('./pages/SubjectBankPage.tsx').then((m) => ({ default: m.SubjectBankPage }))
);
const ReviewBankHomePage = lazyWithRetry(() =>
  import('./pages/ReviewBankHomePage.tsx').then((m) => ({ default: m.ReviewBankHomePage }))
);
const RushPage = lazyWithRetry(() =>
  import('./pages/RushPage.tsx').then((m) => ({ default: m.RushPage }))
);
const FullLengthTestsPage = lazyWithRetry(() =>
  import('./pages/FullLengthTestsPage.tsx').then((m) => ({ default: m.FullLengthTestsPage }))
);
const ProgressPage = lazyWithRetry(() =>
  import('./pages/ProgressPage.tsx').then((m) => ({ default: m.ProgressPage }))
);
const SavedQuestionsPage = lazyWithRetry(() =>
  import('./pages/SavedQuestionsPage.tsx').then((m) => ({ default: m.SavedQuestionsPage }))
);
const StudyPlannerPage = lazyWithRetry(() =>
  import('./pages/StudyPlannerPage.tsx').then((m) => ({ default: m.StudyPlannerPage }))
);
const AccountSettingsPage = lazyWithRetry(() =>
  import('./pages/AccountSettingsPage.tsx').then((m) => ({ default: m.AccountSettingsPage }))
);
const SubscribePage = lazyWithRetry(() =>
  import('./pages/SubscribePage.tsx').then((m) => ({ default: m.SubscribePage }))
);
const PaymentResultPage = lazyWithRetry(() =>
  import('./pages/PaymentResultPage.tsx').then((m) => ({ default: m.PaymentResultPage }))
);
const ReferralPage = lazyWithRetry(() =>
  import('./pages/ReferralPage.tsx').then((m) => ({ default: m.ReferralPage }))
);
const OurStudentsGradesPage = lazyWithRetry(() =>
  import('./pages/OurStudentsGradesPage.tsx').then((m) => ({ default: m.OurStudentsGradesPage }))
);
const LegalDocumentPage = lazyWithRetry(() =>
  import('./pages/LegalDocumentPage.tsx').then((m) => ({ default: m.LegalDocumentPage }))
);
const AdminDashboardPage = lazyWithRetry(() =>
  import('./pages/AdminDashboardPage.tsx').then((m) => ({ default: m.AdminDashboardPage }))
);
const VocabularyPage = lazyWithRetry(() =>
  import('./pages/VocabularyPage.tsx').then((m) => ({ default: m.VocabularyPage }))
);


function parsePaymentResultIdFromLocation(): number | null {
  if (typeof window === 'undefined') return null;
  const pathMatch = /^\/payment-result\/(\d+)\/?$/.exec(window.location.pathname);
  if (pathMatch) {
    const id = Number(pathMatch[1]);
    return Number.isInteger(id) && id > 0 ? id : null;
  }
  if (/^\/payment-result\/?$/.test(window.location.pathname)) {
    const params = new URLSearchParams(window.location.search);
    const id = Number(params.get('paymentId') || params.get('id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  }
  return null;
}

function getInitialRoute(): NavRoute {
  if (typeof window === 'undefined') return 'dashboard';
  // A screen name typed as a path (/subscribe) opens that screen (the server redirects too).
  const typedRoute = hashRouteForPath(window.location.pathname);
  if (typedRoute) return typedRoute;
  return resolveLocation(window.location.pathname, window.location.hash);
}

function SatlyShell() {
  const {
    firebaseUser,
    profile,
    isPremium,
    securityStatus,
    refreshAccount,
    resendVerificationEmail,
    refreshEmailVerification,
    verifyEmailLoginCode,
    resendEmailLoginCode,
    verifyAdminTwoFactor,
    verifyAdminPasskey,
    verifyAdminGate,
    sessionTimeoutWarningSeconds,
    sessionTimedOutNotice,
    extendActiveSession,
    dismissSessionTimedOutNotice,
    openAuthModal,
    signOut,
    legalStatus,
    hiddenTabs,
    authResolved,
  } = useAuth();
  const [extendingSession, setExtendingSession] = useState(false);
  const [activeRoute, setActiveRoute] = useState<NavRoute>(getInitialRoute);
  // The hash decides between the public landing page (bare "/") and the dashboard (#dashboard).
  const [locationHash, setLocationHash] = useState<string>(() =>
    typeof window === 'undefined' ? '' : window.location.hash
  );
  const [paymentResultId, setPaymentResultId] = useState<number | null>(
    parsePaymentResultIdFromLocation
  );
  const [billingNotice, setBillingNotice] = useState<'pending_verification' | 'canceled' | null>(
    null
  );
  const [rushFocusMode, setRushFocusMode] = useState(false);
  const [activeRushSession, setActiveRushSession] = useState<{
    sessionId: number;
    finish: () => Promise<void>;
    leaveToSetup: () => void;
  } | null>(null);
  const [pendingNavRoute, setPendingNavRoute] = useState<NavRoute | null>(null);
  const [endingRushEarly, setEndingRushEarly] = useState(false);

  // Email verification banner/modal state
  const [verifyPromptOpen, setVerifyPromptOpen] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Email login 6-digit code verification state
  const [emailLoginCode, setEmailLoginCode] = useState('');
  const [emailLoginBusy, setEmailLoginBusy] = useState(false);
  const [emailLoginMessage, setEmailLoginMessage] = useState<string | null>(null);
  const [emailLoginError, setEmailLoginError] = useState<string | null>(null);

  // Admin 2FA verification modal state
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);

  // Admin session access code gate state
  const [adminGateCode, setAdminGateCode] = useState('');
  const [adminGateBusy, setAdminGateBusy] = useState(false);
  const [adminGateError, setAdminGateError] = useState<string | null>(null);

  const performNavigate = (route: NavRoute) => {
    const targetRoute: NavRoute = isRouteHidden(route, hiddenTabs) ? 'dashboard' : route;
    if (targetRoute !== 'rush') {
      setRushFocusMode(false);
    }
    setActiveRoute(targetRoute);
    setLocationHash(`#${targetRoute}`);
    if (typeof window !== 'undefined') {
      if (targetRoute !== 'payment-result' && window.location.pathname !== '/') {
        window.history.replaceState({}, '', `/#${targetRoute}`);
      } else {
        window.location.hash = targetRoute;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navigate = (route: NavRoute) => {
    const targetRoute: NavRoute = isRouteHidden(route, hiddenTabs) ? 'dashboard' : route;
    if (activeRoute === 'rush' && activeRushSession) {
      setPendingNavRoute(targetRoute);
      return;
    }
    performNavigate(targetRoute);
  };

  const handleLeaveFlash = () => {
    const dest = pendingNavRoute;
    setPendingNavRoute(null);
    if (!dest) return;
    if (dest === 'rush') {
      activeRushSession?.leaveToSetup();
      setActiveRushSession(null);
      setRushFocusMode(false);
    } else {
      setActiveRushSession(null);
      performNavigate(dest);
    }
  };

  const handleEndFlashEarly = async () => {
    if (!activeRushSession || endingRushEarly) return;
    setEndingRushEarly(true);
    try {
      await activeRushSession.finish();
      setPendingNavRoute(null);
      setRushFocusMode(false);
    } finally {
      setEndingRushEarly(false);
    }
  };

  useEffect(() => {
    // Turn a screen name typed as a path (/subscribe) into the app's own address (/#subscribe).
    const typedRoute = hashRouteForPath(window.location.pathname);
    if (typedRoute) {
      window.history.replaceState({}, '', `/${window.location.search}#${typedRoute}`);
    }
  }, []);

  useEffect(() => {
    const syncLocation = () => {
      const { pathname, hash } = window.location;
      setLocationHash(hash);
      if (isPaymentResultPath(pathname)) {
        setPaymentResultId(parsePaymentResultIdFromLocation());
        setRushFocusMode(false);
        setActiveRoute('payment-result');
        return;
      }
      // In-page links (#main-content, #menu) and a bare "#" keep the current screen.
      if (isKnownPagePath(pathname) && isInPageHash(hash)) return;
      const next = resolveLocation(pathname, hash);
      if (next !== 'rush') {
        setRushFocusMode(false);
      }
      setActiveRoute(next);
    };
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const billingParam = params.get('billing');
    if (
      billingParam === 'pending_verification' ||
      billingParam === 'success' ||
      billingParam === 'canceled'
    ) {
      setBillingNotice(billingParam === 'canceled' ? 'canceled' : 'pending_verification');
      params.delete('billing');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      void refreshAccount();
    }
  }, [refreshAccount]);

  useEffect(() => {
    if (isRouteHidden(activeRoute, hiddenTabs)) {
      setRushFocusMode(false);
      setActiveRoute('dashboard');
      if (typeof window !== 'undefined' && window.location.hash !== '#dashboard') {
        window.location.hash = 'dashboard';
      }
    }
  }, [activeRoute, hiddenTabs]);

  // Each screen gets its own tab title and meta description (see src/lib/pageMeta.ts).
  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageMeta(isRouteHidden(activeRoute, hiddenTabs) ? 'dashboard' : activeRoute);
  }, [activeRoute, hiddenTabs]);

  const renderPage = () => {
    const effectiveRoute: NavRoute = isRouteHidden(activeRoute, hiddenTabs)
      ? 'dashboard'
      : activeRoute;
    switch (effectiveRoute) {
      case 'dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case 'question-bank':
        return <QuestionBankHomePage onNavigate={navigate} />;
      case 'question-bank-rw':
        return <SubjectBankPage subjectSlug="reading-writing" onNavigate={navigate} />;
      case 'question-bank-math':
        return <SubjectBankPage subjectSlug="math" onNavigate={navigate} />;
      case 'vocabulary':
      case 'vocabulary/dashboard':
        return <VocabularyPage subTab="dashboard" onNavigate={navigate} />;
      case 'vocabulary/learn':
        return <VocabularyPage subTab="learn" onNavigate={navigate} />;
      case 'vocabulary/practice':
        return <VocabularyPage subTab="practice" onNavigate={navigate} />;
      case 'vocabulary/flashcards':
        return <VocabularyPage subTab="flashcards" onNavigate={navigate} />;
      case 'vocabulary/matching':
        return <VocabularyPage subTab="matching" onNavigate={navigate} />;
      case 'vocabulary/my-words':
        return <VocabularyPage subTab="my-words" onNavigate={navigate} />;
      case 'vocabulary/progress':
        return <VocabularyPage subTab="progress" onNavigate={navigate} />;
      case 'rush':
        return (
          <RushPage
            focusMode={rushFocusMode}
            onFocusModeChange={setRushFocusMode}
            onActiveSessionChange={setActiveRushSession}
          />
        );
      case 'tests':
        return <FullLengthTestsPage onNavigate={navigate} />;
      case 'progress':
        return <ProgressPage onNavigate={navigate} />;
      case 'saved':
        return <SavedQuestionsPage />;
      case 'planner':
        return <StudyPlannerPage />;
      case 'student-grades':
        return <OurStudentsGradesPage />;
      case 'terms':
        return <LegalDocumentPage doc="terms" onNavigate={navigate} />;
      case 'privacy':
        return <LegalDocumentPage doc="privacy" onNavigate={navigate} />;
      case 'refund-policy':
        return <LegalDocumentPage doc="refund-policy" onNavigate={navigate} />;
      case 'contact':
        return <LegalDocumentPage doc="contact" onNavigate={navigate} />;
      case 'referral':
        return <ReferralPage onNavigate={navigate} />;
      case 'settings':
        return <AccountSettingsPage onNavigate={navigate} />;
      case 'subscribe':
        return <SubscribePage onNavigate={navigate} />;
      case 'payment-result':
        return <PaymentResultPage paymentId={paymentResultId} onNavigate={navigate} />;
      case 'admin':
        return <AdminDashboardPage onNavigate={navigate} />;
      case 'not-found':
        return <NotFoundPage onNavigate={navigate} />;
      case 'review-bank':
        return profile?.role === 'admin' ? (
          <ReviewBankHomePage onNavigate={navigate} />
        ) : (
          <DashboardPage onNavigate={navigate} />
        );
      case 'review-bank-rw':
      case 'review-bank-math':
        return profile?.role === 'admin' ? (
          <SubjectBankPage
            key={effectiveRoute}
            subjectSlug={effectiveRoute === 'review-bank-rw' ? 'reading-writing' : 'math'}
            onNavigate={navigate}
            reviewMode
          />
        ) : (
          <DashboardPage onNavigate={navigate} />
        );
      default:
        return <DashboardPage onNavigate={navigate} />;
    }
  };

  const isFocusActive = activeRoute === 'rush' && rushFocusMode;
  // Unverified students can use the site; the verify dialog only opens on demand
  // (free trial / Premium checkout) via the 'satly:verify-email-required' event.
  const isEmailUnverified = Boolean(firebaseUser && profile && !securityStatus.emailVerified);
  const needsEmailVerification = isEmailUnverified && verifyPromptOpen;
  const needsEmailLoginVerify = Boolean(
    firebaseUser &&
      profile &&
      !needsEmailVerification &&
      securityStatus.requiresEmailLoginVerify
  );
  const needsAdminTwoFactor = Boolean(
    firebaseUser &&
      profile?.role === 'admin' &&
      !needsEmailVerification &&
      !needsEmailLoginVerify &&
      securityStatus.requiresTwoFactor
  );
  const needsAdminGate = Boolean(
    firebaseUser &&
      profile?.role === 'admin' &&
      !needsEmailVerification &&
      !needsEmailLoginVerify &&
      !needsAdminTwoFactor &&
      securityStatus.requiresAdminGate
  );

  useEffect(() => {
    const open = () => setVerifyPromptOpen(true);
    window.addEventListener('satly:verify-email-required', open);
    return () => window.removeEventListener('satly:verify-email-required', open);
  }, []);

  useEffect(() => {
    if (!isEmailUnverified) setVerifyPromptOpen(false);
  }, [isEmailUnverified]);

  const handleCheckVerified = async () => {
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyMessage(null);
    try {
      const ok = await refreshEmailVerification();
      if (!ok) {
        setVerifyError(
          'Your email is not verified yet. Open the verification link in your inbox and click Check Again.'
        );
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to check verification status.');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyMessage(null);
    try {
      await resendVerificationEmail();
      setVerifyMessage(`A fresh verification link was sent to ${profile?.email}.`);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleVerifyEmailLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = emailLoginCode.replace(/\D/g, '');
    if (clean.length !== 6) return;
    setEmailLoginBusy(true);
    setEmailLoginError(null);
    setEmailLoginMessage(null);
    try {
      await verifyEmailLoginCode(clean);
      setEmailLoginCode('');
    } catch (err) {
      setEmailLoginError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setEmailLoginBusy(false);
    }
  };

  const handleResendEmailLoginCode = async () => {
    setEmailLoginBusy(true);
    setEmailLoginError(null);
    setEmailLoginMessage(null);
    try {
      await resendEmailLoginCode();
      setEmailLoginMessage(`A fresh 6-digit verification code was sent to ${profile?.email}.`);
    } catch (err) {
      setEmailLoginError(err instanceof Error ? err.message : 'Could not resend verification code.');
    } finally {
      setEmailLoginBusy(false);
    }
  };

  const handleVerifyTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorCode.trim()) return;
    setTwoFactorBusy(true);
    setTwoFactorError(null);
    try {
      await verifyAdminTwoFactor(twoFactorCode.trim());
      setTwoFactorCode('');
    } catch (err) {
      setTwoFactorError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleVerifyWithPasskey = async () => {
    setTwoFactorBusy(true);
    setTwoFactorError(null);
    try {
      await verifyAdminPasskey();
      setTwoFactorCode('');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      setTwoFactorError(
        name === 'NotAllowedError' || name === 'AbortError'
          ? 'Passkey prompt was cancelled or timed out. Try again or use your authenticator code.'
          : err instanceof Error
            ? err.message
            : 'Passkey verification failed.'
      );
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const handleVerifyAdminGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminGateCode.trim()) return;
    setAdminGateBusy(true);
    setAdminGateError(null);
    try {
      await verifyAdminGate(adminGateCode.trim());
      setAdminGateCode('');
    } catch (err) {
      setAdminGateError(
        err instanceof Error ? err.message : 'Invalid administrator access code.'
      );
    } finally {
      setAdminGateBusy(false);
    }
  };

  // Signed-out visitors on the bare home address get the public landing page; everyone else gets
  // the app as before. Until Firebase reports sign-in state there, show a plain loading screen so
  // signed-in students don't see the landing page flash by.
  const showLanding = shouldShowLanding({
    authResolved,
    signedIn: Boolean(firebaseUser),
    route: activeRoute,
    hash: locationHash,
  });
  const waitingForHome = isWaitingForHomeDecision({
    authResolved,
    route: activeRoute,
    hash: locationHash,
  });

  return (
    <>
      {showLanding ? (
        <LandingPage onNavigate={navigate} />
      ) : waitingForHome ? (
        <div
          role="status"
          className="min-h-screen flex items-center justify-center bg-white dark:bg-slate-950 text-sm text-slate-500 dark:text-slate-400"
        >
          Loading…
        </div>
      ) : (
      <SidebarLayout activeRoute={activeRoute} onNavigate={navigate} focusMode={isFocusActive}>
        {billingNotice && (
          <div
            className={`max-w-7xl mx-auto mb-4 rounded-xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
              billingNotice === 'canceled'
                ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                : isPremium
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300'
            }`}
          >
            <span>
              {billingNotice === 'canceled'
                ? 'Checkout was canceled or did not complete. Your subscription was not changed.'
                : isPremium
                ? 'Payment confirmed on the server — SatlyPrep Pro is now active on your account.'
                : 'Returned from checkout. Waiting for server payment webhook confirmation — Premium activates automatically once verified.'}
            </span>
            <button
              type="button"
              onClick={() => setBillingNotice(null)}
              aria-label="Dismiss billing notice"
              className="p-1 rounded-lg opacity-70 hover:opacity-100 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <PageErrorBoundary resetKey={activeRoute}>
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24 text-sm opacity-60">Loading…</div>
            }
          >
            {renderPage()}
          </Suspense>
        </PageErrorBoundary>
      </SidebarLayout>
      )}
      <AuthModal />
      <TrialActivationModal />
      {!needsEmailVerification && !needsEmailLoginVerify && (
        <UpgradePromptModal onNavigate={navigate} />
      )}
      {!needsEmailVerification &&
        !needsEmailLoginVerify &&
        activeRoute !== 'terms' &&
        activeRoute !== 'privacy' &&
        activeRoute !== 'refund-policy' &&
        activeRoute !== 'contact' && (
          <LegalAcceptanceModal />
        )}
      {!showLanding &&
        !waitingForHome &&
        !needsEmailVerification &&
        !needsEmailLoginVerify &&
        !needsAdminTwoFactor &&
        !needsAdminGate &&
        !legalStatus?.needsAcceptance && (
        <>
          <PageErrorBoundary variant="silent">
            <Suspense fallback={null}>
              <DailyChallengePopup />
            </Suspense>
          </PageErrorBoundary>
          <StudentOnboardingModal />
          <CustomSurveyPopupModal />
          <NewsPopupModal onNavigate={navigate} />
        </>
      )}

      {/* Email Verification Gate */}
      {needsEmailVerification && (
        <div className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="verify-email-title"
            className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="verify-email-title"
                  className="text-base font-display font-bold text-slate-900 dark:text-white"
                >
                  Verify Your Email Address
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Required to start your free trial or buy Premium
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-semibold text-slate-900 dark:text-white">{profile?.email}</span>.
              Click the link in your inbox (check spam if missing), then click below to continue.
            </p>

            {verifyMessage && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{verifyMessage}</span>
              </div>
            )}

            {verifyError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {verifyError}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={verifyBusy}
                onClick={handleCheckVerified}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className={`h-4 w-4 ${verifyBusy ? 'animate-spin' : ''}`} />
                <span>I&apos;ve Verified My Email — Continue</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleResendVerification}
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={() => setVerifyPromptOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Not now
                </button>
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={signOut}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Email Sign-In 6-Digit Verification Challenge Modal */}
      {needsEmailLoginVerify && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="verify-email-login-title"
            onSubmit={handleVerifyEmailLoginSubmit}
            className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="verify-email-login-title"
                  className="text-base font-display font-bold text-slate-900 dark:text-white"
                >
                  Verify Your Email Sign-In
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter the 6-digit code sent to {profile?.email}
                </p>
              </div>
            </div>

            {emailLoginMessage && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{emailLoginMessage}</span>
              </div>
            )}

            {emailLoginError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {emailLoginError}
              </div>
            )}

            <div>
              <label htmlFor="email-login-code" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                6-Digit Verification Code
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="email-login-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  maxLength={6}
                  value={emailLoginCode}
                  onChange={(e) => setEmailLoginCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-base font-mono tracking-[0.25em]"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={emailLoginBusy || emailLoginCode.length !== 6}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {emailLoginBusy ? 'Verifying...' : 'Verify & Continue'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={emailLoginBusy}
                  onClick={handleResendEmailLoginCode}
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Resend Code
                </button>
                <button
                  type="button"
                  disabled={emailLoginBusy}
                  onClick={signOut}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Administrator 2FA Verification Challenge Modal */}
      {needsAdminTwoFactor && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-2fa-challenge-title"
            onSubmit={handleVerifyTwoFactorSubmit}
            className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="admin-2fa-challenge-title"
                  className="text-base font-display font-bold text-slate-900 dark:text-white"
                >
                  Administrator 2FA Verification
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter the 6-digit authenticator code for {profile?.email}
                </p>
              </div>
            </div>

            {twoFactorError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {twoFactorError}
              </div>
            )}

            {(securityStatus.passkeysRegistered ?? 0) > 0 && (
              <>
                <button
                  type="button"
                  disabled={twoFactorBusy}
                  onClick={handleVerifyWithPasskey}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/40 disabled:opacity-50 text-violet-700 dark:text-violet-300 text-xs font-semibold transition-colors"
                >
                  <Fingerprint className="h-4 w-4" />
                  <span>{twoFactorBusy ? 'Waiting for passkey...' : 'Use passkey (Windows Hello, Touch ID)'}</span>
                </button>
                <div className="flex items-center gap-3 text-[11px] text-slate-400">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span>or enter a code</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              </>
            )}

            <div>
              <label htmlFor="admin-two-factor-code" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Authenticator Code or Recovery Backup Code
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-two-factor-code"
                  type="text"
                  required
                  autoFocus
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tracking-wider"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={twoFactorBusy || twoFactorCode.trim().length < 6}
                className="flex-1 py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {twoFactorBusy ? 'Verifying...' : 'Verify & Continue'}
              </button>
              <button
                type="button"
                disabled={twoFactorBusy}
                onClick={signOut}
                className="inline-flex items-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Administrator Session Access Code Gate Modal */}
      {needsAdminGate && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-session-gate-title"
            onSubmit={handleVerifyAdminGateSubmit}
            className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <h2
                  id="admin-session-gate-title"
                  className="text-base font-display font-bold text-slate-900 dark:text-white"
                >
                  Begin Administrator Session
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter the administrator access code for {profile?.email}
                </p>
              </div>
            </div>

            {adminGateError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {adminGateError}
              </div>
            )}

            <div>
              <label
                htmlFor="admin-gate-code-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Administrator Access Code
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-gate-code-input"
                  type="password"
                  autoComplete="off"
                  required
                  autoFocus
                  value={adminGateCode}
                  onChange={(e) => setAdminGateCode(e.target.value)}
                  placeholder="Enter access code"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tracking-widest"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={adminGateBusy || adminGateCode.trim().length < 4}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {adminGateBusy ? 'Verifying...' : 'Unlock Admin Session'}
              </button>
              <button
                type="button"
                disabled={adminGateBusy}
                onClick={signOut}
                className="inline-flex items-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingNavRoute && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !endingRushEarly && setPendingNavRoute(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="flash-leave-title"
            className="modal-panel w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Zap className="h-4 w-4" />
                </div>
                <h2
                  id="flash-leave-title"
                  className="text-base font-display font-bold text-slate-900 dark:text-white"
                >
                  Active FLASH Session
                </h2>
              </div>
              <button
                type="button"
                disabled={endingRushEarly}
                onClick={() => setPendingNavRoute(null)}
                aria-label="Stay in FLASH session"
                className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                You are still in a FLASH session. Do you want to leave?
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Leaving keeps your session paused so you can resume later, or end early to submit and view your results.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={endingRushEarly}
                onClick={() => setPendingNavRoute(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Stay
              </button>
              <button
                type="button"
                disabled={endingRushEarly}
                onClick={handleEndFlashEarly}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {endingRushEarly ? 'Ending...' : 'End Early'}
              </button>
              <button
                type="button"
                disabled={endingRushEarly}
                onClick={handleLeaveFlash}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Session Inactivity Warning Popout */}
      {firebaseUser && sessionTimeoutWarningSeconds !== null && (() => {
        const isAdminSession = profile?.role === 'admin';
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="session-timeout-warning-title"
              className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="session-timeout-warning-title"
                    className="text-base font-display font-bold text-slate-900 dark:text-white"
                  >
                    {isAdminSession ? 'Session About to Time Out' : 'Page Refresh Due to Inactivity'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isAdminSession
                      ? 'Signing out due to inactivity in '
                      : 'Refreshing page due to inactivity in '}
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {sessionTimeoutWarningSeconds}s
                    </span>
                  </p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isAdminSession ? (
                  <>
                    For your account security, you will be signed out automatically when the timer reaches zero. Choose{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">Stay Signed In</span> to keep working.
                  </>
                ) : (
                  <>
                    You have been inactive for a while. The page will refresh automatically when the timer reaches zero (you will remain signed in). Choose{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">Stay Active</span> to continue without refreshing.
                  </>
                )}
              </p>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={extendingSession}
                  onClick={async () => {
                    setExtendingSession(true);
                    try {
                      await extendActiveSession();
                    } finally {
                      setExtendingSession(false);
                    }
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  {extendingSession
                    ? 'Extending...'
                    : isAdminSession
                    ? 'Stay Signed In'
                    : 'Stay Active'}
                </button>
                {isAdminSession ? (
                  <button
                    type="button"
                    disabled={extendingSession}
                    onClick={signOut}
                    className="inline-flex items-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out Now</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={extendingSession}
                    onClick={() => {
                      try {
                        window.localStorage.setItem('satly_last_activity_at', String(Date.now()));
                      } catch {
                        // Ignore storage errors
                      }
                      window.location.reload();
                    }}
                    className="inline-flex items-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh Now</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Session Timed Out Popout */}
      {!firebaseUser && sessionTimedOutNotice && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={dismissSessionTimedOutNotice}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="session-timed-out-title"
            className="modal-panel w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="session-timed-out-title"
                    className="text-base font-display font-bold text-slate-900 dark:text-white"
                  >
                    Session Timed Out
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sign in again to continue your SAT prep
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissSessionTimedOutNotice}
                aria-label="Close session timeout notice"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {sessionTimedOutNotice}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                Sign In Again
              </button>
              <button
                type="button"
                onClick={dismissSessionTimedOutNotice}
                className="py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <PageErrorBoundary variant="shell">
        <AuthProvider>
          <SatlyShell />
        </AuthProvider>
      </PageErrorBoundary>
    </ThemeProvider>
  );
}
