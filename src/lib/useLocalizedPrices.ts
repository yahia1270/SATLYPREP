import { useEffect, useState } from 'react';
import type { PaddlePublicConfig } from './paddlePublicConfig.ts';
import { previewLocalizedPrices } from './paddleClient.ts';

export interface LocalizedPrices {
  /** Paddle's formatted total for each price id, in the visitor's currency. */
  pricesByPriceId: Record<string, string>;
  loading: boolean;
  /** Set when Paddle couldn't price the plans (the page then shows no amounts). */
  error: string | null;
}

/**
 * Asks Paddle.js for every plan's price in the visitor's own currency (Paddle.PricePreview, with
 * no country sent). Runs only when checkout is configured, and only once per set of prices.
 */
export function useLocalizedPrices(paddle: PaddlePublicConfig): LocalizedPrices {
  const environment = paddle.enabled ? paddle.environment : null;
  const clientToken = paddle.enabled ? paddle.clientToken : null;
  const priceKey = paddle.enabled ? paddle.plans.map((p) => p.priceId).join(',') : '';
  const [state, setState] = useState<LocalizedPrices>({ pricesByPriceId: {}, loading: false, error: null });

  useEffect(() => {
    if (!environment || !clientToken || !priceKey) {
      setState({ pricesByPriceId: {}, loading: false, error: null });
      return;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    previewLocalizedPrices({ environment, clientToken, priceIds: priceKey.split(',') })
      .then((pricesByPriceId) => {
        if (!cancelled) setState({ pricesByPriceId, loading: false, error: null });
      })
      .catch(() => {
        if (!cancelled) {
          setState({ pricesByPriceId: {}, loading: false, error: 'Prices could not load. Refresh the page to try again.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [environment, clientToken, priceKey]);

  return state;
}
