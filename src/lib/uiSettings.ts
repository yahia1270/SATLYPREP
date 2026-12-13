export type HideableTabId =
  | 'question-bank'
  | 'vocabulary'
  | 'rush'
  | 'tests'
  | 'progress'
  | 'saved'
  | 'planner'
  | 'student-grades'
  | 'referral'
  | 'subscribe';

export interface HideableTabMeta {
  id: HideableTabId;
  label: string;
  description: string;
}

export const HIDEABLE_TABS: readonly HideableTabMeta[] = [
  {
    id: 'student-grades',
    label: 'Student Results',
    description: 'Hides the Student Results tab and public score gallery for all users.',
  },
  {
    id: 'question-bank',
    label: 'Question Bank',
    description: 'Hides Question Bank, Reading & Writing, and Math practice banks.',
  },
  {
    id: 'vocabulary',
    label: 'Vocabulary',
    description: 'Hides the SAT Vocabulary Learning System tab for all users.',
  },
  {
    id: 'rush',
    label: 'FLASH',
    description: 'Hides the timed FLASH drill tab for all users.',
  },
  {
    id: 'tests',
    label: 'Full-Length Tests',
    description: 'Hides the adaptive Full-Length Tests tab for all users.',
  },
  {
    id: 'progress',
    label: 'My Progress',
    description: 'Hides the My Progress analytics tab for all users.',
  },
  {
    id: 'saved',
    label: 'Saved Questions',
    description: 'Hides Saved Questions and recent mistakes review.',
  },
  {
    id: 'planner',
    label: 'Study Planner',
    description: 'Hides the Study Planner tab for all users.',
  },
  {
    id: 'referral',
    label: 'Referral',
    description: 'Hides the Referral tab for all users.',
  },
  {
    id: 'subscribe',
    label: 'Upgrade',
    description: 'Hides the Upgrade subscription tab for all users.',
  },
] as const;

export const HIDEABLE_TAB_IDS = HIDEABLE_TABS.map((t) => t.id) as [
  HideableTabId,
  ...HideableTabId[],
];

const HIDEABLE_TAB_SET = new Set<string>(HIDEABLE_TAB_IDS);

export function sanitizeHiddenTabs(raw: unknown): HideableTabId[] {
  if (!Array.isArray(raw)) return [];
  const out: HideableTabId[] = [];
  const seen = new Set<HideableTabId>();
  for (const item of raw) {
    if (typeof item === 'string' && HIDEABLE_TAB_SET.has(item)) {
      const tabId = item as HideableTabId;
      if (!seen.has(tabId)) {
        seen.add(tabId);
        out.push(tabId);
      }
    }
  }
  return out;
}

export function isRouteHidden(route: string, hiddenTabs: readonly string[]): boolean {
  if (!hiddenTabs || hiddenTabs.length === 0) return false;
  if (route === 'question-bank-rw' || route === 'question-bank-math') {
    return hiddenTabs.includes('question-bank');
  }
  if (route === 'vocabulary' || route.startsWith('vocabulary/')) {
    return hiddenTabs.includes('vocabulary');
  }
  return hiddenTabs.includes(route);
}
