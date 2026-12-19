import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Crown,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { NavRoute } from '../components/SidebarLayout.tsx';
import { loadPaddle, openPaddleCheckout, paymentLinkTransactionId } from '../lib/paddleClient.ts';
import { IMMEDIATE_ACCESS_CONSENT_TEXT } from '../lib/legal.ts';
import { PRO_FEATURES, PRO_PLANS, renewalPeriodLabel, type PlanPeriod } from '../lib/proPlans.ts';
import { useLocalizedPrices } from '../lib/useLocalizedPrices.ts';
import { SaleBadge, SalePrice } from '../components/SaleUi.tsx';

interface SubscribePageProps {
  onNavigate: (route: NavRoute) => void;
}

const SUPPORT_EMAIL = 'satlysupport@gmail.com';

/**
 * The Pro plan picker. Every plan is sold through Paddle: prices come from Paddle.PricePreview in
 * the visitor's own currency (shown exactly as Paddle formats them), and Subscribe opens Paddle's
 * overlay checkout (one-page variant) for a transaction the server creates.
 */
export function SubscribePage({ onNavigate }: SubscribePageProps) {
  const {
    profile,
    firebaseUser,
    isPremium,
    paddle,
    apiFetch,
    refreshPricing,
    sale,
    signInWithGoogle, openAuthModal,
  } = useAuth();

  useEffect(() => {
    refreshPricing();
  }, [refreshPricing]);

  // Plans the server sells (it only lists periods with a Paddle price id), in PRO_PLANS order.
  const plans = useMemo(() => {
    if (!paddle.enabled) return [];
    return PRO_PLANS.flatMap((plan) => {
      const sold = paddle.plans.find((p) => p.key === plan.period);
      return sold ? [{ ...plan, priceId: sold.priceId, trialDays: sold.trialDays }] : [];
    });
  }, [paddle]);
  const { pricesByPriceId, salePricesByPriceId, loading: pricesLoading, error: pricesError } = useLocalizedPrices(paddle, sale);

  const [selectedKey, setSelectedKey] = useState<PlanPeriod>('1m');
  const [checkoutLoading, setCheckoutLoading] = useState<null | 'plan' | 'trial'>(null);
  // Checkout cancellation step: an unticked box the buyer must tick (see IMMEDIATE_ACCESS_CONSENT_TEXT).
  const [immediateAccessConsent, setImmediateAccessConsent] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A Paddle payment link (?_ptxn=txn_...) opens its checkout as soon as Paddle.js initializes.
  useEffect(() => {
    if (!paddle.enabled) return;
    if (!paymentLinkTransactionId(window.location.search)) return;
    loadPaddle(paddle.environment, paddle.clientToken, paddle.customerId).catch(() => {
      setError(`Checkout could not open. For payment issues, contact ${SUPPORT_EMAIL}.`);
    });
  }, [paddle]);

  useEffect(() => {
    if (plans.length > 0 && !plans.some((p) => p.period === selectedKey)) {
      setSelectedKey(plans[0].period);
    }
  }, [plans, selectedKey]);
  const selected = plans.find((p) => p.period === selectedKey) ?? null;
  const selectedPrice = selected ? pricesByPriceId[selected.priceId] ?? null : null;
  // The automatic sale: shown only when Paddle gave us the discounted price too (first payment only).
  const selectedSalePrice = selected && sale ? salePricesByPriceId[selected.priceId] ?? null : null;

  // The server makes the final call (one free trial per person); this is what the student can expect.
  const trialEligible = Boolean(profile && !profile.trialUsed && profile.trialEligible !== false);
  // The trial is its own button. Picking a plan and pressing Subscribe starts that plan right away.
  const trialPlan =
    (selected && (selected.trialDays ?? 0) > 0 ? selected : plans.find((p) => (p.trialDays ?? 0) > 0)) ?? null;
  const canOfferTrial = Boolean(profile && trialEligible && !isPremium && trialPlan);
  const checkoutEmail = profile?.email || firebaseUser?.email || null;

  const openCheckout = async (mode: 'plan' | 'trial') => {
    if (!profile) {
      await signInWithGoogle();
      return;
    }
    const target = mode === 'trial' ? trialPlan : selected;
    if (!paddle.enabled || !target) return;
    if (!immediateAccessConsent) {
      setError('Please tick the box above the buttons to confirm your access can start right away.');
      return;
    }
    setCheckoutLoading(mode);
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
          planId: target.period,
          billingType: 'recurring',
          provider: 'paddle',
          immediateAccessConsent: true,
          startTrial: mode === 'trial',
        }),
      });
      await openPaddleCheckout({
        environment: paddle.environment,
        clientToken: paddle.clientToken,
        customerId: paddle.customerId,
        transactionId: res.paddleTransactionId,
        // The payment result page checks the payment with the server, then sends the student on.
        successUrl: `${window.location.origin}/payment-result/${res.paymentId}`,
        email: checkoutEmail,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Could not start checkout. For payment issues, contact ${SUPPORT_EMAIL}.`
      );
    } finally {
      setCheckoutLoading(null);
    }
  };

  const supportSubject = encodeURIComponent(`SatlyPrep payment issue (${selected?.label ?? 'Pro'})`);
  const supportBody = encodeURIComponent(
    `Hello SatlyPrep Support,\n\nI need help with a payment for SatlyPrep Pro.\n\nAccount email: ${
      checkoutEmail || '(my account email)'
    }\nPlan: ${selected?.label ?? ''}${selectedPrice ? ` (${selectedPrice})` : ''}\n\nWhat went wrong:\n`
  );
  const mailtoHref = `mailto:${SUPPORT_EMAIL}?subject=${supportSubject}&body=${supportBody}`;

  const monthlyPlan = plans.find((p) => p.period === '1m');
  const startingPrice = monthlyPlan ? pricesByPriceId[monthlyPlan.priceId] ?? null : null;
  const checkoutOff = !paddle.enabled || plans.length === 0;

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
              <span>SatlyPrep Pro{startingPrice ? ` · From ${startingPrice} a month` : ''}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-1 text-balance">
              Pick your Pro plan
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Plans renew automatically until you cancel. Cancel anytime in Account settings.
            </p>
            {sale && Object.keys(salePricesByPriceId).length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <SaleBadge percent={sale.percent} endsAt={sale.endsAt} />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Applied automatically at checkout, no code needed. First payment only.
                </span>
              </div>
            )}
          </div>

          {isPremium && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
              <CheckCircle2 className="h-4 w-4" />
              <span>You already have SatlyPrep Pro</span>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="ml-2 underline underline-offset-2 text-rose-600 dark:text-rose-400 hover:text-rose-700"
              >
                Cancel subscription
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: plans */}
        <div className="lg:col-span-8 space-y-4">
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Plans</span>
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">Renews automatically · Cancel anytime</span>
            </div>

            {checkoutOff ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-600 dark:text-slate-300">
                Checkout isn’t available right now. Please try again later, or email{' '}
                <a href={mailtoHref} className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                  {SUPPORT_EMAIL}
                </a>
                .
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5" role="radiogroup" aria-label="Pro plans">
                {plans.map((plan) => {
                  const isSelected = selectedKey === plan.period;
                  const planPrice = pricesByPriceId[plan.priceId] ?? null;
                  return (
                    <button
                      key={plan.period}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedKey(plan.period)}
                      className={`text-left rounded-2xl border p-4 transition-all flex flex-col justify-between gap-4 cursor-pointer ${
                        isSelected
                          ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/50 dark:bg-blue-950/30 dark:border-blue-500'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-display font-bold text-slate-900 dark:text-white">{plan.label}</span>
                          <span
                            className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </span>
                        </div>
                        {plan.badge && (
                          <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-1">{plan.badge}</p>
                        )}
                      </div>

                      <div>
                        {/* Four cards share one row on laptops, so the price steps down a size there to stay on one line. */}
                        <div className="text-2xl xl:text-xl 2xl:text-2xl font-display font-bold tabular-nums whitespace-nowrap text-slate-900 dark:text-white min-h-[2rem]">
                          {planPrice && sale && salePricesByPriceId[plan.priceId] ? (
                            <SalePrice original={planPrice} sale={salePricesByPriceId[plan.priceId]} />
                          ) : planPrice ?? (
                            <span
                              className="inline-block h-6 w-20 animate-pulse rounded bg-slate-200 dark:bg-slate-700 align-middle"
                              aria-label="Loading price"
                            />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          Renews every {renewalPeriodLabel(plan.months)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            {!checkoutOff && pricesError && <p className="text-xs text-rose-600 dark:text-rose-400">{pricesError}</p>}
            {!checkoutOff && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prices show in your local currency where available. Checkout shows the final amount, with any tax,
                before you pay.
              </p>
            )}
          </section>
        </div>

        {/* Right: order summary and payment */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 lg:sticky lg:top-6">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">Your order</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Secure checkout by Paddle</p>
          </div>

          {selected && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Plan</span>
                <span className="font-semibold text-slate-900 dark:text-white text-right">{selected.label}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Payment</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                  Renews every {renewalPeriodLabel(selected.months)}
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Price</span>
                <span className="text-2xl font-display font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {selectedPrice && selectedSalePrice ? (
                    <SalePrice original={selectedPrice} sale={selectedSalePrice} />
                  ) : (
                    selectedPrice ?? (pricesLoading ? '…' : '')
                  )}
                </span>
              </div>
            </div>
          )}

          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            {PRO_FEATURES.map((feature) => (
              <li key={feature} className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" /> {feature}
              </li>
            ))}
          </ul>

          <div className="space-y-2.5 pt-1">
            {profile && !checkoutOff && (
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={immediateAccessConsent}
                  onChange={(e) => setImmediateAccessConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  aria-describedby="checkout-immediate-access-note"
                />
                <span id="checkout-immediate-access-note">
                  {IMMEDIATE_ACCESS_CONSENT_TEXT.replace(' Refunds then follow the Refund Policy.', '')} Refunds then
                  follow the{' '}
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
                onClick={() => openAuthModal('signin')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Sign in to subscribe</span>
              </button>
            ) : checkoutOff ? (
              <a
                href={mailtoHref}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
              >
                <Mail className="h-4 w-4" />
                <span>Email {SUPPORT_EMAIL}</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => openCheckout('plan')}
                disabled={checkoutLoading !== null || !selected || !immediateAccessConsent}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                {checkoutLoading === 'plan' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                <span>{checkoutLoading === 'plan' ? 'Opening checkout...' : `Subscribe${selectedSalePrice ?? selectedPrice ? ` · ${selectedSalePrice ?? selectedPrice}` : ''}`}</span>
              </button>
            )}

            {profile && selected && !checkoutOff && (
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {selectedSalePrice && selectedPrice
                  ? `${selectedSalePrice} today (${sale?.percent}% off), then ${selectedPrice} every ${renewalPeriodLabel(selected.months)}. `
                  : `${selectedPrice ?? 'The plan price'} every ${renewalPeriodLabel(selected.months)}, charged today. `}
                Your plan renews automatically until you cancel. Cancel anytime in Account settings; Pro stays on until
                the end of the period you paid for.
              </p>
            )}

            {canOfferTrial && !checkoutOff && trialPlan && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => openCheckout('trial')}
                  disabled={checkoutLoading !== null || !immediateAccessConsent}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                >
                  {checkoutLoading === 'trial' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  <span>
                    {checkoutLoading === 'trial' ? 'Opening checkout...' : `Start ${trialPlan.trialDays}-day free trial`}
                  </span>
                </button>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Card required. Paddle asks for it now, you pay nothing for {trialPlan.trialDays} days, then the{' '}
                  {trialPlan.label.toLowerCase()} plan renews. Cancel before the trial ends and you are not charged.
                </p>
              </div>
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
                  navigator.clipboard?.writeText(SUPPORT_EMAIL);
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
              <a href={mailtoHref} className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                {SUPPORT_EMAIL}
              </a>{' '}
              with your account email and payment receipt.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
