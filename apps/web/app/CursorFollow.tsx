"use client";
/* Keeps its child (the gasket) moving on every page and gliding after the cursor with a soft spring.
   It never blocks clicks: pointer events pass through to the page underneath. */
import { useEffect, useRef, type ReactNode } from "react";

export function CursorFollow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = localStorage.getItem("violet-motion") === "off";
    const size = el.offsetWidth || 64;
    let tx = window.innerWidth - size - 24, ty = window.innerHeight - size - 24;
    let x = tx, y = ty, vx = 0, vy = 0;
    const onMove = (e: PointerEvent) => { tx = e.clientX + 28; ty = e.clientY + 18; };
    window.addEventListener("pointermove", onMove, { passive: true });

    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (reduce) { el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`; return; }
      // Critically damped spring: smooth glide, no overshoot jitter.
      const k = 18, c = 2 * Math.sqrt(k);
      vx += ((tx - x) * k - vx * c) * dt; x += vx * dt;
      vy += ((ty - y) * k - vy * c) * dt; y += vy * dt;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", onMove); };
  }, []);

  return <div ref={ref} className="companion">{children}</div>;
}
