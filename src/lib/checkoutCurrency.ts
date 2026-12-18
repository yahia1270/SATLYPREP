import { BASE_CURRENCY } from './currency.ts';

export type CheckoutCurrency = 'EGP' | 'USD';

/**
 * Which checkout currencies a visitor is offered. The EGP checkout (Paymob) is shown only to
 * visitors whose detected currency is EGP; everyone else sees only US dollars (Paddle) once it is
 * set up. Until Paddle is set up, EGP is the only checkout, so it is shown to everyone.
 */
export function checkoutCurrencyOptions(
  visitorCurrency: string,
  usdCheckoutEnabled: boolean
): CheckoutCurrency[] {
  if (!usdCheckoutEnabled) return ['EGP'];
  return visitorCurrency === BASE_CURRENCY ? ['EGP', 'USD'] : ['USD'];
}

/** The currency the checkout uses: the student's pick when they have a choice, else the only option. */
export function resolveCheckoutCurrency(
  options: CheckoutCurrency[],
  choice: CheckoutCurrency | null
): CheckoutCurrency {
  if (choice && options.includes(choice)) return choice;
  return options[0];
}
