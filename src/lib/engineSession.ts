// Persists the active practice session so a page refresh resumes at the same question.
const KEY = 'satly:engine-session:v1';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface PersistedEngineSession {
  scope: string;
  sessionId: number;
  title?: string;
  questions: any[];
  currentIdx: number;
  progressByQ: Record<number, any>;
  orderMode: string;
  savedAt: number;
}

export function loadEngineSession(scope: string): PersistedEngineSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PersistedEngineSession;
    if (p.scope !== scope || !Array.isArray(p.questions) || p.questions.length === 0) return null;
    if (Date.now() - p.savedAt > MAX_AGE_MS) return null;
    return p;
  } catch {
    return null;
  }
}

export function saveEngineSession(p: Omit<PersistedEngineSession, 'savedAt'>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...p, savedAt: Date.now() }));
  } catch {
    // ignore quota / private mode
  }
}

export function clearEngineSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** Initial `activeSession` state for a parent page. */
export function restoreActiveSession(scope: string): { sessionId: number; title: string; questions: any[] } | null {
  const p = loadEngineSession(scope);
  return p ? { sessionId: p.sessionId, title: p.title ?? '', questions: p.questions } : null;
}
