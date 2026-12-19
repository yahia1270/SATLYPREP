import React from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calculator,
  Calendar,
  Check,
  ClipboardCheck,
  Clock,
  Crown,
  Languages,
  LogIn,
  Moon,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useLocalizedPrices } from '../lib/useLocalizedPrices.ts';
import { SaleBadge, SalePrice } from '../components/SaleUi.tsx';
import { landingPricing } from '../lib/landingPage.ts';
import { navLinkClick } from '../lib/navLink.ts';
import type { NavRoute } from '../components/SidebarLayout.tsx';

/**
 * The public home page for signed-out visitors: what SatlyPrep is, what it has, how pricing
 * works, and links to the legal pages. Signed-in students go straight to their dashboard
 * (see shouldShowLanding in src/lib/landingPage.ts).
 *
 * Keep every claim here true to the app: no student counts, score promises or made-up student quotes,
 * and prices come from the same source as the Subscribe screen.
 */

interface LandingPageProps {
  onNavigate: (route: NavRoute) => void;
}

const FEATURES: Array<{
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body: string;
}> = [
  {
    icon: BookOpen,
    title: 'Practice questions by skill',
    body: 'Reading and Writing and Math questions sorted by topic and difficulty, each with a worked explanation.',
  },
  {
    icon: ClipboardCheck,
    title: 'Full-length practice tests',
    body: 'Timed modules like the real Digital SAT, with a second module that adapts to how you did on the first, then a score report.',
  },
  {
    icon: Zap,
    title: 'FLASH timed sets',
    body: 'Short timed question sets that train you to answer faster and show the topics to work on.',
  },
  {
    icon: Calculator,
    title: 'Test-day tools built in',
    body: 'A graphing calculator, the math reference sheet, a highlighter and a hideable timer while you practice.',
  },
  {
    icon: Languages,
    title: 'Vocabulary',
    body: 'High-value SAT words with flashcards, quizzes, matching and spaced review.',
  },
  {
    icon: BarChart3,
    title: 'Progress and planning',
    body: 'See your accuracy and weak topics, save questions to review, and plan your study week.',
  },
];

const STEPS = [
  {
    title: 'Create a free account',
    body: 'Sign in with Google or your email. No card needed for the free plan.',
  },
  {
    title: 'Practice and take tests',
    body: 'Work through questions by topic, time yourself with FLASH sets and sit full-length tests.',
  },
  {
    title: 'Focus on what you miss',
    body: 'Your progress page shows your weak topics, so you know what to practice next.',
  },
];

function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  // Move keyboard and screen reader focus to the section that was opened.
  el.focus({ preventScroll: true });
}

function SectionHeading({
  id,
  eyebrow,
  title,
  intro,
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro?: string;
}) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-2 text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white text-balance"
      >
        {title}
      </h2>
      {intro && (
        <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          {intro}
        </p>
      )}
    </div>
  );
}

/** A small, static picture of the practice screen. It is decoration, so screen readers skip it. */
function PracticePreview() {
  const choices = ['A) 3', 'B) 5', 'C) 15', 'D) 25'];
  return (
    <div aria-hidden="true" className="relative">
      <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-blue-200/60 via-sky-100/40 to-transparent dark:from-blue-900/40 dark:via-slate-900/20 blur-2xl" />
      <div className="relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Math · Module 1
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
            <Clock className="h-3 w-3" />
            31:24
          </span>
        </div>
        <div className="px-4 py-5 space-y-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold">
              7
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Linear equations
            </span>
          </div>
          <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
            If 3x + 5 = 20, what is the value of x?
          </p>
          <div className="grid gap-2">
            {choices.map((choice, i) => (
              <div
                key={choice}
                className={`rounded-xl border px-3 py-2 text-sm ${
                  i === 1
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 dark:border-blue-500 text-blue-900 dark:text-blue-100 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {choice}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <Calculator className="h-3.5 w-3.5" />
            Calculator
          </span>
          <span className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white">
            Next
          </span>
        </div>
      </div>
    </div>
  );
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { openAuthModal, paddle, sale } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // Same plans and prices as the Subscribe screen: Paddle prices each plan in the visitor's own
  // currency (Paddle.PricePreview), and the page shows Paddle's formatted totals as they are.
  const { pricesByPriceId, salePricesByPriceId } = useLocalizedPrices(paddle, sale);
  const pricing = landingPricing({ plans: paddle.enabled ? paddle.plans : null, pricesByPriceId, salePricesByPriceId });
  const startingPrice = pricing.monthlyPrice;

  const startFree = () => openAuthModal('signup');
  const signIn = () => openAuthModal('signin');
  const year = new Date().getFullYear();

  const footerLinks: Array<{ route: NavRoute; label: string }> = [
    { route: 'terms', label: 'Terms of Use' },
    { route: 'privacy', label: 'Privacy Policy' },
    { route: 'refund-policy', label: 'Refund Policy' },
    { route: 'contact', label: 'Contact us' },
  ];

  const navButtons: Array<{ id: string; label: string }> = [
    { id: 'features', label: 'Features' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'faq', label: 'FAQ' },
  ];

  const faqs: Array<{ q: string; a: React.ReactNode }> = [
    {
      q: 'Is SatlyPrep made by the College Board?',
      a: 'No. SatlyPrep is an independent website. Its questions and tests are written for practice and are not official College Board material.',
    },
    {
      q: 'Do I need a card to start?',
      a: 'Not for the free plan. The 3-day Pro trial needs a card: you pay nothing for 3 days, then your plan renews unless you cancel before the trial ends.',
    },
    {
      q: 'Does Pro renew on its own?',
      a: 'Yes. Pro plans renew automatically at the end of each period until you cancel. You can cancel anytime in Account settings, and Pro stays on until the end of the period you paid for.',
    },
    {
      q: 'Can I get a refund?',
      a: (
        <>
          See the{' '}
          <a
            href="/refund-policy"
            onClick={(e) => navLinkClick(e, () => onNavigate('refund-policy'))}
            className="font-semibold text-blue-700 dark:text-blue-300 underline-offset-2 hover:underline"
          >
            Refund Policy
          </a>{' '}
          for when and how payments are refunded.
        </>
      ),
    },
    {
      q: 'How do I pay?',
      a: 'By card or PayPal, through Paddle, our payment partner. Prices show in your own currency, and checkout shows the exact amount, with any tax, before you pay.',
    },
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[90] focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        onClick={(e) => {
          e.preventDefault();
          scrollToSection('main-content');
        }}
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <a
            href="/"
            onClick={(e) =>
              navLinkClick(e, () => window.scrollTo({ top: 0, behavior: 'smooth' }))
            }
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white font-display font-bold text-sm">
              S
            </span>
            <span className="font-display text-lg font-bold tracking-tight">SatlyPrep</span>
          </a>

          <nav aria-label="On this page" className="hidden md:flex items-center gap-1">
            {navButtons.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={signIn}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={startFree}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Start free
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* Hero */}
        <section aria-labelledby="landing-title" className="relative overflow-hidden">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 pt-12 pb-16 sm:pt-20 sm:pb-24 lg:grid-cols-2">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-3 py-1 text-xs font-semibold text-blue-800 dark:text-blue-200">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Digital SAT prep
              </p>
              <h1
                id="landing-title"
                className="mt-5 text-4xl sm:text-5xl font-display font-bold tracking-tight text-balance"
              >
                Practice for the Digital SAT, all in one place
              </h1>
              <p className="mt-5 max-w-xl text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
                SatlyPrep gives you practice questions by skill, timed sets, full-length practice
                tests and vocabulary, and shows you which topics to work on next.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={startFree}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
                >
                  Start free
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="#dashboard"
                  onClick={(e) => navLinkClick(e, () => onNavigate('dashboard'))}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-6 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-900"
                >
                  Look around first
                </a>
              </div>
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                Free plan, no card needed.
              </p>
            </div>
            <PracticePreview />
          </div>
        </section>

        {/* Features */}
        <section
          aria-labelledby="features"
          className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
            <SectionHeading
              id="features"
              eyebrow="Features"
              title="Everything you need to prepare"
              intro="Practice the way the test works, then see where to spend your time."
            />
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <li
                  key={title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-display font-bold">{title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-it-works">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
            <SectionHeading id="how-it-works" eyebrow="How it works" title="Start in a minute" />
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 dark:bg-white text-sm font-bold text-white dark:text-slate-900 tabular-nums">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 text-base font-display font-bold">{step.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Pricing */}
        <section
          aria-labelledby="pricing"
          className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
            <SectionHeading
              id="pricing"
              eyebrow="Pricing"
              title="Start free, upgrade when you want more"
              intro="Pro plans renew automatically until you cancel. Cancel anytime."
            />
            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col">
                <h3 className="text-lg font-display font-bold">Free</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  For trying SatlyPrep and practicing a little every day.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-200 flex-1">
                  {[
                    'A daily number of practice questions',
                    'A daily number of FLASH timed sets',
                    'Vocabulary practice',
                    'Progress tracking',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={startFree}
                  className="mt-6 inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Create a free account
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col">
                <h3 className="text-lg font-display font-bold">3-day free trial</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Full Pro access for 3 days, once per person.
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-200 flex-1">
                  {[
                    'Everything in Pro for 3 days',
                    'Needs a verified email address',
                    'Card required at checkout',
                    'Cancel before it ends and you pay nothing',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={startFree}
                  className="mt-6 inline-flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Sign up to start the trial
                </button>
              </div>

              <div className="rounded-2xl border-2 border-blue-600 dark:border-blue-500 bg-white dark:bg-slate-900 p-6 flex flex-col shadow-lg shadow-blue-600/10">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-display font-bold">SatlyPrep Pro</h3>
                  <Crown className="h-5 w-5 text-amber-500" aria-hidden="true" />
                </div>
                {sale && pricing.monthlySalePrice && (
                  <SaleBadge percent={sale.percent} endsAt={sale.endsAt} className="mt-2 self-start" />
                )}
                {startingPrice && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    From{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {pricing.monthlySalePrice ? (
                        <SalePrice original={startingPrice} sale={pricing.monthlySalePrice} />
                      ) : (
                        startingPrice
                      )}
                    </span>{' '}
                    a month
                  </p>
                )}
                <ul className="mt-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                  {[
                    'Unlimited practice questions',
                    'Unlimited FLASH timed sets',
                    'Every practice test',
                    'Unlimited saved questions and mistake review',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                {pricing.plans.length > 0 && (
                <dl className="mt-5 divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 text-sm">
                  {pricing.plans.map((plan) => (
                    <div key={plan.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-slate-700 dark:text-slate-200">
                        {plan.title}
                        {plan.badge && (
                          <span className="ml-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {plan.badge}
                          </span>
                        )}
                      </dt>
                      <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                        {plan.price && plan.salePrice ? (
                          <SalePrice original={plan.price} sale={plan.salePrice} />
                        ) : (
                          plan.price ?? <span className="inline-block h-4 w-14 animate-pulse rounded bg-slate-200 dark:bg-slate-700" aria-label="Loading price" />
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                )}
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed flex-1">
                  {sale && pricing.monthlySalePrice
                    ? 'The sale price is for your first payment only; after that each plan renews at the normal price. '
                    : ''}
                  Each plan renews automatically for the same length until you cancel. Checkout shows the
                  final amount, with any tax, before you pay.
                </p>
                <a
                  href="#subscribe"
                  onClick={(e) => navLinkClick(e, () => onNavigate('subscribe'))}
                  className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  See Pro plans
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 py-16 sm:py-20">
            <SectionHeading id="faq" eyebrow="FAQ" title="Questions students ask" />
            <div className="mt-8 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {faqs.map((item) => (
                <details key={item.q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-slate-900 dark:text-white">
                    {item.q}
                    <span
                      aria-hidden="true"
                      className="text-xl leading-none text-slate-400 transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Closing call to action */}
        <section aria-labelledby="landing-cta" className="px-4 sm:px-6 pb-16 sm:pb-20">
          <div className="mx-auto max-w-6xl rounded-3xl bg-slate-900 dark:bg-blue-950/60 dark:border dark:border-blue-900 px-6 py-12 sm:px-12 text-center text-white">
            <Calendar className="mx-auto h-8 w-8 text-blue-300" aria-hidden="true" />
            <h2 id="landing-cta" className="mt-4 text-2xl sm:text-3xl font-display font-bold tracking-tight text-balance">
              Make your next practice session count
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm sm:text-base text-slate-300">
              Create a free account and pick up where you left off on any device.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={startFree}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
              >
                Start free
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={signIn}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-white/30 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                I already have an account
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="font-display font-bold">SatlyPrep</span>
            <nav aria-label="Legal and contact">
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {footerLinks.map((link) => (
                  <li key={link.route}>
                    <a
                      href={`/${link.route}`}
                      onClick={(e) => navLinkClick(e, () => onNavigate(link.route))}
                      className="text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:underline underline-offset-2"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            SatlyPrep is an independent website and is not affiliated with, endorsed by, or
            connected to the College Board. SAT® is a registered trademark of the College Board,
            which does not endorse this website.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">© {year} SatlyPrep</p>
        </div>
      </footer>
    </div>
  );
}
