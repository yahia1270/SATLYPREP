// Applies the saved light/dark theme before the app renders, so the page never flashes the
// wrong colours. Kept as a file (not inline in index.html) so the Content Security Policy can
// refuse inline scripts.
(function () {
  try {
    var saved = localStorage.getItem('satly-theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (saved === 'dark' || (!saved && prefersDark)) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
