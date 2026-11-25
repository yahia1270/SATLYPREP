import type React from 'react';
import { useEffect, useRef } from 'react';

/**
 * Closes a modal when Escape is pressed. Only the most recently opened modal reacts, so stacked
 * modals close one at a time.
 */
const openStack: number[] = [];
let nextId = 1;

export function useEscapeToClose(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = nextId++;
    openStack.push(id);
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (openStack[openStack.length - 1] !== id) return;
      e.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      const idx = openStack.indexOf(id);
      if (idx >= 0) openStack.splice(idx, 1);
    };
  }, [open]);
}

/** onClick handler for a modal backdrop: closes only when the backdrop itself is clicked. */
export function backdropClose(onClose: () => void) {
  return (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };
}

/** Render-only helper for components that return early before their handlers are defined. */
export function EscapeToClose({ onClose, enabled = true }: { onClose: () => void; enabled?: boolean }) {
  useEscapeToClose(enabled, onClose);
  return null;
}
