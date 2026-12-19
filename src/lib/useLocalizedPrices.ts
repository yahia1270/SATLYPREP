import { useEffect, useState } from 'react';
import type { PaddlePublicConfig, PublicSale } from './paddlePublicConfig.ts';
import { previewLocalizedPrices } from './paddleClient.ts';

export interface LocalizedPrices {
  /** Paddle's formatted total for each price id, in the visitor's currency. */
  pricesByPriceId: Record<string, string>;
  /** The same plans' first-payment price with the sale applied (empty when no sale). */
  salePricesByPriceId: Record<string, string>;
  loading: boolean;
  /** Set when Paddle couldn't price the plans (the page then shows no amounts). */
  error: string | null;
}

/**
 * Asks Paddle.js for every plan's price in the visitor's own currency (Paddle.PricePreview, with
 * no country sent). Runs only when checkout is configured, and only once per set of prices.
 */
export function useLocalizedPrices(paddle: PaddlePublicConfig, sale: PublicSale | null = null): LocalizedPrices {
  const environment = paddle.enabled ? paddle.environment : null;
  const clientToken = paddle.enabled ? paddle.clientToken : null;
  // Paddle Retain: Paddle.js often starts here, so pass the signed-in student's Paddle customer id.
  const customerId = paddle.enabled ? paddle.customerId ?? null : null;
  const priceKey = paddle.enabled ? paddle.plans.map((p) => p.priceId).join(',') : '';
  const saleDiscountId = sale?.discountId ?? null;
  const [state, setState] = useState<LocalizedPrices>({
    pricesByPriceId: {},
    salePricesByPriceId: {},
    loading: false,
    error: null,
  });

  useEffect(() => {
    if (!environment || !clientToken || !priceKey) {
      setState({ pricesByPriceId: {}, salePricesByPriceId: {}, loading: false, error: null });
      return;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    const priceIds = priceKey.split(',');
    previewLocalizedPrices({ environment, clientToken, customerId, priceIds })
      .then(async (pricesByPriceId) => {
        // The sale price is optional: if Paddle can't preview it, the page shows the normal price
        // with no sale rather than a discount it can't back up.
        const salePricesByPriceId = saleDiscountId
          ? await previewLocalizedPrices({ environment, clientToken, customerId, priceIds, discountId: saleDiscountId }).catch(() => ({}))
          : {};
        if (!cancelled) setState({ pricesByPriceId, salePricesByPriceId, loading: false, error: null });
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            pricesByPriceId: {},
            salePricesByPriceId: {},
            loading: false,
            error: 'Prices could not load. Refresh the page to try again.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [environment, clientToken, customerId, priceKey, saleDiscountId]);

  return state;
}
