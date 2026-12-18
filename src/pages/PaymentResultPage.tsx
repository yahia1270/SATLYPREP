import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';

interface PaymentResultPageProps {
  paymentId: number | null;
  onNavigate: (route: NavRoute) => void;
}

interface PaymentStatusResponse {
  payment: {
    id: number;
    planId: string;
    billingType: 'one_time' | 'recurring';
    amountCents: number;
    currency: string;
    status: 'pending' | 'succeeded' | 'failed' | 'refunded' | 'refund_required' | string;
    paymentMethod: string;
    description: string;
    paymobOrderId?: string | null;
    paymobTransactionId?: string | null;
    paymobSubscriptionId?: string | null;
    specialReference?: string | null;
    paidAt?: string | null;
    createdAt: string;
  };
  subscription: {
    plan: 'free' | 'premium';
    planId?: string;
    billingType?: 'one_time' | 'recurring';
    status: string;
    autoRenew?: boolean;
    currentPeriodEnd?: string | null;
    gracePeriodEndsAt?: string | null;
  };
  isPremium: boolean;
  inGracePeriod: boolean;
}

const MAX_AUTO_POLLS = 8;

export function PaymentResultPage({ paymentId, onNavigate }: PaymentResultPageProps) {
  const {
    profile,
    loading: authLoading,
    apiFetch,
    refreshAccount,
    openAuthModal,
    signInWithGoogle,
  } = useAuth();

  const [data, setData] = useState<PaymentStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [reconcileFeedback, setReconcileFeedback] = useState<string | null>(null);

  const fetchStatus = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!profile || !paymentId) {
        setLoading(false);
        return;
      }
      if (!opts.silent) {
        setRefreshing(true);
      }
      setError(null);
      try {
        const res = await apiFetch<PaymentStatusResponse>(`/api/payments/${paymentId}/status`);
        setData(res);
        if (res.payment.status === 'succeeded' || res.isPremium) {
          void refreshAccount();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to verify payment status.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, paymentId, profile, refreshAccount]
  );

  const handleReconcile = useCallback(async () => {
    if (!profile || !paymentId) return;
    setReconciling(true);
    setError(null);
    setReconcileFeedback(null);
    try {
      const res = await apiFetch<PaymentStatusResponse & { message?: string }>(
        `/api/payments/${paymentId}/reconcile`,
        { method: 'POST' }
      );
      setData(res);
      if (res.message) {
        setReconcileFeedback(res.message);
      }
      if (res.payment.status === 'succeeded' || res.isPremium) {
        void refreshAccount();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment reconciliation failed.');
    } finally {
      setReconciling(false);
    }
  }, [apiFetch, paymentId, profile, refreshAccount]);

  useEffect(() => {
    if (authLoading) return;
    if (!profile || !paymentId) {
      setLoading(false);
      return;
    }
    void fetchStatus();
  }, [authLoading, fetchStatus, paymentId, profile]);

  // Poll briefly while the payment provider's webhook confirms the payment
  useEffect(() => {
    if (!profile || !paymentId) return;
    if (data?.payment.status !== 'pending') return;
    if (pollCount >= MAX_AUTO_POLLS) return;

    const timer = window.setTimeout(() => {
      setPollCount((c) => c + 1);
      void fetchStatus({ silent: true });
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [data?.payment.status, fetchStatus, paymentId, pollCount, profile]);

  if (authLoading || (loading && profile && paymentId)) {
    return (
      <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
        <Loader2 className="h-9 w-9 text-blue-600 animate-spin mx-auto" />
        <div className="space-y-1">
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            Verifying Your Payment...
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Checking your payment status.
          </p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-5">
        <div className="h-12 w-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            Sign in to View Payment Status
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            For your security, payment verification requires an authenticated session matching the account that started checkout.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => openAuthModal('signin')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <span>Continue with Google</span>
          </button>
        </div>
      </div>
    );
  }

  if (!paymentId || error) {
    return (
      <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5">
        <div className="h-12 w-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <XCircle className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            {paymentId ? 'Unable to Load Payment' : 'Missing Payment Reference'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {error || 'We could not find a valid payment reference in this URL.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Account &amp; Billing
          </button>
          <button
            type="button"
            onClick={() => onNavigate('subscribe')}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            View Plans
          </button>
        </div>
      </div>
    );
  }

  const payment = data?.payment;
  const sub = data?.subscription;
  const status = payment?.status || 'pending';
  const amountDisplay = payment
    ? `${(payment.amountCents / 100).toLocaleString(undefined, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })} ${(payment.currency || 'EGP').toUpperCase()}`
    : '';

  const periodEndFormatted = sub?.currentPeriodEnd
    ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <div className="max-w-2xl mx-auto mt-6 space-y-6 pb-12">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
        {/* Status Banner */}
        {status === 'succeeded' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Crown className="h-3.5 w-3.5 text-amber-500" />
                <span>Payment Verified</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                Payment Confirmed — SatlyPrep Pro Active
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Your Premium membership has been verified and activated on your account.
              </p>
            </div>
          </div>
        ) : status === 'pending' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                Awaiting Confirmation
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                Payment Verification in Progress
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                We are waiting for payment confirmation. Premium activates automatically once verified. For payment issues, contact satlysupport@gmail.com.
              </p>
            </div>
          </div>
        ) : status === 'refund_required' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <CreditCard className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Discount No Longer Available
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                Payment Received — Refund Pending
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Your discount reservation expired before this payment completed, so Premium was not activated and this payment will be refunded. You have not been charged again. Contact satlysupport@gmail.com with any questions.
              </p>
            </div>
          </div>
        ) : status === 'refunded' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <CreditCard className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Transaction Refunded
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                Payment Refunded
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                This transaction has been refunded and associated Premium access has been revoked.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <XCircle className="h-6 w-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                Payment Not Completed
              </span>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                Payment Failed or Canceled
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Your payment did not complete and no Premium upgrade was applied. You can retry checkout anytime.
              </p>
            </div>
          </div>
        )}

        {/* Payment Details */}
        {payment && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Plan</span>
              <span className="font-semibold text-slate-900 dark:text-white text-right">
                {payment.description.replace(/ (\(|days )via Paymob\)/, (_, a) => (a === '(' ? '' : ' days)')).trim()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Billing Model</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {payment.billingType === 'recurring'
                  ? 'Automatic Recurring Subscription'
                  : 'One-Time Payment'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Amount</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {amountDisplay}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Payment Status</span>
              <span className="font-semibold uppercase tracking-wide text-slate-900 dark:text-white">
                {payment.status}
              </span>
            </div>
            {periodEndFormatted && data?.isPremium && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {sub?.autoRenew ? 'Next Renewal Date' : 'Access Valid Through'}
                </span>
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {periodEndFormatted}
                </span>
              </div>
            )}
            {payment.specialReference && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Reference</span>
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {payment.specialReference}
                </span>
              </div>
            )}
          </div>
        )}

        {reconcileFeedback && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 p-3.5 text-xs text-blue-800 dark:text-blue-200">
            {reconcileFeedback}
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {status === 'pending' || status === 'failed' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={reconciling || refreshing}
                onClick={handleReconcile}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reconciling ? 'animate-spin' : ''}`} />
                <span>{reconciling ? 'Verifying...' : 'Verify Payment'}</span>
              </button>
              <button
                type="button"
                disabled={refreshing || reconciling}
                onClick={() => void fetchStatus()}
                className="inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Checking...' : 'Refresh'}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              View Billing &amp; History
            </button>
          )}

          {status === 'succeeded' ? (
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <span>Go to Dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : status !== 'pending' ? (
            <button
              type="button"
              onClick={() => onNavigate('subscribe')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <span>Try Again</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              <span>Continue to Dashboard</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
