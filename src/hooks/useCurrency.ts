import { useEffect, useMemo, useState } from 'react';
import {
  BASE_CURRENCY,
  detectCurrency,
  formatPrice,
  localizePriceText,
  type ExchangeRates,
} from '../lib/currency.ts';

let ratesRequest: Promise<ExchangeRates | null> | null = null;

function loadRates(): Promise<ExchangeRates | null> {
  ratesRequest ??= fetch('/api/account/exchange-rates')
    .then((res) => (res.ok ? res.json() : null))
    .then((data: { rates?: ExchangeRates | null } | null) => data?.rates ?? null)
    .catch(() => null)
    .then((rates) => {
      // Try again on the next screen if the rates could not be loaded.
      if (!rates) ratesRequest = null;
      return rates;
    });
  return ratesRequest;
}

export function useCurrency() {
  const currency = useMemo(
    () => detectCurrency(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.languages),
    []
  );
  const [rates, setRates] = useState<ExchangeRates | null>(null);

  useEffect(() => {
    if (currency === BASE_CURRENCY) return;
    let active = true;
    loadRates().then((next) => {
      if (active) setRates(next);
    });
    return () => {
      active = false;
    };
  }, [currency]);

  return {
    /** The visitor's detected currency (from the device time zone, then its language). */
    currency,
    /** True when the shown prices are conversions rather than the charged EGP amount. */
    isConverted: currency !== BASE_CURRENCY && Boolean(rates?.[currency]),
    price: (amountEgp: number) => formatPrice(amountEgp, currency, rates),
    priceText: (text: string) => localizePriceText(text, currency, rates),
  };
}
