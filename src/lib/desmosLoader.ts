export interface DesmosCalculatorInstance {
  resize: () => void;
  destroy: () => void;
  setExpression?: (expression: { id?: string; latex?: string; [key: string]: unknown }) => void;
  getState?: () => unknown;
  setState?: (state: unknown) => void;
  setBlank?: () => void;
}

export interface DesmosNamespace {
  GraphingCalculator: (
    element: HTMLElement,
    options?: Record<string, unknown>
  ) => DesmosCalculatorInstance;
  ScientificCalculator: (
    element: HTMLElement,
    options?: Record<string, unknown>
  ) => DesmosCalculatorInstance;
}

declare global {
  interface Window {
    Desmos?: DesmosNamespace;
  }
}

const DEFAULT_DESMOS_API_KEY = 'dcb31709b452b1cf9dc26972add0fda6';
const DESMOS_API_VERSION = 'v1.10';
const DESMOS_LOAD_TIMEOUT_MS = 10000;

let desmosLoadPromise: Promise<DesmosNamespace> | null = null;

function resolveDesmosApiKey(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_DESMOS_API_KEY as string | undefined)
      : undefined;
  const trimmed = configured?.trim().replace(/^['"]|['"]$/g, '').trim();
  return trimmed || DEFAULT_DESMOS_API_KEY;
}

export function loadDesmosApi(): Promise<DesmosNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Desmos requires a browser environment.'));
  }

  if (
    typeof window.Desmos?.GraphingCalculator === 'function' &&
    typeof window.Desmos?.ScientificCalculator === 'function'
  ) {
    return Promise.resolve(window.Desmos);
  }

  if (desmosLoadPromise) {
    return desmosLoadPromise;
  }

  desmosLoadPromise = new Promise<DesmosNamespace>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-satly-desmos="true"]'
    );

    let settled = false;
    const finishResolve = () => {
      if (settled) return;
      if (
        window.Desmos &&
        typeof window.Desmos.GraphingCalculator === 'function' &&
        typeof window.Desmos.ScientificCalculator === 'function'
      ) {
        settled = true;
        window.clearTimeout(timer);
        resolve(window.Desmos);
      } else {
        finishReject(new Error('Desmos API loaded without calculator constructors.'));
      }
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      desmosLoadPromise = null;
      reject(err);
    };

    const timer = window.setTimeout(() => {
      finishReject(new Error('Timed out loading Desmos calculator script.'));
    }, DESMOS_LOAD_TIMEOUT_MS);

    if (existingScript) {
      existingScript.addEventListener('load', finishResolve, { once: true });
      existingScript.addEventListener(
        'error',
        () => finishReject(new Error('Failed to load Desmos calculator script.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = `https://www.desmos.com/api/${DESMOS_API_VERSION}/calculator.js?apiKey=${encodeURIComponent(
      resolveDesmosApiKey()
    )}`;
    script.async = true;
    script.defer = true;
    script.dataset.satlyDesmos = 'true';
    script.onload = finishResolve;
    script.onerror = () => finishReject(new Error('Failed to load Desmos calculator script.'));
    document.head.appendChild(script);
  });

  return desmosLoadPromise;
}
