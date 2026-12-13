"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

const TRIGGER = 70; // px of indicator travel (finger moves 2x) that reloads on release

/** An installed iOS web app has no reload button or pull-to-refresh, so give it one. */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const pullRef = useRef(0);

  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!standalone) return;
    let start: { x: number; y: number } | null = null;
    const set = (v: number) => { pullRef.current = v; setPull(v); };

    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1 || window.scrollY > 0 || document.querySelector('[role="dialog"]')) return;
      // A list scrolled inside its own box is scrolling, not pulling the page.
      for (let el = e.target as HTMLElement | null; el; el = el.parentElement) if (el.scrollTop > 0) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      const dx = Math.abs(e.touches[0].clientX - start.x);
      if (dy <= 0 || dx > dy) { start = null; set(0); return; } // upward or sideways: a scroll or swipe
      set(Math.min(TRIGGER * 1.4, dy / 2));
    };
    const onEnd = () => {
      if (start && pullRef.current >= TRIGGER) { location.reload(); return; }
      start = null;
      set(0);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  if (pull <= 0) return null;
  const ready = pull >= TRIGGER;
  return (
    <div
      role="status"
      aria-label={ready ? "Release to refresh" : "Pull to refresh"}
      className="pointer-events-none fixed left-1/2 z-[60] flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full bg-[var(--card-bg)] shadow-card"
      style={{ top: `calc(env(safe-area-inset-top, 0px) + ${pull - 32}px)`, opacity: Math.min(1, pull / TRIGGER) }}
    >
      <RefreshCw className={ready ? "h-5 w-5 text-accent" : "h-5 w-5 text-text-secondary"} style={{ transform: `rotate(${(pull / TRIGGER) * 270}deg)` }} />
    </div>
  );
}
