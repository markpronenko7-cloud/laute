import { useEffect, useRef } from 'react';

// Keep native clicks for taps and keyboard users. A drag commits only on release.
export function useGlassSlide(selector) {
  const gesture = useRef(null);
  const swallowClick = useRef(false);

  function reset() {
    const state = gesture.current;
    if (!state) return;
    clearTimeout(state.timer);
    state.root.removeAttribute('data-sliding');
    state.target?.removeAttribute('data-preview');
    gesture.current = null;
  }

  useEffect(() => reset, []);

  function preview(state, x, y) {
    const { root, items } = state;
    const frame = root.getBoundingClientRect();
    const inside = x >= frame.left && x <= frame.right && y >= frame.top - 10 && y <= frame.bottom + 10;
    // Split gaps between neighbours so the lens never flickers between buttons.
    const item = inside && items.find(({ rect }, i) => {
      const next = items[i + 1];
      return !next || x < (rect.right + next.rect.left) / 2;
    });
    if (item) {
      const centre = item.rect.left + item.rect.width / 2;
      const drift = Math.max(-7, Math.min(7, (x - centre) * .32));
      root.style.setProperty('--drift', drift + 'px');
    }
    if (item?.button === state.target) return;
    state.target?.removeAttribute('data-preview');
    state.target = item?.button;
    if (!item) {
      root.removeAttribute('data-sliding');
      return;
    }
    const { button, rect } = item;
    root.style.setProperty('--slide-x', (rect.left - frame.left - root.clientLeft) + 'px');
    root.style.setProperty('--slide-width', rect.width + 'px');
    button.setAttribute('data-preview', '');
    root.setAttribute('data-sliding', '');
  }

  return {
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0) return;
      swallowClick.current = false;
      const start = event.target.closest(selector);
      if (!start || start.disabled) return;
      reset();
      const root = event.currentTarget;
      const items = [...root.querySelectorAll(selector)]
        .filter(button => button.offsetWidth && !button.disabled && getComputedStyle(button).visibility !== 'hidden')
        .map(button => ({ button, rect: button.getBoundingClientRect() }));
      if (items.length < 2) return;
      const { pointerId, clientX: x, clientY: y } = event;
      start.setPointerCapture(pointerId);
      const state = { pointerId, root, items, x, y, dragging:false };
      gesture.current = state;
      state.timer = setTimeout(() => {
        state.dragging = true;
        preview(state, x, y);
      }, 180);
    },
    onPointerMove(event) {
      const state = gesture.current;
      if (!state || state.pointerId !== event.pointerId) return;
      if (!state.dragging && Math.abs(event.clientX - state.x) < 7) return;
      clearTimeout(state.timer);
      state.dragging = true;
      preview(state, event.clientX, event.clientY);
    },
    onPointerUp(event) {
      const state = gesture.current;
      if (!state || state.pointerId !== event.pointerId) return;
      if (state.dragging) preview(state, event.clientX, event.clientY);
      reset();
      if (state.dragging) {
        swallowClick.current = true;
        state.target?.click();
      }
    },
    onPointerCancel: reset,
    onLostPointerCapture: reset,
    onContextMenu(event) { if (gesture.current) event.preventDefault(); },
    onClickCapture(event) {
      if (swallowClick.current && event.detail > 0) {
        swallowClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }
    }
  };
}
