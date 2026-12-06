"use client";
import { useEffect, useRef, useState } from "react";
import { huskySnapshot, mountHusky, type HuskyCtl, type HuskyMode, type HuskyMood } from "./glb";
import { bark } from "./sound";

export type { HuskyMode, HuskyMood };

type Props = {
  mode: HuskyMode;
  mood?: HuskyMood;
  size?: number | string;      // css size (square)
  interactive?: boolean;       // follows the pointer, reacts to taps
  label?: string;
  className?: string;
};

/** Live 3D husky from the GLB. Falls back to a paw badge if WebGL or the model is unavailable. */
/* Each tap answers the husky's mood: cheerful yips when happy, a soft whimper when sad, otherwise a random mix. */
function tapSound(mood: string): "woof" | "yip" | "whimper" | "play" {
  if (mood === "happy") return "play";
  if (mood === "sad") return "whimper";
  const mix = ["woof", "yip", "play", "woof"] as const;
  return mix[Math.floor(Math.random() * mix.length)];
}

export function HuskyPet({ mode, mood = "idle", size = 240, interactive = true, label = "Violet, your husky companion", className }: Props) {
  const cv = useRef<HTMLCanvasElement>(null);
  const ctl = useRef<HuskyCtl | null>(null);
  const live = useRef({ mode, mood });
  const [fail, setFail] = useState(false);
  live.current = { mode, mood };

  useEffect(() => { ctl.current?.set(mode, mood); }, [mode, mood]);

  useEffect(() => {
    const canvas = cv.current; if (!canvas) return;
    let dead = false, ro: ResizeObserver | null = null;
    // Animate by default. Only the Motion toggle set to "off" freezes the pet.
    const reduce = localStorage.getItem("violet-motion") === "off";

    mountHusky(canvas, { ...live.current, reduce }).then((c) => {
      if (dead) { c.dispose(); return; }
      ctl.current = c;
      const fit = () => { const r = canvas.getBoundingClientRect(); c.resize(r.width || 240, r.height || 240, window.devicePixelRatio || 1); };
      ro = new ResizeObserver(fit); ro.observe(canvas); fit();
    }).catch(() => { if (!dead) setFail(true); });

    const onMove = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      ctl.current?.look(((ev.clientX - (r.left + r.width / 2)) / Math.max(r.width, 320)) * 2.2,
                        -((ev.clientY - (r.top + r.height * 0.4)) / Math.max(r.height, 320)) * 2.2);
    };
    const onLeave = () => ctl.current?.look(0, 0);
    if (interactive && !reduce) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerleave", onLeave);
    }
    return () => {
      dead = true; ro?.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      ctl.current?.dispose(); ctl.current = null;
    };
  }, [interactive]);

  const px = typeof size === "number" ? `${size}px` : size;
  if (fail) return <span className={`husky-fallback ${className ?? ""}`} style={{ width: px, height: px }} role="img" aria-label={label}>🐾</span>;
  return (
    <canvas ref={cv} className={`husky-canvas ${className ?? ""}`} style={{ width: px, height: px }} role="img" aria-label={label}
      onPointerDown={() => { if (!interactive) return; ctl.current?.poke(); ctl.current?.bark(); bark(tapSound(mood)); }}
      onDoubleClick={() => interactive && ctl.current?.spin()} />
  );
}

/** Chat avatar: a cached still of the same 3D husky. */
export function HuskyAvatar({ mode, mood = "idle", size = 30 }: { mode: HuskyMode; mood?: HuskyMood; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let on = true; void huskySnapshot(mode, mood).then((u) => on && setSrc(u)); return () => { on = false; }; }, [mode, mood]);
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
