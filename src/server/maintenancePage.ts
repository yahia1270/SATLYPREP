/**
 * The page students see while the site is unavailable (HTTP 503), for example during a
 * deploy before the new build is in place. It is one self-contained HTML string: no app
 * bundle, scripts, fonts or images, because none of those may exist yet when it is shown.
 * It matches the look of the "page not found" screen, follows light and dark mode, and
 * reloads itself every 30 seconds with a meta refresh (no JavaScript, so the CSP allows it).
 */
export const MAINTENANCE_RETRY_SECONDS = 30;

export const MAINTENANCE_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="${MAINTENANCE_RETRY_SECONDS}">
<title>Back in a moment · SatlyPrep</title>
<style>
  :root { color-scheme: light dark; --bg: #F4F7FC; --card: #FFFFFF; --border: #D4DFEE; --text: #0B1F3B; --muted: #475569; --accent: #2563EB; --accent-soft: #EFF6FF; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #020617; --card: #0F172A; --border: #1E293B; --text: #F8FAFC; --muted: #CBD5E1; --accent: #60A5FA; --accent-soft: rgba(37, 99, 235, 0.18); }
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--bg); color: var(--text);
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
  main { width: 100%; max-width: 36rem; text-align: center; background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 40px 24px; }
  .icon { margin: 0 auto; width: 56px; height: 56px; border-radius: 16px; background: var(--accent-soft); color: var(--accent); display: flex; align-items: center; justify-content: center; }
  .code { margin: 20px 0 0; font-size: 14px; font-weight: 600; color: var(--accent); font-variant-numeric: tabular-nums; }
  h1 { margin: 4px 0 0; font-size: 28px; line-height: 1.2; }
  p.lead { margin: 12px 0 0; font-size: 15px; line-height: 1.6; color: var(--muted); }
  a.button { margin-top: 24px; display: inline-block; border-radius: 12px; background: #2563EB; color: #FFFFFF; padding: 10px 20px; font-size: 14px; font-weight: 600; text-decoration: none; }
  a.button:hover { background: #1D4ED8; }
  a.button:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
  p.note { margin: 16px 0 0; font-size: 13px; color: var(--muted); }
  .brand { margin: 24px 0 0; font-size: 13px; font-weight: 700; letter-spacing: 0.02em; color: var(--muted); }
  @media (max-width: 480px) { main { padding: 32px 20px; } h1 { font-size: 24px; } }
</style>
</head>
<body>
<main aria-labelledby="title">
  <div class="icon" aria-hidden="true">
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
    </svg>
  </div>
  <p class="code">503</p>
  <h1 id="title">We'll be right back</h1>
  <p class="lead">SatlyPrep is being updated. Your account and saved progress are safe.</p>
  <a class="button" href="/">Try again</a>
  <p class="note">This page checks again by itself every ${MAINTENANCE_RETRY_SECONDS} seconds.</p>
  <p class="brand">SatlyPrep</p>
</main>
</body>
</html>
`;
