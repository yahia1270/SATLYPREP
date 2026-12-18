import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Globe,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCurrency } from '../hooks/useCurrency.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { PENDING_PROMO_STORAGE_KEY } from '../components/NewsPopupModal.tsx';
import { normalizeDiscountCode } from '../lib/discountCodes.ts';
import { checkoutCurrencyOptions, resolveCheckoutCurrency, type CheckoutCurrency } from '../lib/checkoutCurrency.ts';
import { formatUsd } from '../lib/paddlePricing.ts';
import { openPaddleCheckout } from '../lib/paddleClient.ts';
import { IMMEDIATE_ACCESS_CONSENT_TEXT } from '../lib/legal.ts';
import {
  getApprovedExamDatePlans,
  getDurationPlans,
  getRecurringPlans,
  getStartingPriceEgp,
  resolveSubscriptionPlan,
  type BillingType,
} from '../lib/subscriptionPlans.ts';

interface SubscribePageProps {
  onNavigate: (route: NavRoute) => void;
}

export function SubscribePage({ onNavigate }: SubscribePageProps) {
  const {
    profile,
    subscription,
    isPremium,
    paymobConfigured,
    recurringConfigured,
    monthlyPriceEgp,
    paddle,
    apiFetch,
    refreshAccount,
    refreshPricing,
    openTrialModal,
    signInWithGoogle,
  } = useAuth();

  useEffect(() => {
    refreshPricing();
  }, [refreshPricing]);

  const durationPlans = useMemo(
    () => getDurationPlans(monthlyPriceEgp),
    [monthlyPriceEgp]
  );
  const approvedExams = useMemo(
    () => getApprovedExamDatePlans(new Date(), monthlyPriceEgp),
    [monthlyPriceEgp]
  );
  const startingPriceEgp = useMemo(
    () => getStartingPriceEgp(new Date(), monthlyPriceEgp),
    [monthlyPriceEgp]
  );

  const [selectedKey, setSelectedKey] = useState<string>('1m');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  // Checkout cancellation step: an unticked box the buyer must tick (see IMMEDIATE_ACCESS_CONSENT_TEXT).
  const [immediateAccessConsent, setImmediateAccessConsent] = useState(false);
  const { price, isConverted, currency: visitorCurrency } = useCurrency();

  // Two ways to pay: Paymob in EGP and, when it is set up, Paddle in USD. The EGP option is only
  // offered to visitors whose detected currency is EGP (see checkoutCurrencyOptions).
  const usdMonthlyPrice = paddle.enabled ? paddle.monthlyPriceUsd : null;
  const [payInChoice, setPayInChoice] = useState<CheckoutCurrency | null>(null);
  const payInOptions = checkoutCurrencyOptions(visitorCurrency, Boolean(usdMonthlyPrice));
  const payIn: CheckoutCurrency = resolveCheckoutCurrency(payInOptions, payInChoice);
  const payInUsd = payIn === 'USD';
  // Auto-renewing plans (Paddle catalog prices) when the server sells them; else one-time passes.
  const usdSubscriptionPlans = paddle.enabled && paddle.mode === 'subscription' ? paddle.subscriptionPlans : null;
  const usdRecurring = payInUsd && usdSubscriptionPlans !== null;
  const usdPlansByKey = useMemo(() => {
    const table: Record<string, { price: number; monthly?: number; months?: number; trialDays?: number }> = {};
    if (usdSubscriptionPlans) {
      for (const plan of usdSubscriptionPlans) {
        const priceUsd = plan.amountCents / 100;
        table[plan.key] = {
          price: priceUsd,
          monthly: Math.round((priceUsd / plan.months) * 100) / 100,
          months: plan.months,
          trialDays: plan.trialDays,
        };
      }
      return table;
    }
    if (!usdMonthlyPrice) return table;
    for (const plan of getDurationPlans(usdMonthlyPrice)) {
      table[plan.key] = { price: plan.priceEgp, monthly: plan.monthlyEquivalentEgp };
    }
    for (const exam of getApprovedExamDatePlans(new Date(), usdMonthlyPrice)) {
      table[exam.key] = { price: exam.priceEgp };
    }
    return table;
  }, [usdMonthlyPrice, usdSubscriptionPlans]);
  // Exam passes and plans without a Paddle price aren't sold as auto-renewing plans.
  useEffect(() => {
    if (usdRecurring && !usdPlansByKey[selectedKey]) {
      const first = Object.keys(usdPlansByKey)[0];
      if (first) setSelectedKey(first);
    }
  }, [usdRecurring, usdPlansByKey, selectedKey]);
  const visibleDurationPlans = usdRecurring ? durationPlans.filter((plan) => usdPlansByKey[plan.key]) : durationPlans;
  const usdMonthlyBase = usdPlansByKey['1m']?.price ?? null;
  const renewalPeriod = (months: number) => (months === 1 ? 'month' : months === 12 ? 'year' : `${months} months`);
  /** Price of a plan in the checkout currency (USD from Paddle settings, else EGP / converted). */
  const planPrice = (key: string, egp: number) =>
    payInUsd && usdPlansByKey[key] ? formatUsd(usdPlansByKey[key].price) : price(egp);
  const planMonthly = (key: string, egp: number) =>
    payInUsd && usdPlansByKey[key]?.monthly !== undefined
      ? formatUsd(Math.round(usdPlansByKey[key].monthly! * 100) / 100)
      : price(egp);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [discountInput, setDiscountInput] = useState('');
  const [discountValidating, setDiscountValidating] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [appliedDiscount, setAppliedDiscount] = useState<{
    code: string;
    description: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    originalPriceEgp: number;
    discountAmountEgp: number;
    finalPriceEgp: number;
  } | null>(null);

  const selectedPlan = useMemo(
    () =>
      resolveSubscriptionPlan(selectedKey, new Date(), monthlyPriceEgp, 'one_time') ||
      resolveSubscriptionPlan('1m', new Date(), monthlyPriceEgp, 'one_time')!,
    [selectedKey, monthlyPriceEgp]
  );

  // Auto-fill and validate any promo code forwarded from a News / Promo pop-up CTA
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let pendingCode = '';
    try {
      pendingCode = normalizeDiscountCode(
        window.localStorage.getItem(PENDING_PROMO_STORAGE_KEY) || ''
      );
      if (pendingCode) {
        window.localStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
      }
    } catch {
      pendingCode = '';
    }
    if (!pendingCode) return;

    setDiscountInput(pendingCode);
    setDiscountError(null);
    if (!profile) {
      setNotice(`Promo code ${pendingCode} pre-filled below. Sign in and click Apply to claim it.`);
      return;
    }

    let cancelled = false;
    setDiscountValidating(true);
    (async () => {
      try {
        const res = await apiFetch<{
          discount: {
            code: string;
            description: string;
            discountType: 'percent' | 'fixed';
            discountValue: number;
          };
          pricing: {
            originalPriceEgp: number;
            discountAmountEgp: number;
            finalPriceEgp: number;
          };
        }>('/api/account/billing/validate-discount', {
          method: 'POST',
          body: JSON.stringify({ code: pendingCode, planKey: selectedPlan.key }),
        });
        if (!cancelled) {
          setDiscountInput(res.discount.code);
          setAppliedDiscount({
            code: res.discount.code,
            description: res.discount.description,
            discountType: res.discount.discountType,
            discountValue: res.discount.discountValue,
            originalPriceEgp: res.pricing.originalPriceEgp,
            discountAmountEgp: res.pricing.discountAmountEgp,
            finalPriceEgp: res.pricing.finalPriceEgp,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setDiscountError(err instanceof Error ? err.message : 'Invalid discount code.');
        }
      } finally {
        if (!cancelled) {
          setDiscountValidating(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [apiFetch, profile, selectedPlan.key]);

  // Auto-revalidate active promo code when user switches One-Time plans
  const activePromoCode = appliedDiscount?.code ?? null;
  useEffect(() => {
    if (!activePromoCode || !profile) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{
          discount: {
            code: string;
            description: string;
            discountType: 'percent' | 'fixed';
            discountValue: number;
          };
          pricing: {
            originalPriceEgp: number;
            discountAmountEgp: number;
            finalPriceEgp: number;
          };
        }>('/api/account/billing/validate-discount', {
          method: 'POST',
          body: JSON.stringify({ code: activePromoCode, planKey: selectedPlan.key }),
        });
        if (!cancelled) {
          setAppliedDiscount({
            code: res.discount.code,
            description: res.discount.description,
            discountType: res.discount.discountType,
            discountValue: res.discount.discountValue,
            originalPriceEgp: res.pricing.originalPriceEgp,
            discountAmountEgp: res.pricing.discountAmountEgp,
            finalPriceEgp: res.pricing.finalPriceEgp,
          });
          setDiscountError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setAppliedDiscount(null);
          setDiscountError(
            err instanceof Error
              ? err.message
              : `Code ${activePromoCode} is not eligible for ${selectedPlan.label}.`
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activePromoCode, apiFetch, profile, selectedPlan.key, selectedPlan.label]);

  const handleApplyDiscount = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    const clean = normalizeDiscountCode(discountInput);
    if (!clean) {
      setDiscountError('Enter a discount code first.');
      return;
    }
    setDiscountValidating(true);
    setDiscountError(null);
    setError(null);
    try {
      const res = await apiFetch<{
        discount: {
          code: string;
          description: string;
          discountType: 'percent' | 'fixed';
          discountValue: number;
        };
        pricing: {
          originalPriceEgp: number;
          discountAmountEgp: number;
          finalPriceEgp: number;
        };
      }>('/api/account/billing/validate-discount', {
        method: 'POST',
        body: JSON.stringify({ code: clean, planKey: selectedPlan.key }),
      });
      setDiscountInput(res.discount.code);
      setAppliedDiscount({
        code: res.discount.code,
        description: res.discount.description,
        discountType: res.discount.discountType,
        discountValue: res.discount.discountValue,
        originalPriceEgp: res.pricing.originalPriceEgp,
        discountAmountEgp: res.pricing.discountAmountEgp,
        finalPriceEgp: res.pricing.finalPriceEgp,
      });
    } catch (err) {
      setAppliedDiscount(null);
      setDiscountError(err instanceof Error ? err.message : 'Invalid discount code.');
    } finally {
      setDiscountValidating(false);
    }
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscount(null);
    setDiscountInput('');
    setDiscountError(null);
  };

  const finalPriceEgp = appliedDiscount ? appliedDiscount.finalPriceEgp : selectedPlan.priceEgp;
  // Discount codes are priced in EGP, so they only apply to the Paymob checkout.
  const isFreeWithCode = !payInUsd && Boolean(appliedDiscount && finalPriceEgp === 0);
  const canPayOnlineForMode = payInUsd || paymobConfigured;
  const finalPriceUsd = usdPlansByKey[selectedPlan.key]?.price ?? null;
  const shownDiscount = payInUsd ? null : appliedDiscount;
  const selectedUsd = usdPlansByKey[selectedPlan.key];
  const selectedMonths = selectedUsd?.months ?? 1;
  // The server makes the final call (one free trial per person); this is what the student can expect.
  const showsUsdTrial =
    usdRecurring && Boolean(selectedUsd?.trialDays) && Boolean(profile && !profile.trialUsed && profile.trialEligible !== false);

  const handlePaddleCheckout = async () => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    if (!paddle.enabled) return;
    if (!immediateAccessConsent) {
      setError('Please tick the box above the button to confirm your access can start right away.');
      return;
    }
    setCheckoutLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        paymentId: number;
        paddleTransactionId: string;
        trialDays?: number;
      }>('/api/payments/create', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan.key,
          billingType: usdRecurring ? 'recurring' : 'one_time',
          provider: 'paddle',
          immediateAccessConsent: true,
        }),
      });
      if (showsUsdTrial && !res.trialDays) {
        setNotice('Your free trial was already used, so this plan starts today and is charged at checkout.');
      }
      await openPaddleCheckout({
        environment: paddle.environment,
        clientToken: paddle.clientToken,
        transactionId: res.paddleTransactionId,
        successUrl: `${window.location.origin}/payment-result/${res.paymentId}`,
        email: profile.email,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start checkout. For payment issues, contact satlysupport@gmail.com.'
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handlePaymobCheckout = async () => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    if (!immediateAccessConsent) {
      setError('Please tick the box above the button to confirm your access can start right away.');
      return;
    }
    setCheckoutLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        paymentId?: number;
        checkoutUrl?: string;
        activatedDirectly?: boolean;
        message?: string;
      }>('/api/payments/create', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan.key,
          billingType: 'one_time',
          discountCode: appliedDiscount?.code ? appliedDiscount.code : undefined,
          immediateAccessConsent: true,
        }),
      });
      if (res.activatedDirectly) {
        await refreshAccount();
        setNotice(res.message || 'SatlyPrep Pro has been activated on your account!');
      } else if (res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start checkout. For payment issues, contact satlysupport@gmail.com.'
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleStartTrial = async () => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    setError(null);
    setNotice(null);
    openTrialModal(() => {
      setNotice('Your 3-Day Free Trial is now active! Enjoy unlimited SatlyPrep Pro access.');
    });
  };

  const supportSubject = encodeURIComponent(
    `SatlyPrep Payment Issue — ${selectedPlan.label} (${finalPriceEgp} EGP${
      appliedDiscount ? `, Code: ${appliedDiscount.code}` : ''
    })`
  );
  const supportBody = encodeURIComponent(
    `Hello SatlyPrep Support,\n\nI need help with a payment for SatlyPrep Pro.\n\nAccount Email: ${
      profile?.email || '(my account email)'
    }\nSelected Plan: ${selectedPlan.label}\nBilling Type: ${
      selectedPlan.billingType === 'recurring' ? 'Automatic Recurring' : 'One-Time Payment'
    }\nOriginal Price: ${selectedPlan.priceEgp} EGP${
      appliedDiscount
        ? `\nDiscount Code: ${appliedDiscount.code} (-${appliedDiscount.discountAmountEgp} EGP)`
        : ''
    }\nAmount Due: ${finalPriceEgp} EGP\n\nWhat went wrong:\n`
  );
  const mailtoHref = `mailto:satlysupport@gmail.com?subject=${supportSubject}&body=${supportBody}`;

  const expiresFormatted = selectedPlan.expiresAt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Dashboard</span>
          </button>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
          >
            <span>Account Settings</span>
          </button>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Crown className="h-4 w-4 text-amber-500" />
              <span>
                SatlyPrep Pro · Starting at{' '}
                {payInUsd && usdMonthlyPrice
                  ? formatUsd(Math.min(...Object.values(usdPlansByKey).map((p) => p.price)))
                  : price(startingPriceEgp)}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-1 text-balance">
              Pick your Pro plan
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {usdRecurring
                ? 'Plans renew automatically until you cancel. Cancel anytime in Account settings.'
                : 'Pay once. Nothing renews on its own.'}
            </p>
          </div>

          {isPremium && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
              <CheckCircle2 className="h-4 w-4" />
              <span>You already have SatlyPrep Pro</span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Plan Selectors */}
        <div className="lg:col-span-8 space-y-8">
          {/* 1, 3, 6, 12 Month Duration Plans */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Plans</span>
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {usdRecurring ? 'Renews automatically · Cancel anytime' : 'Pay once · No automatic renewals'}
              </span>
            </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                  {visibleDurationPlans.map((plan) => {
                    const isSelected = selectedKey === plan.key;
                    return (
                      <button
                        key={plan.key}
                        type="button"
                        onClick={() => setSelectedKey(plan.key)}
                        aria-pressed={isSelected}
                        className={`text-left rounded-2xl border p-4 transition-all flex flex-col justify-between gap-4 cursor-pointer ${
                          isSelected
                            ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/50 dark:bg-blue-950/30 dark:border-blue-500'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-display font-bold text-slate-900 dark:text-white">
                              {plan.title}
                            </span>
                            <span
                              className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </span>
                          </div>

                          {plan.badge && (
                            <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-1">
                              {plan.badge}
                            </p>
                          )}
                        </div>

                        <div>
                          {/* Four cards share one row on laptops, so the price steps down a size there to stay on one line. */}
                          <div className="text-2xl xl:text-xl 2xl:text-2xl font-display font-bold tabular-nums whitespace-nowrap text-slate-900 dark:text-white">
                            {planPrice(plan.key, plan.priceEgp)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                            {usdRecurring && usdPlansByKey[plan.key]
                              ? (() => {
                                  const usd = usdPlansByKey[plan.key];
                                  const months = usd.months ?? 1;
                                  const save =
                                    usdMonthlyBase && months > 1
                                      ? Math.round((1 - usd.price / (usdMonthlyBase * months)) * 100)
                                      : 0;
                                  return `${planMonthly(plan.key, plan.monthlyEquivalentEgp)}/mo · Renews every ${renewalPeriod(months)}${
                                    save > 0 ? ` · Save ${save}%` : ''
                                  }`;
                                })()
                              : `${planMonthly(plan.key, plan.monthlyEquivalentEgp)}/mo · ${plan.durationDays} days${
                                  plan.savingsPct > 0 ? ` · Save ${plan.savingsPct}%` : ''
                                }`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Specific Approved Exam-Date Passes (one-time; not sold as auto-renewing plans) */}
              {!usdRecurring && (
              <section className="space-y-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Pro until your SAT date</span>
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Price based on your test date
                  </span>
                </div>

                {approvedExams.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-500 dark:text-slate-400">
                    No SAT dates to pick right now. Choose a 1, 3, 6 or 12 month plan above.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {approvedExams.map((exam) => {
                      const isSelected = selectedKey === exam.key;
                      const isUserSavedExam = profile?.examDate === exam.date;
                      return (
                        <button
                          key={exam.key}
                          type="button"
                          onClick={() => setSelectedKey(exam.key)}
                          aria-pressed={isSelected}
                          className={`text-left rounded-2xl border p-4 transition-all flex items-center justify-between gap-4 cursor-pointer ${
                            isSelected
                              ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/50 dark:bg-blue-950/30 dark:border-blue-500'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-display font-bold text-slate-900 dark:text-white">
                                {exam.label}
                              </span>
                              {isUserSavedExam && (
                                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                  Your SAT date
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                              SAT test date · {exam.daysUntil}{' '}
                              {exam.daysUntil === 1 ? 'day' : 'days'} until exam · Reg. by{' '}
                              {exam.registrationDeadline}
                            </p>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div className="text-lg font-display font-bold tabular-nums text-slate-900 dark:text-white">
                                {planPrice(exam.key, exam.priceEgp)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Until test day
                              </div>
                            </div>
                            <span
                              className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
              )}
        </div>

        {/* Right: Order Summary & Payment Box */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 lg:sticky lg:top-6">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Your order
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Secure checkout
            </p>
          </div>

          {payInOptions.length > 1 && (
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Globe className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>Pay in</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Checkout currency"
                className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-1 text-xs font-semibold"
              >
                {payInOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={payIn === option}
                    onClick={() => {
                      setPayInChoice(option);
                      setError(null);
                    }}
                    className={`rounded-lg px-2 py-1.5 transition-colors ${
                      payIn === option
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {option === 'EGP' ? 'EGP' : 'US$'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Plan</span>
              <span className="font-semibold text-slate-900 dark:text-white text-right">
                {selectedPlan.label}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Payment</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                {usdRecurring ? `Renews every ${renewalPeriod(selectedMonths)}` : 'Pay once'}
              </span>
            </div>
            {showsUsdTrial && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Free trial</span>
                <span className="font-medium text-emerald-700 dark:text-emerald-300 text-right">
                  {selectedUsd?.trialDays} days, then charged
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">
                Pro until
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                {usdRecurring ? 'You cancel' : expiresFormatted}
              </span>
            </div>
            {shownDiscount && (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Full price</span>
                  <span className="font-mono line-through tabular-nums text-slate-500 dark:text-slate-400">
                    {price(shownDiscount.originalPriceEgp)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-emerald-600 dark:text-emerald-400">
                  <span className="font-medium">Discount ({shownDiscount.code})</span>
                  <span className="font-mono font-semibold tabular-nums">
                    -{price(shownDiscount.discountAmountEgp)}
                  </span>
                </div>
              </>
            )}
            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Total
              </span>
              <span className="text-2xl font-display font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {payInUsd && finalPriceUsd !== null ? formatUsd(finalPriceUsd) : price(finalPriceEgp)}
              </span>
            </div>
            {payInUsd && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
                {usdRecurring
                  ? `Charged by Paddle, our payment partner, every ${renewalPeriod(selectedMonths)} until you cancel. Prices are in US dollars, or your local currency in some countries, and sales tax or VAT for your country may be added at checkout.`
                  : 'Charged in US dollars by Paddle, our payment partner. Sales tax or VAT for your country may be added at checkout.'}
              </p>
            )}
            {!payInUsd && isConverted && finalPriceEgp > 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
                You’ll be charged {finalPriceEgp.toLocaleString()} EGP. The converted price is an
                estimate;{' '}
                <a
                  href="https://www.exchangerate-api.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  rates by Exchange Rate API
                </a>
                .
              </p>
            )}
          </div>

          {/* Discount Code Input (EGP checkout only) */}
          {payInUsd ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Discount codes can’t be used with US dollar checkout yet.
            </p>
          ) : (
          <div className="space-y-2">
            <label
              htmlFor="promo-code-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              <Tag className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>Discount code</span>
            </label>
            {appliedDiscount ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    {appliedDiscount.code}
                  </span>
                  <span className="text-emerald-700/80 dark:text-emerald-300/80 ml-1.5">
                    (-{price(appliedDiscount.discountAmountEgp)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveDiscount}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleApplyDiscount} className="flex items-center gap-2">
                <input
                  id="promo-code-input"
                  type="text"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. SAT25)"
                  maxLength={32}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs uppercase text-slate-900 dark:text-white placeholder:normal-case placeholder:font-sans placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={discountValidating || !discountInput.trim()}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  {discountValidating ? 'Checking...' : 'Apply'}
                </button>
              </form>
            )}
            {discountError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">{discountError}</p>
            )}
          </div>
          )}

          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Unlimited Question Bank practice &amp; analytics
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Unlimited FLASH timed sets
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Unlimited Saved Questions &amp; Mistake Review
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> Every practice test
            </li>
          </ul>

          <div className="space-y-2.5 pt-1">
            {profile && (isFreeWithCode || canPayOnlineForMode) && (
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={immediateAccessConsent}
                  onChange={(e) => setImmediateAccessConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  aria-describedby="checkout-immediate-access-note"
                />
                <span id="checkout-immediate-access-note">
                  {IMMEDIATE_ACCESS_CONSENT_TEXT.replace(' Refunds then follow the Refund Policy.', '')}{' '}
                  Refunds then follow the{' '}
                  <a
                    href="/#refund-policy"
                    target="_blank"
                    rel="noopener"
                    className="font-semibold text-blue-600 dark:text-blue-400 underline"
                  >
                    Refund Policy
                  </a>
                  .
                </span>
              </label>
            )}
            {!profile ? (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Sign in with Google to buy</span>
              </button>
            ) : isFreeWithCode ? (
              <button
                type="button"
                onClick={handlePaymobCheckout}
                disabled={checkoutLoading || !immediateAccessConsent}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {checkoutLoading ? 'Activating Free Access...' : 'Activate Free Access (0 EGP)'}
                </span>
              </button>
            ) : payInUsd ? (
              <button
                type="button"
                onClick={handlePaddleCheckout}
                disabled={checkoutLoading || finalPriceUsd === null || !immediateAccessConsent}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                <CreditCard className="h-4 w-4" />
                <span>
                  {checkoutLoading
                    ? 'Opening checkout...'
                    : usdRecurring
                    ? showsUsdTrial
                      ? `Start ${selectedUsd?.trialDays}-day free trial`
                      : `Subscribe (${finalPriceUsd !== null ? formatUsd(finalPriceUsd) : ''} USD)`
                    : `Continue to Payment (${finalPriceUsd !== null ? formatUsd(finalPriceUsd) : ''} USD)`}
                </span>
              </button>
            ) : canPayOnlineForMode ? (
              <button
                type="button"
                onClick={handlePaymobCheckout}
                disabled={checkoutLoading || !immediateAccessConsent}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                <CreditCard className="h-4 w-4" />
                <span>
                  {checkoutLoading
                    ? 'Redirecting to checkout...'
                    : `Continue to Payment (${finalPriceEgp.toLocaleString()} EGP)`}
                </span>
              </button>
            ) : (
              <a
                href={mailtoHref}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <Mail className="h-4 w-4" />
                <span>Activate via satlysupport@gmail.com</span>
              </a>
            )}

            {usdRecurring && profile && (
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {showsUsdTrial
                  ? `Free for ${selectedUsd?.trialDays} days, then ${finalPriceUsd !== null ? formatUsd(finalPriceUsd) : ''} every ${renewalPeriod(selectedMonths)}. `
                  : `${finalPriceUsd !== null ? formatUsd(finalPriceUsd) : ''} every ${renewalPeriod(selectedMonths)}. `}
                Your plan renews automatically until you cancel. Cancel anytime in Account settings; Pro stays on
                until the end of the period you paid for{showsUsdTrial ? ', and cancelling during the trial means you are not charged' : ''}.
              </p>
            )}

            {profile && !profile.trialUsed && profile.trialEligible !== false && !isPremium && (
              <button
                type="button"
                onClick={handleStartTrial}
                disabled={checkoutLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                <span>Or try it free for 3 days</span>
              </button>
            )}
          </div>

          <div className="rounded-xl border border-blue-200/80 dark:border-blue-800/70 bg-blue-50/50 dark:bg-blue-950/25 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Mail className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>Payment issues?</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText('satlysupport@gmail.com');
                  setCopiedEmail(true);
                  setTimeout(() => setCopiedEmail(false), 2000);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                <Copy className="h-3 w-3" />
                <span>{copiedEmail ? 'Copied' : 'Copy Email'}</span>
              </button>
            </div>
            <p className="leading-relaxed">
              For payment issues, contact{' '}
              <a
                href={mailtoHref}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                satlysupport@gmail.com
              </a>{' '}
              with your account email and payment receipt.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

