"use client";
/**
 * Swipe gestures with Pointer Events (works for touch, mouse and pen).
 *
 * Performance: the card follows the finger by writing `transform` straight to the
 * element's style inside requestAnimationFrame, never through React state, so a drag
 * is a compositor-only animation and stays at 60 fps on a mid-range phone. React only
 * hears about the final swipe.
 *
 * A swipe fires when the drag passes ~28% of the card width (or a fast flick).
 * `hint` reports the direction being dragged toward so the UI can show a label.
 */
import { useCallback, useEffect, useRef } from "react";

export type SwipeDir = "left" | "right" | "up" | "down";

export type SwipeOptions = {
  onSwipe: (dir: SwipeDir) => void;
  onTap?: () => void;
  onHint?: (dir: SwipeDir | null) => void;
  enabled?: SwipeDir[];
  disabled?: boolean;
};

const THRESHOLD = 0.28;
const FLICK_VELOCITY = 0.6; // px per ms

export function useSwipe<T extends HTMLElement>({ onSwipe, onTap, onHint, enabled = ["left", "right", "up", "down"], disabled }: SwipeOptions) {
  const ref = useRef<T | null>(null);
  const start = useRef<{ x: number; y: number; t: number; id: number } | null>(null);
  const delta = useRef({ x: 0, y: 0 });
  const frame = useRef(0);
  const lastHint = useRef<SwipeDir | null>(null);
  // Keep the latest callbacks without re-binding listeners each render.
  const cb = useRef({ onSwipe, onTap, onHint, enabled, disabled });
  useEffect(() => { cb.current = { onSwipe, onTap, onHint, enabled, disabled }; });

  const paint = useCallback(() => {
    frame.current = 0;
    const el = ref.current;
    if (!el) return;
    const { x, y } = delta.current;
    el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${x / 18}deg)`;
  }, []);

  const dirOf = (x: number, y: number, w: number, h: number): SwipeDir | null => {
    const ax = Math.abs(x) / w;
    const ay = Math.abs(y) / h;
    if (Math.max(ax, ay) < 0.08) return null;
    const d: SwipeDir = ax > ay ? (x > 0 ? "right" : "left") : y > 0 ? "down" : "up";
    return cb.current.enabled.includes(d) ? d : null;
  };

  const reset = useCallback((animate: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = animate ? "transform 180ms cubic-bezier(.2,.9,.3,1.2)" : "none";
    el.style.transform = "translate3d(0,0,0)";
    delta.current = { x: 0, y: 0 };
  }, []);

  /** Animate the card off-screen in a direction, then call back. Also used by buttons. */
  const fling = useCallback((dir: SwipeDir, done?: () => void) => {
    const el = ref.current;
    if (!el) { done?.(); return; }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const to = dir === "left" ? [-w * 1.2, delta.current.y] : dir === "right" ? [w * 1.2, delta.current.y] : dir === "up" ? [delta.current.x, -h] : [delta.current.x, h];
    el.style.transition = "transform 160ms ease-in";
    el.style.transform = `translate3d(${to[0]}px, ${to[1]}px, 0) rotate(${(to[0] ?? 0) / 30}deg)`;
    window.setTimeout(() => { reset(false); done?.(); }, 160);
  }, [reset]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      if (cb.current.disabled || start.current) return;
      // Let buttons inside the card work normally.
      if ((e.target as HTMLElement).closest("button, input, textarea, a")) return;
      start.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
      el.setPointerCapture(e.pointerId);
      el.style.transition = "none";
    };
    const move = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      delta.current = { x: e.clientX - s.x, y: e.clientY - s.y };
      const d = dirOf(delta.current.x, delta.current.y, el.offsetWidth || 1, el.offsetHeight || 1);
      if (d !== lastHint.current) { lastHint.current = d; cb.current.onHint?.(d); }
      if (!frame.current) frame.current = requestAnimationFrame(paint);
    };
    const up = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.id) return;
      start.current = null;
      const { x, y } = delta.current;
      const dt = Math.max(1, performance.now() - s.t);
      const w = el.offsetWidth || 1;
      const h = el.offsetHeight || 1;
      const far = Math.max(Math.abs(x) / w, Math.abs(y) / h) > THRESHOLD;
      const fast = Math.hypot(x, y) / dt > FLICK_VELOCITY && Math.hypot(x, y) > 30;
      const d = dirOf(x, y, w, h);
      lastHint.current = null;
      cb.current.onHint?.(null);
      if (d && (far || fast)) {
        fling(d, () => cb.current.onSwipe(d));
      } else {
        if (Math.hypot(x, y) < 8) cb.current.onTap?.();
        reset(true);
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  // Listeners read fresh callbacks via cb.current, so they bind once per mount.
  }, [paint, fling, reset]);

  return { ref, fling };
}
