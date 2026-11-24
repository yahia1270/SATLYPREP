export interface DesmosCalculatorInstance {
  setExpression: (expr: { id?: string; latex?: string; color?: string }) => void;
  setBlank: (options?: { allowUndo?: boolean }) => void;
  updateSettings: (settings: {
    invertedColors?: boolean;
    degreeMode?: boolean;
    keypad?: boolean;
    expressions?: boolean;
    settingsMenu?: boolean;
  }) => void;
  resize: () => void;
  destroy: () => void;
}

export interface DesmosGlobal {
  GraphingCalculator: (
    elt: HTMLElement,
    options?: {
      keypad?: boolean;
      graphpaper?: boolean;
      expressions?: boolean;
      settingsMenu?: boolean;
      zoomButtons?: boolean;
      expressionsTopbar?: boolean;
      invertedColors?: boolean;
      degreeMode?: boolean;
      autosize?: boolean;
    }
  ) => DesmosCalculatorInstance;
}

declare global {
  interface Window {
    Desmos?: DesmosGlobal;
  }
}

const DESMOS_CDN_VERSIONS = ['v1.12', 'v1.11', 'v1.9'] as const;
const SCRIPT_TIMEOUT_MS = 25000;

let desmosLoadPromise: Promise<DesmosGlobal> | null = null;

export function resetDesmosLoader(): void {
  desmosLoadPromise = null;
  if (typeof document !== 'undefined') {
    document
      .querySelectorAll<HTMLScriptElement>('script[data-satly-desmos="true"]')
      .forEach((node) => {
        if (!window.Desmos) {
          node.remove();
        }
      });
  }
}

function loadScriptFromUrl(url: string): Promise<DesmosGlobal> {
  return new Promise<DesmosGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.dataset.satlyDesmos = 'true';
    script.dataset.desmosState = 'loading';

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timeoutId);
      script.onload = null;
      script.onerror = null;
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      script.dataset.desmosState = 'error';
      cleanup();
      script.remove();
      reject(new Error('Desmos script request timed out.'));
    }, SCRIPT_TIMEOUT_MS);

    script.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (window.Desmos && typeof window.Desmos.GraphingCalculator === 'function') {
        script.dataset.desmosState = 'loaded';
        resolve(window.Desmos);
      } else {
        script.dataset.desmosState = 'error';
        script.remove();
        reject(new Error('Desmos library loaded without GraphingCalculator.'));
      }
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      script.dataset.desmosState = 'error';
      cleanup();
      script.remove();
      reject(new Error('Could not load Desmos Graphing Calculator script.'));
    };

    document.head.appendChild(script);
  });
}

export function loadDesmosApi(): Promise<DesmosGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Desmos requires a browser environment.'));
  }
  if (window.Desmos && typeof window.Desmos.GraphingCalculator === 'function') {
    return Promise.resolve(window.Desmos);
  }
  if (desmosLoadPromise) {
    return desmosLoadPromise;
  }

  const existingScripts = document.querySelectorAll<HTMLScriptElement>(
    'script[data-satly-desmos="true"]'
  );
  existingScripts.forEach((el) => {
    if (el.dataset.desmosState !== 'loading') {
      el.remove();
    }
  });

  const DEFAULT_DESMOS_API_KEY = 'dcb31709b452b1cf9dc26972add0fda6';
  const rawEnvKey = String(import.meta.env.VITE_DESMOS_API_KEY || '').trim();
  const apiKey = /^[a-z0-9_-]{16,}$/i.test(rawEnvKey)
    ? rawEnvKey
    : DEFAULT_DESMOS_API_KEY;

  const candidateUrls = [
    '/api/desmos/calculator.js',
    ...DESMOS_CDN_VERSIONS.map(
      (version) =>
        `https://www.desmos.com/api/${version}/calculator.js?apiKey=${encodeURIComponent(
          apiKey
        )}`
    ),
  ];

  desmosLoadPromise = (async () => {
    let lastError: Error | null = null;
    for (const url of candidateUrls) {
      try {
        return await loadScriptFromUrl(url);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('Failed to load Desmos.');
      }
    }
    desmosLoadPromise = null;
    throw (
      lastError ||
      new Error('Could not load Desmos Graphing Calculator. Check network access.')
    );
  })();

  return desmosLoadPromise;
}
