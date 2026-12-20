import { useEffect, useState } from 'react';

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
