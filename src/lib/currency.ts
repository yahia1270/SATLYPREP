/**
 * Shows prices in the visitor's own currency. Amounts are converted for display only: the charge
 * is always made in EGP, so checkout screens must also show the exact EGP amount.
 */
export const BASE_CURRENCY = 'EGP';

/** Units of each currency that 1 EGP buys. */
export type ExchangeRates = Record<string, number>;

const COUNTRY_CURRENCY: Record<string, string> = {
  EG: 'EGP', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD',
  SA: 'SAR', AE: 'AED', KW: 'KWD', QA: 'QAR', BH: 'BHD', OM: 'OMR', JO: 'JOD',
  IQ: 'IQD', LB: 'LBP', LY: 'LYD', MA: 'MAD', DZ: 'DZD', TN: 'TND', SD: 'SDG', YE: 'YER',
  TR: 'TRY', IL: 'ILS', PS: 'ILS',
  AT: 'EUR', BE: 'EUR', CY: 'EUR', DE: 'EUR', EE: 'EUR', ES: 'EUR', FI: 'EUR', FR: 'EUR',
  GR: 'EUR', HR: 'EUR', IE: 'EUR', IT: 'EUR', LT: 'EUR', LU: 'EUR', LV: 'EUR', MT: 'EUR',
  NL: 'EUR', PT: 'EUR', SI: 'EUR', SK: 'EUR',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON',
  BG: 'BGN', UA: 'UAH', RU: 'RUB',
  IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
  CN: 'CNY', HK: 'HKD', TW: 'TWD', JP: 'JPY', KR: 'KRW', SG: 'SGD', MY: 'MYR', TH: 'THB',
  VN: 'VND', ID: 'IDR', PH: 'PHP', KZ: 'KZT', UZ: 'UZS', AZ: 'AZN',
  NG: 'NGN', GH: 'GHS', KE: 'KES', ET: 'ETB', TZ: 'TZS', ZA: 'ZAR',
  BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN',
};

/** The device time zone is a better guide to location than its language (often en-US). */
const ZONE_COUNTRY: Record<string, string> = {
  'Africa/Cairo': 'EG', 'Egypt': 'EG',
  'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA',
  'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM', 'Asia/Amman': 'JO', 'Asia/Baghdad': 'IQ',
  'Asia/Beirut': 'LB', 'Africa/Tripoli': 'LY', 'Africa/Casablanca': 'MA',
  'Africa/Algiers': 'DZ', 'Africa/Tunis': 'TN', 'Africa/Khartoum': 'SD', 'Asia/Aden': 'YE',
  'Europe/Istanbul': 'TR', 'Asia/Jerusalem': 'IL', 'Asia/Gaza': 'PS', 'Asia/Hebron': 'PS',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
  'America/Phoenix': 'US', 'America/Los_Angeles': 'US', 'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US', 'America/Detroit': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA', 'America/Halifax': 'CA', 'America/Montreal': 'CA',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Lisbon': 'PT',
  'Europe/Athens': 'GR', 'Europe/Helsinki': 'FI', 'Europe/Zurich': 'CH',
  'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK',
  'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU',
  'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Kyiv': 'UA', 'Europe/Moscow': 'RU',
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
  'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP', 'Asia/Shanghai': 'CN',
  'Asia/Hong_Kong': 'HK', 'Asia/Taipei': 'TW', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR',
  'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH',
  'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH',
  'Asia/Almaty': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Baku': 'AZ',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Pacific/Auckland': 'NZ',
  'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Nairobi': 'KE',
  'Africa/Addis_Ababa': 'ET', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Johannesburg': 'ZA',
  'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX',
  'America/Argentina/Buenos_Aires': 'AR', 'America/Santiago': 'CL',
  'America/Bogota': 'CO', 'America/Lima': 'PE',
};

/** Time zone first, then the region in the browser language, then US dollars. */
export function detectCurrency(timeZone?: string, languages: readonly string[] = []): string {
  const zoneCountry = timeZone ? ZONE_COUNTRY[timeZone] : undefined;
  if (zoneCountry) return COUNTRY_CURRENCY[zoneCountry];
  for (const tag of languages) {
    const region = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(tag)?.[1]?.toUpperCase();
    if (region && COUNTRY_CURRENCY[region]) return COUNTRY_CURRENCY[region];
  }
  return 'USD';
}

/** "≈ $9.80" in the visitor's currency, or the exact "500 EGP" when no conversion applies. */
export function formatPrice(
  amountEgp: number,
  currency: string,
  rates: ExchangeRates | null
): string {
  const rate = rates?.[currency];
  if (currency === BASE_CURRENCY || !rate || !(rate > 0)) {
    return `${amountEgp.toLocaleString('en-US')} ${BASE_CURRENCY}`;
  }
  const value = amountEgp * rate;
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    ...(value >= 100 || value === 0 ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).format(value);
  return value === 0 ? formatted : `≈ ${formatted}`;
}

/** Converts every "N EGP" inside server-written text such as "100 EGP off". */
export function localizePriceText(
  text: string,
  currency: string,
  rates: ExchangeRates | null
): string {
  return text.replace(/(\d[\d,]*(?:\.\d+)?)\s*egp\b/gi, (_match, amount: string) =>
    formatPrice(Number(amount.replace(/,/g, '')), currency, rates)
  );
}
