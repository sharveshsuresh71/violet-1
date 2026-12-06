"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* Blendy-style section colours: one flat pastel per section. */
const SX_BG = ["#C2B0DC", "#B4D58A", "#F3DA8A", "#F2AFC0", "#BFD9F2", "#F5C9A8"];
import { api, ApiError, type Me, type Workspace } from "../lib/api";
import { Icon, type IconName } from "./icons";
import { HuskyAvatar, HuskyPet, Orb, ToastProvider, useHuskyMode } from "./ui";
import { Landing } from "./Landing";
import { bark, loadSound, setSound, soundOn } from "./husky/sound";
import { GasketStage } from "./model/GasketStage";
import { CursorFollow } from "./CursorFollow";
import { Agents, Analytics, Assistant, Automations, Calendar, Calls, Contacts, Knowledge, Memory, Overview, Settings, Tasks, Trust, Voice } from "./views";

type NavItem = { id: string; label: string; icon: IconName; biz?: boolean; personal?: boolean };
const MAIN: NavItem[] = [
  { id: "overview", label: "Home", icon: "home" },
  { id: "assistant", label: "Assistant", icon: "chat" },
  { id: "tasks", label: "Tasks", icon: "check" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "automations", label: "Automations", icon: "bolt" },
  { id: "agents", label: "Agents", icon: "spark" },
  { id: "calls", label: "Calls", icon: "phone" },
  { id: "contacts", label: "Contacts", icon: "users" },
  { id: "analytics", label: "Analytics", icon: "chart" },
  { id: "memory", label: "Memory", icon: "brain", personal: true },
  { id: "knowledge", label: "Business knowledge", icon: "book", biz: true },
  { id: "voice", label: "Voice", icon: "mic" },
  { id: "trust", label: "Trust Center", icon: "shield" },
  { id: "settings", label: "Settings", icon: "gear" },
];

/* Studio backdrops: one flat pastel per section, from the Blendy palette (lilac, mint, butter, pink, sky, peach). */
type Theme = "light" | "dark" | "system";
function useTheme() {
  const [theme, setThemeState] = useState<Theme>("system");
  useEffect(() => { try { setThemeState((localStorage.getItem("violet-theme") as Theme) || "system"); } catch { /* storage blocked */ } }, []);
  const apply = useCallback((t: Theme) => {
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, []);
  const setTheme = useCallback((t: Theme) => { setThemeState(t); try { localStorage.setItem("violet-theme", t); } catch { /* ignore */ } apply(t); }, [apply]);
  useEffect(() => {
    if (theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)"); const on = () => apply("system");
    mq.addEventListener("change", on); return () => mq.removeEventListener("change", on);
  }, [theme, apply]);
  return { theme, setTheme };
}

/* ───────── Sign in ───────── */
type Mood = "idle" | "happy" | "thinking" | "sad" | "talk";

function useServerStatus() {
  const [st, setSt] = useState<"checking" | "online" | "offline">("checking");
  const [why, setWhy] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true; let tries = 0; let timer: ReturnType<typeof setTimeout> | undefined;
    const ping = async () => {
      tries += 1; setAttempt(tries);
      const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 75000); // a sleeping free API can take about a minute to wake
      try {
        const r = await fetch("/api/health", { signal: ac.signal, cache: "no-store" });
        if (!alive) return;
        if (r.ok) { setSt("online"); return; }
        setSt("offline"); setWhy(`error ${r.status}`);
      } catch {
        if (!alive) return;
        setSt("offline"); setWhy(tries > 1 ? "still no answer after waiting" : "no answer yet, the API may be waking up");
      } finally { clearTimeout(t); }
      // Keep trying a few times; each try already waits up to 75 seconds for a cold start.
      if (alive && tries < 3) timer = setTimeout(ping, 3000);
    };
    void ping();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, []);
  return { st, why, attempt };
}

function Confetti() {
  const colors = ["#9670ff", "#ffc98a", "#ffffff", "#5a2fe0", "#f4f0ff"];
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 46 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 0.06}s`, background: colors[i % colors.length] }} />
      ))}
    </div>
  );
}

function AuthForm({ onDone, initial = "login", onBack }: { onDone: () => void; initial?: "login" | "register"; onBack?: () => void }) {
  const [mode, setMode] = useState<"login" | "register">(initial);
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [name, setName] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [slow, setSlow] = useState(false);
  const [huskyMood, setHuskyMood] = useState<Mood>("idle");
  const [shake, setShake] = useState(false); const [celebrate, setCelebrate] = useState(false);
  const typingT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { st, why, attempt } = useServerStatus();

  // Violet reacts while you type: she perks up and "talks" briefly.
  function typed() {
    setHuskyMood((m) => (m === "sad" ? m : "talk"));
    if (typingT.current) clearTimeout(typingT.current);
    typingT.current = setTimeout(() => setHuskyMood((m) => (m === "talk" ? "idle" : m)), 1100);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true); setHuskyMood("thinking");
    const slowTimer = setTimeout(() => setSlow(true), 4000);
    try {
      await api(`/auth/${mode}`, { body: mode === "login" ? { email, password } : { email, password, display_name: name } });
      setHuskyMood("happy"); setCelebrate(true); bark("woof");
      setTimeout(onDone, 1000);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Can't reach the server. Check your connection and try again.");
      setHuskyMood("sad"); setShake(true); bark("whimper");
      setTimeout(() => setShake(false), 550);
      setTimeout(() => setHuskyMood((m) => (m === "sad" ? "idle" : m)), 3500);
    } finally { clearTimeout(slowTimer); setSlow(false); setBusy(false); }
  }
  const reg = mode === "register";
  return (
    <div className="auth">
      {celebrate && <Confetti />}
      <section className="auth-art">
        <div className="brand" style={{ color: "#fff", padding: 0 }}>Violet{onBack && <button type="button" className="back" onClick={onBack}>← Back to home</button>}</div>
        <div><h1 className="grad">Your calm, capable second pair of hands.</h1><p>Plans your day, remembers what matters, and answers your customers while you get on with it.</p></div>
        <div className="auth-pet"><GasketStage /></div>
        <p className="pet-tip">A quiet part, turning slowly. Move your cursor to lean it.</p>
      </section>
      <section className="auth-form">
        <form onSubmit={submit} aria-label={reg ? "Create account" : "Log in"} className={`glass ${shake ? "shake" : ""}`}>
          <h2>{reg ? "Create your account" : "Welcome back"}</h2>
          <div className={`svc ${st}`} role="status">
            {st === "checking" && "Checking Violet's server…"}
            {st === "offline" && attempt < 24 && <span> Retrying (attempt {attempt}). A sleeping free server can take about a minute.</span>}
            {st === "online" && "● Violet's server is online"}
            {st === "offline" && `● Violet's server can't be reached (${why}). Check API_URL and that the API is running. See DEPLOY.md.`}
          </div>
          {reg && <label className="f">Your name<input value={name} onChange={(e) => { setName(e.target.value); typed(); }} autoComplete="name" required /></label>}
          <label className="f">Email<input type="email" value={email} onChange={(e) => { setEmail(e.target.value); typed(); }} autoComplete="email" required /></label>
          <label className="f">Password<span className="hint">At least 8 characters</span><input type="password" minLength={8} maxLength={72} value={password} onChange={(e) => { setPassword(e.target.value); typed(); }} autoComplete={reg ? "new-password" : "current-password"} required /></label>
          {busy && slow && <div className="hint" role="status">Still connecting. Free hosting can take up to a minute to wake Violet's server. Hang tight.</div>}
          {err && <div className="err" role="alert">{err}</div>}
          <button className="btn" style={{ height: 46 }} disabled={busy}>{busy ? "One moment…" : reg ? "Create account" : "Log in"}</button>
          <button type="button" className="btn quiet" onClick={() => { setMode(reg ? "login" : "register"); setErr(""); }}>{reg ? "I already have an account" : "New here? Create an account"}</button>
        </form>
      </section>
    </div>
  );
}

/* ───────── Loading screen ───────── */
function Splash() {
  return (
    <div className="splash" role="status" aria-label="Loading Violet">
      <Orb size={84} state="thinking" />
      <div className="splash-name">Violet</div>
      <div className="splash-credit">created by Sharvesh from Sharkwebs</div>
    </div>
  );
}

/* ───────── Command palette ───────── */
type Cmd = { id: string; label: string; hint?: string; icon: IconName; run: () => void };
function Palette({ cmds, onClose }: { cmds: Cmd[]; onClose: () => void }) {
  const [q, setQ] = useState(""); const [i, setI] = useState(0);
  const list = useMemo(() => cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase())), [cmds, q]);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => inp.current?.focus(), []);
  useEffect(() => setI(0), [q]);
  function key(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, list.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
    else if (e.key === "Enter" && list[i]) { list[i].run(); onClose(); }
    else if (e.key === "Escape") onClose();
  }
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={key}>
        <input ref={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Go to a page or run an action" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="cmd-list" />
        <ul id="cmd-list" role="listbox">
          {list.map((c, n) => (
            <li key={c.id} role="presentation"><button role="option" aria-selected={n === i} onMouseMove={() => setI(n)} onClick={() => { c.run(); onClose(); }}><Icon name={c.icon} />{c.label}{c.hint && <small>{c.hint}</small>}</button></li>))}
        </ul>
        {list.length === 0 && <div className="none">Nothing matches “{q}”.</div>}
      </div>
    </div>
  );
}

/* ───────── App ───────── */
export default function Home() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [wsId, setWsId] = useState("");
  const [view, setView] = useState("overview");
  const [seed, setSeed] = useState<string | undefined>();
  const [pal, setPal] = useState(false);
  const [auth, setAuth] = useState<"login" | "register" | null>(null);
  const [pending, setPending] = useState(0);
  const { theme, setTheme } = useTheme();
  const [mode, setMode] = useHuskyMode();
  const [studio, setStudio] = useState(true);
  useEffect(() => { try { setStudio(localStorage.getItem("violet-ui") !== "classic"); } catch { /* storage blocked */ } }, []);
  const [snd, setSnd] = useState(true);
  useEffect(() => { loadSound(); setSnd(soundOn()); }, []);

  const load = useCallback(async () => {
    // Never sit on the loading screen: if the API is asleep or unreachable, show the landing page after 2 s.
    const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), 2000);
    try { const m = await api<Me>("/auth/me", { signal: stop.signal }); setMe(m); setWsId((cur) => (cur && m.workspaces.some((w) => w.id === cur) ? cur : m.workspaces[0]?.id ?? "")); }
    catch { setMe(null); }
    finally { clearTimeout(timer); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); } };
    addEventListener("keydown", on); return () => removeEventListener("keydown", on);
  }, []);

  useEffect(() => {
    if (!wsId) return;
    api<{ counts: Record<string, number> }>("/overview", { workspaceId: wsId }).then((o) => setPending(o.counts.pending_approvals ?? 0)).catch(() => setPending(0));
  }, [wsId, view]);

  const clearSeed = useCallback(() => setSeed(undefined), []);
  const go = useCallback((v: string, s?: string) => { setView(v); setSeed(s); window.scrollTo?.({ top: 0 }); }, []);

  const ws: Workspace | undefined = me?.workspaces.find((w) => w.id === wsId);
  const items = ws ? MAIN.filter((n) => !(n.biz && ws.kind !== "business") && !(n.personal && ws.kind !== "personal")) : MAIN;
  // Always sign out on this screen, even if the server call fails (expired session, slow network).
  const logout = useCallback(async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* still sign out locally */ }
    setMe(null); setView("overview");
  }, []);

  const cmds: Cmd[] = useMemo(() => [
    ...items.map((n) => ({ id: n.id, label: n.label, hint: "Go to", icon: n.icon, run: () => go(n.id) })),
    { id: "new-chat", label: "Start a new chat", icon: "plus" as IconName, run: () => go("assistant") },
    { id: "theme", label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme", icon: (theme === "dark" ? "sun" : "moon") as IconName, run: () => setTheme(theme === "dark" ? "light" : "dark") },
    ...(me?.workspaces ?? []).filter((w) => w.id !== wsId).map((w) => ({ id: "ws-" + w.id, label: `Switch to ${w.name}`, hint: w.kind, icon: "swap" as IconName, run: () => { setWsId(w.id); go("overview"); } })),
    { id: "pup", label: "Pup mode", hint: "Husky", icon: "spark" as IconName, run: () => setMode("pup") },
    { id: "big", label: "Medium husky mode", hint: "Husky", icon: "spark" as IconName, run: () => setMode("big") },
    { id: "logout", label: "Log out", icon: "out" as IconName, run: () => void logout() },
  ], [items, theme, me, wsId, go, setTheme, logout, setMode]);

  const current = items.find((n) => n.id === view) ?? items[0];
  const sxIdx = Math.max(0, items.findIndex((n) => n.id === view));
  const sxGo = (d: number) => { if (items.length) go(items[(sxIdx + d + items.length) % items.length].id); };
  useEffect(() => {
    document.documentElement.dataset.ui = studio ? "studio" : "";
    try { localStorage.setItem("violet-ui", studio ? "studio" : "classic"); } catch { /* storage blocked */ }
  }, [studio]);
  useEffect(() => {
    if (studio) document.documentElement.style.setProperty("--sx-bg", SX_BG[sxIdx % SX_BG.length]);
    else document.documentElement.style.removeProperty("--sx-bg");
  }, [studio, sxIdx]);
  // Every page gets its own tint, in every UI mode.
  useEffect(() => { document.documentElement.style.setProperty("--page-tint", SX_BG[sxIdx % SX_BG.length]); }, [sxIdx]);
  if (me === undefined) return <Splash />;
  if (me === null) return auth ? <AuthForm initial={auth} onBack={() => setAuth(null)} onDone={load} /> : <Landing onAuth={setAuth} />;
  if (!ws) return <div style={{ padding: 40 }}>No workspace available. Create one in Settings.</div>;

  const common = { ws };
  const tab = (n: NavItem) => (
    <button key={n.id} aria-current={view === n.id ? "page" : undefined} onClick={() => go(n.id)}><Icon name={n.icon} />{n.label.split(" ")[0]}</button>
  );

  return (
    <ToastProvider>
      <div className={studio ? "shell studio-on" : "shell"}>
        <nav className="rail" aria-label="Main">
          <div className="brand"><HuskyPet mode={mode} size={30} interactive={false} />Violet</div>
          <div className="ws-switch">
            <select aria-label="Workspace" value={wsId} onChange={(e) => { setWsId(e.target.value); setView("overview"); }}>
              {me.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.kind}</option>)}
            </select>
          </div>
          <div className="nav">
            {items.map((n) => (
              <button key={n.id} aria-current={view === n.id ? "page" : undefined} onClick={() => go(n.id)}>
                <Icon name={n.icon} />{n.label}{n.id === "trust" && pending > 0 && <span className="badge" aria-label={`${pending} pending`}>{pending}</span>}
              </button>))}
          </div>
          <div className="rail-foot">
            <button className="btn quiet" style={{ justifyContent: "flex-start" }} onClick={() => setStudio(true)}><Icon name="spark" />Blendy UI</button>
            <button className="btn quiet" style={{ justifyContent: "flex-start" }} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}><Icon name={theme === "dark" ? "sun" : "moon"} />{theme === "dark" ? "Light theme" : "Dark theme"}</button>
            <div className="me">
              <span className="avatar" aria-hidden="true">{me.display_name.slice(0, 1).toUpperCase()}</span>
              <div className="grow"><div style={{ fontWeight: 600 }}>{me.display_name}</div><div className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{ws.role}</div></div>
              <button className="btn quiet icon sm" aria-label="Log out" onClick={() => void logout()}><Icon name="out" /></button>
            </div>
          </div>
        </nav>

        {studio && (
          <header className="sx-top">
            <div className="sx-logo">Violet</div>
            <nav className="sx-tabs" aria-label="Sections">
              {items.map((n) => (
                <button key={n.id} aria-current={view === n.id ? "page" : undefined} onClick={() => go(n.id)}>{n.label}</button>
              ))}
            </nav>
            <div className="sx-right">
              <button onClick={() => setStudio(false)}>Classic</button>
              <button onClick={() => void logout()}>Log out</button>
            </div>
          </header>
        )}

        <div className="stage">
          <div className="topbar">
            <span className="crumb">{current.label}</span>
            <span className="grow" />
            <button className="kbtn" onClick={() => setPal(true)} aria-label="Open command palette"><Icon name="search" /><span>Search or jump to…</span><kbd>⌘K</kbd></button>
          </div>
          {studio && <div className="sx-title" aria-hidden="true">{current.label}</div>}
          {studio && <div key={`wipe-${view}`} className="sx-wipe" aria-hidden="true" />}
          <main className="page" id="main" key={view}>
            {view === "overview" && <Overview key={ws.id} {...common} name={me.display_name} go={go} />}
            {view === "assistant" && <Assistant key={ws.id} {...common} seed={seed} clearSeed={clearSeed} />}
            {view === "voice" && <Voice key={ws.id} {...common} />}
            {view === "memory" && ws.kind === "personal" && <Memory key={ws.id} {...common} />}
            {view === "tasks" && <Tasks key={ws.id} {...common} />}
            {view === "contacts" && <Contacts key={ws.id} {...common} />}
            {view === "analytics" && <Analytics key={ws.id} {...common} />}
            {view === "knowledge" && ws.kind === "business" && <Knowledge key={ws.id} {...common} />}
            {view === "trust" && <Trust key={ws.id} {...common} />}
            {view === "calendar" && <Calendar key={ws.id} {...common} />}
            {view === "automations" && <Automations key={ws.id} {...common} />}
            {view === "agents" && <Agents key={ws.id} {...common} go={go} />}
            {view === "calls" && <Calls key={ws.id} {...common} />}
            {view === "settings" && <Settings key={ws.id} {...common} onCreated={load} theme={theme} setTheme={setTheme} />}
          </main>
          {studio && (
            <footer className="sx-foot">
              <button className="sx-arrow" aria-label="Previous section" onClick={() => sxGo(-1)}>←</button>
              <span className="sx-next">{items[(sxIdx + 1) % items.length]?.label.toUpperCase()}</span>
              <button className="sx-arrow" aria-label="Next section" onClick={() => sxGo(1)}>→</button>
            </footer>
          )}
        </div>

        <nav className="tabbar" aria-label="Quick navigation">
          {items.filter((n) => ["overview", "assistant", "tasks", "memory", "knowledge"].includes(n.id)).map(tab)}
          <button onClick={() => setPal(true)}><Icon name="search" />More</button>
        </nav>
      </div>
      <CursorFollow><GasketStage /><button className="snd" aria-label={snd ? "Mute Violet" : "Unmute Violet"} onClick={() => { setSound(!snd); setSnd(!snd); }}>{snd ? "🔊" : "🔇"}</button></CursorFollow>
      {pal && <Palette cmds={cmds} onClose={() => setPal(false)} />}
    </ToastProvider>
  );
}
