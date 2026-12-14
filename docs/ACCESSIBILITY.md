# Broken links and accessibility

## Unknown addresses (404)

- Real page paths are `/`, `/index.html` and `/payment-result[/<id>]`. Everything else in the app lives after `#`.
- A typed screen path such as `/settings` or `/vocabulary/learn` redirects (302) to `/#settings`.
- Any other unknown path answers **404** with the app, which shows the "We can't find that page" screen.
- A missing file (anything with an extension, such as an old `/assets/*.js`) answers a plain-text 404, so the browser never runs HTML as a script.
- Unknown `/api/*` paths answer a JSON 404 (unchanged).
- An unknown `#hash` on `/` shows the same not-found screen. `#menu` and `#main-content` are in-page anchors and are left alone.
- The route list lives in `src/lib/siteRoutes.ts` and is shared by the client and the server.
- In dev (Vite) the server still answers 200 for every path; the client shows the not-found screen anyway.

## Accessibility fixes in place

- A "Skip to main content" link, and `<main id="main-content">`.
- The mobile menu is a labelled dialog, closes with Escape and moves focus into it.
- Every form field outside Admin has a name (a linked `<label>`, `aria-label` or `aria-labelledby`).
- Light-mode grey text now passes WCAG AA contrast (`slate-500` is `#58687e`, and light grey body text moved from `slate-400` to `slate-500`). Dark-mode grey text moved from `slate-500/600` to `slate-400`.
- Pop-ups (custom practice, FLASH setup, refund policy, word details, submit confirm) are labelled dialogs and close with Escape.
- Answer choices say whether they are selected, correct, wrong or crossed out to screen readers.
- Vocabulary translations carry `lang` so Arabic and other languages are read in the right voice.

`src/lib/accessibility.test.ts` checks the main rules above in CI.

## Left for later

- Admin screens are not covered by these checks.
- Pop-ups close with Escape but do not trap focus inside them.
- Placeholder text and decorative icons still use the lighter grey.
- Some charts show status by colour alone.
- The brand green and amber are low-contrast when used as text on white.
