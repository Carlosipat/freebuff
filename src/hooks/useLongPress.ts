/**
 * useLongPress.ts — press-and-hold gesture for touch screens.
 *
 * Mouse input is ignored: desktop users get the normal right-click menu
 * through `onContextMenu`. A press that moves more than 10px is cancelled,
 * so scrolling never opens the menu.
 */

import { useCallback, useRef } from 'react';

export interface PressPoint {
  x: number;
  y: number;
}

export function useLongPress(onLongPress: (point: PressPoint) => void, delay = 450) {
  const timer = useRef<number | null>(null);
  const origin = useRef<PressPoint>({ x: 0, y: 0 });
  const fired = useRef(false);

  const cancel = useCallback((_e?: React.PointerEvent) => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const start = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    fired.current = false;
    origin.current = { x: e.clientX, y: e.clientY };
    cancel();
    timer.current = window.setTimeout(() => {
      fired.current = true;
      timer.current = null;
      onLongPress(origin.current);
    }, delay);
  }, [cancel, delay, onLongPress]);

  const move = useCallback((e: React.PointerEvent) => {
    if (timer.current === null) return;
    if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) cancel();
  }, [cancel]);

  /** True once after a long press fired — use it to swallow the follow-up click. */
  const consume = useCallback(() => {
    const wasLongPress = fired.current;
    fired.current = false;
    return wasLongPress;
  }, []);

  return {
    handlers: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
    },
    cancel,
    consume,
    firedRef: fired,
  };
}
