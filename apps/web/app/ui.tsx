"use client";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
export { HuskyPet, HuskyAvatar, ModeSwitch, useHuskyMode } from "./husky/HuskyPet";
export type { HuskyMood, HuskyMode } from "./husky/HuskyPet";

export function Orb({ size = 44, state = "idle" }: { size?: number; state?: "idle" | "thinking" | "still" }) {
  return <span className="orb" data-state={state} style={{ ["--s" as string]: `${size}px` }} aria-hidden="true"><i /></span>;
}

export function Skeleton({ h = 90, n = 1 }: { h?: number; n?: number }) {
  return <div className="stack" aria-busy="true" aria-label="Loading">{Array.from({ length: n }, (_, i) => <div key={i} className="skel" style={{ height: h }} />)}</div>;
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return <div className="empty"><Icon name={icon} /><h3>{title}</h3>{children && <p style={{ maxWidth: "44ch" }}>{children}</p>}</div>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return <header className="page-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{children}</header>;
}

type Toast = { id: number; text: string; bad?: boolean };
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, bad }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), bad ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.bad ? "bad" : ""}`}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
