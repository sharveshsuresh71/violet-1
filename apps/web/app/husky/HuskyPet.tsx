"use client";
import { useEffect, useRef, useState } from "react";
import { HuskyEngine, type HuskyMode, type HuskyMood } from "./engine";

export type { HuskyMode, HuskyMood };

type Props = {
  mode: HuskyMode;
  mood?: HuskyMood;
  size?: number | string;      // css size (square)
  face?: boolean;              // close-up on the face
  interactive?: boolean;       // follows the pointer, reacts to taps
  label?: string;
  className?: string;
};

/** Live 3D husky. Falls back to a plain paw badge if WebGL is unavailable. */
export function HuskyPet({ mode, mood = "idle", size = 240, face = false, interactive = true, label = "Violet, your husky companion", className }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const eng = useRef<HuskyEngine | null>(null);
  const [fail, setFail] = useState(false);
  const opts = useRef({ mode, mood, face });
  opts.current = { mode, mood, face };

  useEffect(() => {
    const canvas = cv.current; if (!canvas) return;
    let e: HuskyEngine;
    try { e = new HuskyEngine(canvas); } catch { setFail(true); return; }
    eng.current = e;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    e.set({ ...opts.current, reduceMotion: true });
    let raf = 0, visible = true, running = true, lastDraw = 0, slowFrames = 0;

    const fit = () => { const r = canvas.getBoundingClientRect(); e.resize(r.width, r.height, window.devicePixelRatio || 1); };
    const ro = new ResizeObserver(fit); ro.observe(canvas); fit();
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0 }); io.observe(canvas);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!running || !visible || document.hidden) return;
      if (now - lastDraw < 33) return;           // ~30fps is plenty for a pet
      lastDraw = now;
      e.set({ ...opts.current, reduceMotion: false });
      const ms = e.frame(now);
      // adapt resolution on slow devices
      if (ms > 38) { if (++slowFrames > 20 && e.scale > .45) { e.scale *= .8; slowFrames = 0; fit(); } } else slowFrames = Math.max(0, slowFrames - 1);
    };
    if (reduce) { e.frame(performance.now(), true); }
    else raf = requestAnimationFrame(loop);

    const onLost = (ev: Event) => { ev.preventDefault(); running = false; };
    canvas.addEventListener("webglcontextlost", onLost);
    const onMove = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      e.setLook(((ev.clientX - (r.left + r.width / 2)) / Math.max(r.width, 320)) * 2.2, -((ev.clientY - (r.top + r.height * .35)) / Math.max(r.height, 320)) * 2.2);
    };
    const onLeave = () => e.setLook(0, 0);
    if (interactive && !reduce) { window.addEventListener("pointermove", onMove, { passive: true }); document.addEventListener("pointerleave", onLeave); }
    return () => {
      running = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      window.removeEventListener("pointermove", onMove); document.removeEventListener("pointerleave", onLeave);
      e.gl.getExtension("WEBGL_lose_context")?.loseContext();
      eng.current = null;
    };
  }, [interactive]);

  const px = typeof size === "number" ? `${size}px` : size;
  if (fail) return <span className={`husky-fallback ${className ?? ""}`} style={{ width: px, height: px }} role="img" aria-label={label}>🐾</span>;
  return (
    <canvas ref={cv} className={`husky-canvas ${className ?? ""}`} style={{ width: px, height: px }} role="img" aria-label={label}
      onPointerDown={() => interactive && eng.current?.poke()} />
  );
}

/* Small avatars reuse one cached still of the husky so a long chat doesn't create dozens of WebGL contexts. */
const stills = new Map<string, string>();
function still(mode: HuskyMode, mood: HuskyMood): string | null {
  const key = `${mode}:${mood}`;
  if (stills.has(key)) return stills.get(key)!;
  try {
    const c = document.createElement("canvas"); c.width = 160; c.height = 160;
    const e = new HuskyEngine(c); e.set({ mode, mood, face: true, reduceMotion: true });
    e.frame(1000, true); e.frame(1100, true);
    const url = c.toDataURL("image/png");
    e.gl.getExtension("WEBGL_lose_context")?.loseContext();
    stills.set(key, url); return url;
  } catch { return null; }
}

export function HuskyAvatar({ mode, mood = "idle", size = 30 }: { mode: HuskyMode; mood?: HuskyMood; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { setSrc(still(mode, mood)); }, [mode, mood]);
  const style = { width: size, height: size };
  return src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img className="husky-avatar" src={src} alt="" aria-hidden="true" style={style} />
    : <span className="husky-avatar" style={style} aria-hidden="true">🐾</span>;
}

/* Pup / big dog preference, remembered on this device. */
export function useHuskyMode(): [HuskyMode, (m: HuskyMode) => void] {
  const [mode, setMode] = useState<HuskyMode>("big");
  useEffect(() => { try { const v = localStorage.getItem("violet-husky-v2"); if (v === "pup" || v === "big") setMode(v); } catch { /* storage blocked */ } }, []);
  const set = (m: HuskyMode) => { setMode(m); try { localStorage.setItem("violet-husky-v2", m); } catch { /* ignore */ } window.dispatchEvent(new CustomEvent("violet-husky", { detail: m })); };
  useEffect(() => { const on = (e: Event) => setMode((e as CustomEvent<HuskyMode>).detail); window.addEventListener("violet-husky", on); return () => window.removeEventListener("violet-husky", on); }, []);
  return [mode, set];
}

export function ModeSwitch({ mode, setMode }: { mode: HuskyMode; setMode: (m: HuskyMode) => void }) {
  return (
    <div className="mode-switch" role="radiogroup" aria-label="Husky mode">
      <button role="radio" aria-checked={mode === "pup"} onClick={() => setMode("pup")}>🐶 Pup mode</button>
      <button role="radio" aria-checked={mode === "big"} onClick={() => setMode("big")}>🐺 Medium husky</button>
    </div>
  );
}
