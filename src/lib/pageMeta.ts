/**
 * The browser-tab title and meta description for each screen.
 *
 * The app is one page, so index.html only carries the home page's title and description. When a
 * student moves between screens, applyPageMeta() swaps both so the tab, the history list,
 * bookmarks and "add to home screen" show the screen's own name. A screen that isn't listed
 * here (a new one, before someone adds it) falls back to the home page's text.
 */

export interface PageMeta {
  title: string;
  description: string;
}

export const DEFAULT_PAGE_META: PageMeta = {
  title: 'SatlyPrep — Digital SAT Learning Platform',
  description:
    'Professional Digital SAT preparation platform featuring a comprehensive Question Bank, FLASH timed drills, adaptive Full-Length Tests, and performance analytics.',
};

const SUFFIX = ' · SatlyPrep';

const PAGES: Record<string, { name: string; description: string }> = {
  'question-bank': {
    name: 'Practice questions',
    description: 'Digital SAT practice questions for Reading and Writing and Math, sorted by topic and difficulty, with full answers.',
  },
  'question-bank-rw': {
    name: 'Reading and Writing questions',
    description: 'Digital SAT Reading and Writing practice by skill, from Words in Context to Boundaries, with explanations.',
  },
  'question-bank-math': {
    name: 'Math questions',
    description: 'Digital SAT Math practice by topic, from linear equations to geometry, with step-by-step answers and Desmos tips.',
  },
  vocabulary: {
    name: 'Vocabulary',
    description: 'Learn high-value Digital SAT words with flashcards, practice quizzes, matching and spaced review.',
  },
  'vocabulary/dashboard': {
    name: 'Vocabulary',
    description: 'Learn high-value Digital SAT words with flashcards, practice quizzes, matching and spaced review.',
  },
  'vocabulary/learn': {
    name: 'Learn new words',
    description: 'Learn new Digital SAT vocabulary words with meanings, examples and quick checks.',
  },
  'vocabulary/practice': {
    name: 'Vocabulary practice',
    description: 'Quiz yourself on Digital SAT vocabulary and keep the words you miss coming back.',
  },
  'vocabulary/flashcards': {
    name: 'Vocabulary flashcards',
    description: 'Flip through Digital SAT vocabulary flashcards and mark the words you know.',
  },
  'vocabulary/matching': {
    name: 'Vocabulary matching',
    description: 'Match Digital SAT words to their meanings in a quick timed game.',
  },
  'vocabulary/my-words': {
    name: 'My words',
    description: 'The Digital SAT vocabulary words you saved, in one list to review.',
  },
  'vocabulary/progress': {
    name: 'Vocabulary progress',
    description: 'See how many Digital SAT words you have learned, reviewed and mastered.',
  },
  rush: {
    name: 'FLASH timed sets',
    description: 'Short timed Digital SAT question sets that train you to answer faster.',
  },
  tests: {
    name: 'Practice tests',
    description: 'Full-length adaptive Digital SAT practice tests with a score report.',
  },
  progress: {
    name: 'My progress',
    description: 'Your Digital SAT practice progress, accuracy and weak topics in one place.',
  },
  saved: {
    name: 'Saved questions',
    description: 'The Digital SAT questions you saved and the ones you got wrong, ready to review.',
  },
  planner: {
    name: 'Study plan',
    description: 'Plan your Digital SAT study week with goals and a to-do list.',
  },
  'student-grades': {
    name: 'Student scores',
    description: 'Real Digital SAT scores from SatlyPrep students.',
  },
  referral: {
    name: 'Invite friends',
    description: 'Invite friends to SatlyPrep and earn free Pro time.',
  },
  settings: {
    name: 'Account settings',
    description: 'Your SatlyPrep profile, SAT goals, membership and security settings.',
  },
  subscribe: {
    name: 'SatlyPrep Pro plans',
    description: 'Pick a SatlyPrep Pro plan: pay once for unlimited Digital SAT practice, FLASH sets and practice tests.',
  },
  'payment-result': {
    name: 'Payment',
    description: 'The result of your SatlyPrep Pro payment.',
  },
  admin: {
    name: 'Admin',
    description: 'SatlyPrep admin console.',
  },
  'review-bank': {
    name: 'Review bank',
    description: 'Review Digital SAT questions by subject.',
  },
  'review-bank-rw': {
    name: 'Reading and Writing review',
    description: 'Review Digital SAT Reading and Writing questions.',
  },
  'review-bank-math': {
    name: 'Math review',
    description: 'Review Digital SAT Math questions.',
  },
  terms: {
    name: 'Terms of Use',
    description: 'The terms for using SatlyPrep, including plans, payments and refunds.',
  },
  privacy: {
    name: 'Privacy Policy',
    description: 'How SatlyPrep collects, uses and protects your information.',
  },
  'refund-policy': {
    name: 'Refund Policy',
    description: 'When and how SatlyPrep Pro payments are refunded, and how to ask for a refund.',
  },
  contact: {
    name: 'Contact us',
    description: 'How to reach SatlyPrep support about your account, payments or questions.',
  },
  'not-found': {
    name: 'Page not found',
    description: 'This SatlyPrep page does not exist. Go back to practice questions or tests.',
  },
};

/** Title and description for a screen, falling back to the home page's text. */
export function pageMetaFor(route: string): PageMeta {
  if (route === 'dashboard') return DEFAULT_PAGE_META;
  const page = PAGES[route];
  if (!page) return DEFAULT_PAGE_META;
  return { title: `${page.name}${SUFFIX}`, description: page.description };
}

/** Every screen that has its own title, for tests. */
export const PAGE_META_ROUTES: readonly string[] = Object.keys(PAGES);

/** Sets the tab title and the meta description tag for a screen. */
export function applyPageMeta(route: string, doc: Document = document): void {
  const meta = pageMetaFor(route);
  doc.title = meta.title;
  let tag = doc.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!tag) {
    tag = doc.createElement('meta');
    tag.setAttribute('name', 'description');
    doc.head.appendChild(tag);
  }
  tag.setAttribute('content', meta.description);
}
