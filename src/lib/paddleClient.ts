/**
 * Loads Paddle.js (v2) from Paddle's CDN on demand, reads localized plan prices with
 * Paddle.PricePreview(), and opens the overlay checkout (one-page variant) for a transaction the
 * server created. The environment and client token always come from the server; nothing here
 * defaults them.
 */

const PADDLE_JS_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';

export type PaddleEnvironmentName = 'sandbox' | 'production';

export interface PaddleCheckoutSettings {
  displayMode: 'overlay';
  variant: 'one-page';
  successUrl?: string;
  allowLogout?: boolean;
  showAddDiscounts?: boolean;
  theme?: 'light' | 'dark';
}

export interface PaddleCheckoutOpenOptions {
  transactionId: string;
  settings: PaddleCheckoutSettings;
  customer?: { email: string };
}

export interface PaddleEvent {
  name?: string;
}

/** The part of Paddle.PricePreview()'s answer the page uses. */
export interface PaddlePricePreviewResult {
  data?: {
    currencyCode?: string;
    details?: {
      lineItems?: Array<{
        price?: { id?: string };
        formattedTotals?: { total?: string; subtotal?: string; tax?: string };
      }>;
    };
  };
}

interface PaddleGlobal {
  Environment: { set: (env: PaddleEnvironmentName) => void };
  Initialize: (opts: {
    token: string;
    pwCustomer?: { id: string };
    eventCallback?: (event: PaddleEvent) => void;
    checkout?: { settings: PaddleCheckoutSettings };
  }) => void;
  Update?: (opts: { pwCustomer?: { id: string } }) => void;
  Checkout: { open: (opts: PaddleCheckoutOpenOptions) => void };
  PricePreview: (request: {
    items: Array<{ priceId: string; quantity: number }>;
    discountId?: string;
  }) => Promise<PaddlePricePreviewResult>;
}

declare global {
  interface Window {
    Paddle?: PaddleGlobal;
  }
}

let scriptRequest: Promise<PaddleGlobal> | null = null;
let initializedToken: string | null = null;
let initializedCustomerId: string | null = null;
let eventListener: ((event: PaddleEvent) => void) | null = null;

function loadScript(): Promise<PaddleGlobal> {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  scriptRequest ??= new Promise<PaddleGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PADDLE_JS_URL;
    script.async = true;
    script.onload = () => {
      if (window.Paddle) resolve(window.Paddle);
      else reject(new Error('The checkout did not load. Please try again.'));
    };
    script.onerror = () => {
      scriptRequest = null;
      script.remove();
      reject(new Error('The checkout could not load. Check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return scriptRequest;
}

/**
 * Checkout settings used everywhere: overlay, one-page variant, no Paddle discount box (the
 * server sets the price), and the student can't switch account inside the checkout.
 */
export function buildCheckoutSettings(params: { successUrl?: string; theme?: 'light' | 'dark' } = {}): PaddleCheckoutSettings {
  return {
    displayMode: 'overlay',
    variant: 'one-page',
    allowLogout: false,
    showAddDiscounts: false,
    ...(params.successUrl ? { successUrl: params.successUrl } : {}),
    ...(params.theme ? { theme: params.theme } : {}),
  };
}

/**
 * Loads Paddle.js and initializes it once for this page (Paddle allows a single Initialize).
 * The default checkout settings are passed here too, so a payment link that Paddle.js opens by
 * itself (?_ptxn=txn_...) also uses the overlay and the one-page variant.
 */
/** Paddle Retain's `pwCustomer`: only a real Paddle customer id (ctm_...), never our id or an email. */
export function retainCustomer(customerId?: string | null): { id: string } | undefined {
  return typeof customerId === 'string' && /^ctm_[a-z0-9]+$/i.test(customerId) ? { id: customerId } : undefined;
}

export async function loadPaddle(
  environment: PaddleEnvironmentName,
  clientToken: string,
  customerId?: string | null
): Promise<PaddleGlobal> {
  if (environment !== 'sandbox' && environment !== 'production') {
    throw new Error('Checkout is not set up correctly. Please try again later.');
  }
  const paddle = await loadScript();
  const pwCustomer = retainCustomer(customerId);
  if (initializedToken === null) {
    // Live (production) is Paddle.js's default; only sandbox is set explicitly.
    if (environment === 'sandbox') paddle.Environment.set('sandbox');
    paddle.Initialize({
      token: clientToken,
      ...(pwCustomer ? { pwCustomer } : {}),
      checkout: { settings: buildCheckoutSettings() },
      eventCallback: (event) => eventListener?.(event),
    });
    initializedToken = clientToken;
    initializedCustomerId = pwCustomer?.id ?? null;
  } else if (pwCustomer && pwCustomer.id !== initializedCustomerId && typeof paddle.Update === 'function') {
    // The student signed in after Paddle.js started: tell Retain who they are.
    paddle.Update({ pwCustomer });
    initializedCustomerId = pwCustomer.id;
  }
  return paddle;
}

/** Sets who hears checkout events (opened, completed, closed). */
export function setPaddleEventListener(listener: ((event: PaddleEvent) => void) | null): void {
  eventListener = listener;
}

/**
 * Builds the PricePreview request for the given price ids. No address or country is sent:
 * Paddle works out the visitor's country from their connection, and the server knows nothing
 * better (Cloud Run sets no country header).
 */
export function buildPricePreviewRequest(
  priceIds: string[],
  discountId?: string | null
): { items: Array<{ priceId: string; quantity: number }>; discountId?: string } {
  return {
    items: priceIds.map((priceId) => ({ priceId, quantity: 1 })),
    ...(discountId ? { discountId } : {}),
  };
}

/**
 * Maps each price id to Paddle's own formatted total (for example "£8.00" or "$10.00"). The
 * strings are shown as they are: no math and no re-formatting in the browser.
 */
export function formattedTotalsByPriceId(result: PaddlePricePreviewResult): Record<string, string> {
  const out: Record<string, string> = {};
  for (const item of result?.data?.details?.lineItems ?? []) {
    const id = item?.price?.id;
    const total = item?.formattedTotals?.total;
    if (typeof id === 'string' && typeof total === 'string' && total) out[id] = total;
  }
  return out;
}

/** Each plan's localized price, as Paddle formats it, keyed by price id. */
export async function previewLocalizedPrices(params: {
  environment: PaddleEnvironmentName;
  clientToken: string;
  customerId?: string | null;
  priceIds: string[];
  /** Preview the first payment with the automatic sale applied. */
  discountId?: string | null;
}): Promise<Record<string, string>> {
  if (params.priceIds.length === 0) return {};
  const paddle = await loadPaddle(params.environment, params.clientToken, params.customerId);
  const result = await paddle.PricePreview(buildPricePreviewRequest(params.priceIds, params.discountId));
  return formattedTotalsByPriceId(result);
}

export async function openPaddleCheckout(params: {
  environment: PaddleEnvironmentName;
  clientToken: string;
  customerId?: string | null;
  transactionId: string;
  successUrl: string;
  email?: string | null;
  theme?: 'light' | 'dark';
  onEvent?: (event: PaddleEvent) => void;
}): Promise<void> {
  const paddle = await loadPaddle(params.environment, params.clientToken, params.customerId);
  setPaddleEventListener(params.onEvent ?? null);
  paddle.Checkout.open({
    transactionId: params.transactionId,
    settings: buildCheckoutSettings({ successUrl: params.successUrl, theme: params.theme }),
    customer: params.email ? { email: params.email } : undefined,
  });
}

/** Paddle's payment links add ?_ptxn=txn_...; Paddle.js opens that checkout when it initializes. */
export function paymentLinkTransactionId(search: string): string | null {
  const value = new URLSearchParams(search).get('_ptxn') ?? '';
  return /^txn_[a-z0-9]{10,64}$/i.test(value) ? value : null;
}
