import { useEffect, useRef, useState } from 'react';

// Non-native dialogs need a keyboard boundary and a return target.
export function useDialogFocus(open) {
  const panel = useRef(null);
  useEffect(() => {
    const root = panel.current;
    if (!open || !root) return;
    const opener = document.activeElement;
    const controls = () => [...root.querySelectorAll('button:enabled,input:enabled,textarea:enabled,select:enabled,a[href],[tabindex="0"]')]
      .filter(el => el.getClientRects().length && !el.closest('[inert]'));
    const cycle = event => {
      if (event.key !== 'Tab') return;
      const items = controls();
      const last = items.at(-1);
      const first = items[0];
      if (event.target !== (event.shiftKey ? first : last)) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    };
    controls()[0]?.focus({ preventScroll:true });
    root.addEventListener('keydown', cycle);
    return () => {
      root.removeEventListener('keydown', cycle);
      if (document.activeElement === document.body || root.contains(document.activeElement)) {
        opener?.focus({ preventScroll:true });
      }
    };
  }, [open]);
  return panel;
}

// Keep the outgoing panel for one short fade. Callers mark it inert immediately.
export function usePresence(value) {
  const [last, setLast] = useState(value);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (value || reduce) {
      setLast(value);
      return;
    }
    if (!last) return;
    const timer = setTimeout(() => setLast(null), 150);
    return () => clearTimeout(timer);
  }, [value, last, reduce]);
  return value || (!reduce && last);
}

export const exitProps = open => open ? {} : { inert: '', 'aria-hidden': true, 'data-leaving': '' };
