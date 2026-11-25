import { getSatExamsOpenForRegistration } from './satDates.ts';

export const DEFAULT_MONTHLY_PRICE_EGP = 250;
export const MONTHLY_STARTING_PRICE_EGP = DEFAULT_MONTHLY_PRICE_EGP;
export const STARTING_PRICE_EGP = DEFAULT_MONTHLY_PRICE_EGP;

export type DurationPlanKey = '1m' | '3m' | '6m' | '12m';

export interface DurationPlanOption {
  key: DurationPlanKey;
  title: string;
  months: number;
  durationDays: number;
  priceEgp: number;
  amountCents: number;
  monthlyEquivalentEgp: number;
  savingsPct: number;
  badge?: string;
}

export function normalizeMonthlyPriceEgp(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) {
    return DEFAULT_MONTHLY_PRICE_EGP;
  }
  return Math.min(100000, Math.round(num));
}

function roundScaledPackPrice(raw: number, monthlyPrice: number): number {
  if (monthlyPrice >= 100) {
    return Math.max(1, Math.round(raw / 5) * 5);
  }
  return Math.max(1, Math.round(raw));
}

export function getDurationPlans(
  monthlyPriceEgp: number = DEFAULT_MONTHLY_PRICE_EGP
): DurationPlanOption[] {
  const m = normalizeMonthlyPriceEgp(monthlyPriceEgp);

  const p1 = m;
  const p3 = Math.max(p1 + 1, roundScaledPackPrice(m * 2.6, m));
  const p6 = Math.max(p3 + 1, roundScaledPackPrice(m * 4.6, m));
  const p12 = Math.max(p6 + 1, roundScaledPackPrice(m * 7.8, m));

  return [
    {
      key: '1m',
      title: '1 Month',
      months: 1,
      durationDays: 30,
      priceEgp: p1,
      amountCents: p1 * 100,
      monthlyEquivalentEgp: p1,
      savingsPct: 0,
    },
    {
      key: '3m',
      title: '3 Months',
      months: 3,
      durationDays: 90,
      priceEgp: p3,
      amountCents: p3 * 100,
      monthlyEquivalentEgp: Math.round(p3 / 3),
      savingsPct: Math.max(0, Math.round((1 - p3 / (m * 3)) * 100)),
    },
    {
      key: '6m',
      title: '6 Months',
      months: 6,
      durationDays: 180,
      priceEgp: p6,
      amountCents: p6 * 100,
      monthlyEquivalentEgp: Math.round(p6 / 6),
      savingsPct: Math.max(0, Math.round((1 - p6 / (m * 6)) * 100)),
      badge: 'Most Popular',
    },
    {
      key: '12m',
      title: '12 Months',
      months: 12,
      durationDays: 365,
      priceEgp: p12,
      amountCents: p12 * 100,
      monthlyEquivalentEgp: Math.round(p12 / 12),
      savingsPct: Math.max(0, Math.round((1 - p12 / (m * 12)) * 100)),
      badge: 'Best Value',
    },
  ];
}

export const DURATION_PLANS: DurationPlanOption[] = getDurationPlans(DEFAULT_MONTHLY_PRICE_EGP);

export type BillingType = 'one_time' | 'recurring';
export type RecurringPlanKey = 'recurring_monthly' | 'recurring_yearly';

export interface RecurringPlanOption {
  key: RecurringPlanKey;
  title: string;
  interval: 'monthly' | 'yearly';
  durationDays: number;
  paymobFrequencyDays: 30 | 360;
  priceEgp: number;
  amountCents: number;
  monthlyEquivalentEgp: number;
  savingsPct: number;
  badge?: string;
}

export function getRecurringPlans(
  _monthlyPriceEgp: number = DEFAULT_MONTHLY_PRICE_EGP
): RecurringPlanOption[] {
  // Recurring subscriptions are temporarily disabled; SATlyPREP offers strictly One-Time passes
  return [];
}

export interface ApprovedExamPlanOption {
  key: `exam:${string}`;
  date: string;
  label: string;
  registrationDeadline: string;
  daysUntil: number;
  priceEgp: number;
  amountCents: number;
}

export function computeExamPassPriceEgp(
  daysUntil: number,
  monthlyPriceEgp: number = DEFAULT_MONTHLY_PRICE_EGP
): number {
  const m = normalizeMonthlyPriceEgp(monthlyPriceEgp);
  const [plan1m, plan3m, plan6m, plan12m] = getDurationPlans(m);
  const p1 = plan1m.priceEgp;
  const p3 = plan3m.priceEgp;
  const p6 = plan6m.priceEgp;
  const p12 = plan12m.priceEgp;

  const days = Math.max(1, daysUntil);
  if (days < 30) {
    const step = Math.max(1, Math.round(p1 * 0.1));
    const minExamPrice = step;
    const proRated = Math.round(((days / 30) * p1) / step) * step;
    return Math.max(minExamPrice, Math.min(p1, proRated));
  }
  if (days === 30) {
    return p1;
  }

  const examStep = m >= 100 ? 10 : m >= 30 ? 5 : 1;
  if (days <= 90) {
    return p1 + Math.round((((days - 30) / 60) * (p3 - p1)) / examStep) * examStep;
  }
  if (days <= 180) {
    return p3 + Math.round((((days - 90) / 90) * (p6 - p3)) / examStep) * examStep;
  }
  if (days <= 365) {
    return p6 + Math.round((((days - 180) / 185) * (p12 - p6)) / examStep) * examStep;
  }
  return p12 + Math.round((((days - 365) / 30) * (m * 0.6)) / examStep) * examStep;
}

export function getApprovedExamDatePlans(
  now = new Date(),
  monthlyPriceEgp: number = DEFAULT_MONTHLY_PRICE_EGP
): ApprovedExamPlanOption[] {
  const m = normalizeMonthlyPriceEgp(monthlyPriceEgp);
  // Only sell exam passes for dates whose registration is still open (deadline not passed).
  return getSatExamsOpenForRegistration(now)
    .filter((exam) => exam.status === 'official' && exam.daysUntil >= 1)
    .map((exam) => {
      const priceEgp = computeExamPassPriceEgp(exam.daysUntil, m);
      return {
        key: `exam:${exam.date}` as const,
        date: exam.date,
        label: exam.label,
        registrationDeadline: exam.registrationDeadline,
        daysUntil: exam.daysUntil,
        priceEgp,
        amountCents: priceEgp * 100,
      };
    });
}

export function getStartingPriceEgp(
  now = new Date(),
  monthlyPriceEgp: number = DEFAULT_MONTHLY_PRICE_EGP
): number {
  const m = normalizeMonthlyPriceEgp(monthlyPriceEgp);
  const examPrices = getApprovedExamDatePlans(now, m).map((exam) => exam.priceEgp);
  return Math.min(m, ...examPrices);
}

export interface ResolvedSubscriptionPlan {
  key: string;
  kind: 'duration' | 'exam' | 'recurring';
  billingType: BillingType;
  label: string;
  description: string;
  priceEgp: number;
  amountCents: number;
  durationDays: number;
  paymobFrequencyDays?: 30 | 360;
  expiresAt: Date;
  examDate?: string;
}

export function resolveSubscriptionPlan(
  planKey: string,
  now = new Date(),
  monthlyPriceEgp: number = DEFAULT_MONTHLY_PRICE_EGP,
  requestedBillingType?: BillingType
): ResolvedSubscriptionPlan | null {
  const m = normalizeMonthlyPriceEgp(monthlyPriceEgp);
  const normalizedKey = String(planKey || '').trim();

  // Recurring subscriptions are temporarily disabled for SATlyPREP
  if (
    requestedBillingType === 'recurring' ||
    normalizedKey === 'recurring_monthly' ||
    normalizedKey === 'recurring_yearly'
  ) {
    return null;
  }

  const dur = getDurationPlans(m).find((p) => p.key === normalizedKey);
  if (dur) {
    const expiresAt = new Date(now.getTime() + dur.durationDays * 24 * 60 * 60 * 1000);
    return {
      key: dur.key,
      kind: 'duration',
      billingType: 'one_time',
      label: `${dur.title} Pro Pass`,
      description: `SatlyPrep Pro — ${dur.title} (${dur.durationDays} days)`,
      priceEgp: dur.priceEgp,
      amountCents: dur.amountCents,
      durationDays: dur.durationDays,
      expiresAt,
    };
  }

  if (normalizedKey.startsWith('exam:')) {
    const targetDate = normalizedKey.slice('exam:'.length);
    const approved = getApprovedExamDatePlans(now, m).find((e) => e.date === targetDate);
    if (!approved) return null;
    const [y, mNum, d] = approved.date.split('-').map(Number);
    const expiresAt = new Date(Date.UTC(y, (mNum || 1) - 1, d || 1, 23, 59, 59, 999));
    return {
      key: approved.key,
      kind: 'exam',
      billingType: 'one_time',
      label: `Exam Pass (${approved.label})`,
      description: `SatlyPrep Pro — Through ${approved.label} SAT`,
      priceEgp: approved.priceEgp,
      amountCents: approved.amountCents,
      durationDays: approved.daysUntil,
      expiresAt,
      examDate: approved.date,
    };
  }

  return null;
}

