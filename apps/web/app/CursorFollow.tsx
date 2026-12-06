"use client";
/* The gasket stays docked in the bottom-right corner, out of the way of content. It bobs gently
   and its figure still animates and leans toward the pointer. Pointer events pass through it. */
import { useEffect, useRef, type ReactNode } from "react";

export function CursorFollow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = localStorage.getItem("violet-motion") === "off";
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const size = el.offsetWidth || 88;
      const x = window.innerWidth - size - 20;
      const y = window.innerHeight - size - 20 + (reduce ? 0 : Math.sin(now / 1000 * 1.1) * 5);
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <div ref={ref} className="companion">{children}</div>;
}
