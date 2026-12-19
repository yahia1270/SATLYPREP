import { renderToStaticMarkup } from 'react-dom/server';
import { DOC_ORDER, LEGAL_DOC_TITLES, LegalDocumentPage, type LegalDoc } from '../pages/LegalDocumentPage.tsx';

/**
 * Real, crawlable addresses for the legal pages: /terms, /privacy, /refund-policy and /contact.
 *
 * The app itself is a single page that draws every screen with JavaScript, so the HTML the server
 * sends for "/" is an empty <div id="root">. Payment providers (Paddle's domain review) and search
 * engines that read the raw HTML therefore found no Terms, Privacy Policy or Refund Policy. For
 * these four paths the server now puts the full text of the page into that <div> before sending
 * it. A visitor with JavaScript then gets the normal app on the same screen (src/App.tsx opens a
 * screen typed as a path), and anyone without it still reads the whole document.
 */
export const LEGAL_PAGE_PATHS: Readonly<Record<string, LegalDoc>> = {
  '/terms': 'terms',
  '/privacy': 'privacy',
  '/refund-policy': 'refund-policy',
  '/contact': 'contact',
};

/** The legal document a request path names (/terms, /Terms/), or null. */
export function legalDocForPath(pathname: string): LegalDoc | null {
  const key = `/${pathname.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase()}`;
  return Object.prototype.hasOwnProperty.call(LEGAL_PAGE_PATHS, key) ? LEGAL_PAGE_PATHS[key] : null;
}

const DESCRIPTIONS: Record<LegalDoc, string> = {
  terms: 'The Terms & Conditions for using SatlyPrep, the Digital SAT learning platform.',
  privacy: 'How SatlyPrep collects, uses, shares and protects your personal data, and your privacy rights.',
  'refund-policy': 'When and how SatlyPrep purchases are refunded, and how to ask for a refund.',
  contact: 'How to contact SatlyPrep support.',
};

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The page's body: site name, the document, and links to every legal page. Plain links only. */
export function renderLegalBody(doc: LegalDoc): string {
  const article = renderToStaticMarkup(<LegalDocumentPage doc={doc} onNavigate={() => {}} />);
  const links = DOC_ORDER.map(
    (d) => `<a href="/${d}" class="text-blue-600 dark:text-blue-400 underline">${LEGAL_DOC_TITLES[d]}</a>`
  ).join(' · ');
  return (
    '<div class="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-4 py-8">' +
    '<header class="max-w-3xl mx-auto mb-6"><a href="/" class="font-display font-bold text-lg">SatlyPrep</a></header>' +
    `<main id="main-content">${article}</main>` +
    `<footer class="max-w-3xl mx-auto mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 text-sm space-y-2"><nav aria-label="Legal and contact">${links}</nav>` +
    '<p class="text-slate-500">SatlyPrep is an independent website and is not affiliated with or endorsed by the College Board. SAT® is a registered trademark of the College Board.</p></footer>' +
    '</div>'
  );
}

/**
 * Turns the built index.html into the page for one legal document: its own title, description and
 * canonical address, and the document's text inside <div id="root">.
 */
export function renderLegalPageHtml(indexHtml: string, doc: LegalDoc): string {
  const title = `${LEGAL_DOC_TITLES[doc]} — SatlyPrep`;
  const description = escapeAttr(DESCRIPTIONS[doc]);
  return indexHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeAttr(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escapeAttr(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${escapeAttr(title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<link rel="canonical" href="[^"]*?)\/?(")/, `$1/${doc}$2`)
    .replace(/(<meta property="og:url" content="[^"]*?)\/?(")/, `$1/${doc}$2`)
    .replace(
      /<div id="root">[\s\S]*?<\/div>(?=\s*(?:<noscript|<script|<\/body>|$))/,
      () => `<div id="root">${renderLegalBody(doc)}</div>`
    );
}
