export type DiscountType = 'percent' | 'fixed';
export type DiscountScope = 'all' | 'duration_only' | 'exam_only' | 'specific';

export interface DiscountCalculationInput {
  originalPriceEgp: number;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountEgp?: number | null;
}

export interface DiscountCalculationResult {
  originalPriceEgp: number;
  discountAmountEgp: number;
  finalPriceEgp: number;
  finalAmountCents: number;
}

export function normalizeDiscountCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function isValidDiscountCodeFormat(code: string): boolean {
  return /^[A-Z0-9_-]{2,32}$/.test(code);
}

export function computeDiscountedPrice(
  input: DiscountCalculationInput
): DiscountCalculationResult {
  const orig = Math.max(0, Math.round(input.originalPriceEgp));
  let rawDiscount = 0;

  if (input.discountType === 'percent') {
    const pct = Math.min(100, Math.max(0, Number(input.discountValue) || 0));
    rawDiscount = Math.round((orig * pct) / 100);
    if (
      input.maxDiscountEgp !== null &&
      input.maxDiscountEgp !== undefined &&
      input.maxDiscountEgp > 0
    ) {
      rawDiscount = Math.min(rawDiscount, Math.round(input.maxDiscountEgp));
    }
  } else {
    rawDiscount = Math.max(0, Math.round(Number(input.discountValue) || 0));
  }

  const discountAmountEgp = Math.min(orig, Math.max(0, rawDiscount));
  const finalPriceEgp = Math.max(0, orig - discountAmountEgp);

  return {
    originalPriceEgp: orig,
    discountAmountEgp,
    finalPriceEgp,
    finalAmountCents: finalPriceEgp * 100,
  };
}

export function formatDiscountSummary(params: {
  discountType: DiscountType | string;
  discountValue: number;
  maxDiscountEgp?: number | null;
}): string {
  if (params.discountType === 'percent') {
    const base = `${params.discountValue}% off`;
    if (params.maxDiscountEgp && params.maxDiscountEgp > 0) {
      return `${base} (up to ${params.maxDiscountEgp.toLocaleString()} EGP)`;
    }
    return base;
  }
  return `${params.discountValue.toLocaleString()} EGP off`;
}

export function formatDiscountScopeLabel(
  scope: DiscountScope | string,
  planKeys?: string[] | null
): string {
  switch (scope) {
    case 'duration_only':
      return 'Duration packs only (1m–12m)';
    case 'exam_only':
      return 'Approved SAT exam passes only';
    case 'specific': {
      const count = Array.isArray(planKeys) ? planKeys.length : 0;
      return count > 0 ? `Specific packs (${count})` : 'Specific packs';
    }
    default:
      return 'All packs & exam passes';
  }
}
