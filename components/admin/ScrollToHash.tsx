"use client";

import { useEffect } from "react";

const SETTLE_MS = 5000;
const USER_SCROLL_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/**
 * Scrolls to `#id` once the card holding it renders. Cards stream in after the page loads,
 * so the browser's own jump to the anchor finds nothing, and cards above that finish later
 * push it down. So it keeps the anchor in place while the page grows, until the reader
 * scrolls or the page settles.
 */
export default function ScrollToHash({ id }: { id: string }) {
  useEffect(() => {
    const target = document.getElementById(id);
    if (window.location.hash !== `#${id}` || !target) return;

    const align = () => target.scrollIntoView();
    const resize = new ResizeObserver(align);
    const stop = () => {
      resize.disconnect();
      clearTimeout(timer);
      USER_SCROLL_EVENTS.forEach((name) => window.removeEventListener(name, stop));
    };
    const timer = setTimeout(stop, SETTLE_MS);
    USER_SCROLL_EVENTS.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    resize.observe(document.body);
    align();
    return stop;
  }, [id]);
  return null;
}
