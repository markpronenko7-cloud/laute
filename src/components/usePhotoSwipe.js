import { useRef } from 'react';

export function usePhotoSwipe(change) {
  const start = useRef(null);
  return {
    onTouchStart(event) {
      start.current = event.touches.length === 1 ? event.touches[0] : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event) {
      const first = start.current;
      start.current = null;
      if (!first || event.touches.length || !event.changedTouches.length) return;
      const last = event.changedTouches[0];
      const dx = first.clientX - last.clientX;
      if (Math.abs(dx) > Math.max(36, Math.abs(first.clientY - last.clientY) * 1.3)) {
        change(Math.sign(dx));
      }
    },
  };
}
