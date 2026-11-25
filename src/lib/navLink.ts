import type React from 'react';

/**
 * For <a href="#route"> navigation links: a plain left-click is handled in-app (so the FLASH
 * "leave session?" guard and scroll behaviour still run), while middle-click, Ctrl/Cmd-click and
 * Shift-click fall through to the browser so "open in new tab/window" works.
 */
export function navLinkClick(e: React.MouseEvent<HTMLAnchorElement>, go: () => void) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
    return;
  }
  e.preventDefault();
  go();
}
