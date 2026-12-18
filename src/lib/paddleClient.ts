/**
 * Loads Paddle.js (v2) on demand and opens its overlay checkout for a transaction the server
 * created. Nothing here runs unless the Paddle USD checkout is configured on the server and the
 * student picks it, so the script is never fetched for EGP (Paymob) checkouts.
 */

const PADDLE_JS_URL = 'https://cdn.paddle.com/paddle/v2/paddle.js';

interface PaddleCheckoutOpenOptions {
  transactionId: string;
  settings?: {
    displayMode?: 'overlay' | 'inline';
    successUrl?: string;
    allowLogout?: boolean;
    showAddDiscounts?: boolean;
    theme?: 'light' | 'dark';
  };
  customer?: { email: string };
}

interface PaddleEvent {
  name?: string;
}

interface PaddleGlobal {
  Environment: { set: (env: 'sandbox' | 'production') => void };
  Initialize: (opts: { token: string; eventCallback?: (event: PaddleEvent) => void }) => void;
  Checkout: { open: (opts: PaddleCheckoutOpenOptions) => void };
}

declare global {
  interface Window {
    Paddle?: PaddleGlobal;
  }
}

let scriptRequest: Promise<PaddleGlobal> | null = null;
let initializedToken: string | null = null;
let eventListener: ((event: PaddleEvent) => void) | null = null;

function loadScript(): Promise<PaddleGlobal> {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  scriptRequest ??= new Promise<PaddleGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PADDLE_JS_URL;
    script.async = true;
    script.onload = () => {
      if (window.Paddle) resolve(window.Paddle);
      else reject(new Error('The card checkout did not load. Please try again.'));
    };
    script.onerror = () => {
      scriptRequest = null;
      script.remove();
      reject(new Error('The card checkout could not load. Check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return scriptRequest;
}

/** Loads Paddle.js and initializes it once for this page (Paddle allows a single Initialize). */
export async function loadPaddle(
  environment: 'sandbox' | 'production',
  clientToken: string
): Promise<PaddleGlobal> {
  const paddle = await loadScript();
  if (initializedToken === null) {
    if (environment === 'sandbox') paddle.Environment.set('sandbox');
    paddle.Initialize({
      token: clientToken,
      eventCallback: (event) => eventListener?.(event),
    });
    initializedToken = clientToken;
  }
  return paddle;
}

export async function openPaddleCheckout(params: {
  environment: 'sandbox' | 'production';
  clientToken: string;
  transactionId: string;
  successUrl: string;
  email?: string | null;
  theme?: 'light' | 'dark';
  onEvent?: (event: PaddleEvent) => void;
}): Promise<void> {
  const paddle = await loadPaddle(params.environment, params.clientToken);
  eventListener = params.onEvent ?? null;
  paddle.Checkout.open({
    transactionId: params.transactionId,
    settings: {
      displayMode: 'overlay',
      successUrl: params.successUrl,
      allowLogout: false,
      // Prices are set by the server; Paddle discount codes aren't used.
      showAddDiscounts: false,
      theme: params.theme,
    },
    customer: params.email ? { email: params.email } : undefined,
  });
}
