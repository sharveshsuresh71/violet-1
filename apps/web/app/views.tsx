"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api, ApiError, type Workspace } from "../lib/api";
import { Icon } from "./icons";
import { GasketStage } from "./model/GasketStage";
import { Empty, HuskyAvatar, HuskyPet, ModeSwitch, PageHead, Skeleton, useHuskyMode, useToast, type HuskyMood } from "./ui";

export type Go = (view: string, seed?: string) => void;
type P = { ws: Workspace };
const msg = (e: unknown) => (e instanceof ApiError ? e.message : "Can't reach the server. Check your connection and try again.");
const fmtTime = (s: string) => new Date(s).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fmtDate = (s: string) => new Date(s).toLocaleDateString([], { month: "short", day: "numeric" });

function useLoad<T>(path: string, ws: Workspace) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState("");
  const reload = useCallback(async () => {
    try { setData(await api<T>(path, { workspaceId: ws.id })); setErr(""); } catch (e) { setErr(msg(e)); }
  }, [path, ws.id]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, err, reload };
}

/* ───────────────────────── Overview ───────────────────────── */
type OverviewData = {
  counts: Record<string, number>;
  usage: { llm_tokens: number; tts_characters: number };
  ai_mode: string;
  providers: { provider: string; kind: string; status: string }[];
};
type TaskT = { id: string; title: string; status: string; due_at: string | null };

export function Overview({ ws, name, go }: P & { name: string; go: Go }) {
  const { data, err } = useLoad<OverviewData>("/overview", ws);
  const tasks = useLoad<TaskT[]>("/tasks?status=open", ws);
  const [q, setQ] = useState("");
  const [mood, setMood] = useState<HuskyMood>("idle");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useHuskyMode();
  const calm = useRef<ReturnType<typeof setTimeout>>(undefined);
  const h = new Date().getHours();
  const hello = h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const first = name.split(" ")[0];

  const feel = (m: HuskyMood, ms = 5000) => { setMood(m); clearTimeout(calm.current); calm.current = setTimeout(() => setMood("idle"), ms); };
  useEffect(() => () => clearTimeout(calm.current), []);

  async function command(e: FormEvent) {
    e.preventDefault();
    const text = q.trim(); if (!text || busy) return;
    setBusy(true); setMood("thinking"); setReply("");
    try {
      const r = await api<{ handled: boolean; reply: string; mood: HuskyMood; action: { type: string; view?: string; mode?: "pup" | "big" } | null }>(
        "/commands", { body: { text }, workspaceId: ws.id });
      if (!r.handled) { setQ(""); go("assistant", text); return; }   // not a command: it's a question for the assistant
      setQ(""); setReply(r.reply); feel(r.mood);
      if (r.action?.type === "refresh") { void tasks.reload(); }
      else if (r.action?.type === "go" && r.action.view) go(r.action.view);
      else if (r.action?.type === "mode" && r.action.mode) setMode(r.action.mode);
    } catch (x) { setReply(msg(x)); feel("sad"); } finally { setBusy(false); }
  }

  if (err) return <div className="err" role="alert">{err}</div>;
  if (!data) return <div className="stack"><Skeleton h={170} /><Skeleton h={100} /></div>;
  const c = data.counts;
  const attention = (c.pending_approvals ?? 0) + (c.handoffs ?? 0);
  const live = data.ai_mode === "live";
  const stats: { key: string; label: string; value: number; go?: string; hot?: boolean }[] = [
    { key: "open_tasks", label: "Open tasks", value: c.open_tasks ?? 0, go: "tasks" },
    { key: "pending_approvals", label: "Waiting for approval", value: c.pending_approvals ?? 0, go: "trust", hot: (c.pending_approvals ?? 0) > 0 },
    ...(ws.kind === "business" ? [{ key: "handoffs", label: "Handed to a human", value: c.handoffs ?? 0, go: "assistant", hot: (c.handoffs ?? 0) > 0 }] : []),
    { key: "conversations", label: "Conversations", value: c.conversations ?? 0, go: "assistant" },
    { key: "messages", label: "Messages", value: c.messages ?? 0 },
  ];

  return (
    <div className="stack-lg">
      <section className="card hero">
        <div className="pet-stage">
          {mode === "pup" ? <GasketStage /> : <HuskyPet mode={mode} mood={mood} size="100%" />}
          <ModeSwitch mode={mode} setMode={setMode} />
        </div>
        <div>
          <h2>{hello}, {first}.</h2>
          <p className="muted" style={{ marginTop: 6 }}>
            {attention > 0 ? `${attention} ${attention === 1 ? "thing needs" : "things need"} your attention in ${ws.name}.` : `Everything in ${ws.name} is up to date.`}
          </p>
          <form className="ask" onSubmit={(e) => void command(e)}>
            <input aria-label="Command Violet" value={q} onChange={(e) => setQ(e.target.value)} maxLength={2000}
              placeholder={ws.kind === "personal" ? "Tell Violet what to do…  “remind me to call Priya”" : "Tell Violet what to do, or ask about the business…"} />
            <button className="btn" disabled={!q.trim() || busy}><Icon name="send" />{busy ? "…" : "Go"}</button>
          </form>
          <div className="chips" style={{ marginTop: 10 }}>
            {["show my tasks", "help", ...(ws.kind === "personal" ? ["remember I prefer mornings"] : ["open knowledge"])].map((p) => <button key={p} type="button" className="chip" onClick={() => setQ(p)}>{p}</button>)}
          </div>
          {reply && <div className="pet-reply" role="status" aria-live="polite">{reply}</div>}
        </div>
        <span className={`pill ${live ? "ok" : "warn"}`} title={live ? "" : "Add an OpenAI key on the server to get real replies"}>
          <span className="dot" />{live ? "Live AI" : "Demo mode"}
        </span>
      </section>

      <section className="stats" aria-label="Summary">
        {stats.map((s) => s.go
          ? <button key={s.key} className={`stat ${s.hot ? "hot" : ""}`} onClick={() => go(s.go!)}><b className="tnum">{s.value}</b><span>{s.label}</span></button>
          : <div key={s.key} className="stat"><b className="tnum">{s.value}</b><span>{s.label}</span></div>)}
      </section>

      <div className="two">
        <section className="card">
          <div className="row" style={{ marginBottom: 6 }}><h3 className="grow">Up next</h3><button className="btn quiet sm" onClick={() => go("tasks")}>All tasks</button></div>
          {!tasks.data ? <Skeleton h={44} n={3} /> : tasks.data.length === 0
            ? <p className="muted" style={{ padding: "18px 0" }}>Nothing open. Try “/task Call the supplier” in the assistant.</p>
            : tasks.data.slice(0, 5).map((t) => (
              <div className="list-row" key={t.id}>
                <span className="grow">{t.title}</span>
                {t.due_at && <span className={`due ${new Date(t.due_at) < new Date() ? "late" : ""}`}>{fmtDate(t.due_at)}</span>}
              </div>))}
        </section>

        <section className="card">
          <h3 style={{ marginBottom: 6 }}>Connections</h3>
          {data.providers.filter((p) => p.status !== "not_implemented").map((p) => (
            <div className="list-row" key={p.provider + p.kind}>
              <span className="grow">{p.provider}<span className="muted small"> · {p.kind}</span></span>
              <span className={`pill ${p.status === "configured" ? "ok" : "plain"}`}>{p.status === "configured" ? "Connected" : "Not set up"}</span>
            </div>))}
          {data.providers.some((p) => p.status === "not_implemented") && (
            <div className="list-row small muted">Planned: {[...new Set(data.providers.filter((p) => p.status === "not_implemented").map((p) => p.provider))].join(", ")}</div>)}
          <div className="list-row small muted">
            <span className="grow tnum">{data.usage.llm_tokens.toLocaleString()} AI tokens used</span>
            <span className="tnum">{data.usage.tts_characters.toLocaleString()} voice characters</span>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ───────────────────────── Assistant ───────────────────────── */
type Conv = { id: string; title: string; status?: string };
type M = { id: string; role: string; content: string; created_at: string; is_demo: boolean };

type SpeechEv = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; [n: number]: { transcript: string } }> };
type SpeechRec = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: SpeechEv) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void;
};

export function Assistant({ ws, seed, clearSeed }: P & { seed?: string; clearSeed: () => void }) {
  const toast = useToast();
  const convs = useLoad<Conv[]>("/conversations", ws);
  const [cid, setCid] = useState("");
  const [msgs, setMsgs] = useState<M[]>([]);
  const [text, setText] = useState(seed ?? "");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const recRef = useRef<SpeechRec | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sendRef = useRef<(c: string) => void>(() => {});
  useEffect(() => { try { setSpeak(localStorage.getItem("violet-speak") === "1"); } catch { /* storage blocked */ } }, []);
  function setSpeakOn(v: boolean) { setSpeak(v); try { localStorage.setItem("violet-speak", v ? "1" : "0"); } catch { /* ignore */ } }
  const [mode] = useHuskyMode();
  const end = useRef<HTMLDivElement>(null);
  const cur = convs.data?.find((c) => c.id === cid);

  useEffect(() => { if (seed) { setText(seed); clearSeed(); box.current?.focus(); } }, [seed, clearSeed]);
  useEffect(() => {
    if (!cid) return;
    api<M[]>(`/conversations/${cid}/messages`, { workspaceId: ws.id }).then(setMsgs).catch((e) => toast(msg(e), true));
  }, [cid, ws.id, toast]);
  useEffect(() => { end.current?.scrollIntoView?.({ behavior: "smooth", block: "end" }); }, [msgs, busy]);
  useEffect(() => { const el = box.current; if (el) { el.style.height = "40px"; el.style.height = Math.min(el.scrollHeight, 180) + "px"; } }, [text]);

  function fresh() { setCid(""); setMsgs([]); setText(""); box.current?.focus(); }

  async function send(e?: FormEvent, override?: string) {
    e?.preventDefault();
    const content = (override ?? text).trim();
    if (!content || busy) return;
    let id = cid;
    setBusy(true);
    try {
      if (!id) { const c = await api<Conv>("/conversations", { body: {}, workspaceId: ws.id }); id = c.id; setCid(id); }
      setText("");
      const r = await api<{ user_message: M; assistant_message: M | null }>(`/conversations/${id}/messages`, { body: { content }, workspaceId: ws.id });
      setMsgs((m) => [...m, r.user_message, ...(r.assistant_message ? [r.assistant_message] : [])]);
      void convs.reload();
      if (speak && r.assistant_message) void speakText(r.assistant_message.content);
    } catch (x) {
      toast(msg(x), true); setText(content);
      if (id) api<M[]>(`/conversations/${id}/messages`, { workspaceId: ws.id }).then(setMsgs).catch(() => {});
    } finally { setBusy(false); }
  }
  sendRef.current = (c: string) => { void send(undefined, c); };

  async function speakText(s: string) {
    try {
      const b = await api<Blob>("/voice/synthesize", { body: { text: s.slice(0, 1800) }, workspaceId: ws.id, raw: true });
      const url = URL.createObjectURL(b);
      audioRef.current?.pause();
      const a = new Audio(url);
      audioRef.current = a;
      a.onended = () => URL.revokeObjectURL(url);
      await a.play();
    } catch { toast("Voice reply isn't available right now. Check Voice settings.", true); }
  }

  function toggleListen() {
    if (listening) { recRef.current?.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) { toast("Voice input isn't supported in this browser. Try Chrome or Edge.", true); return; }
    const rec = new Ctor();
    rec.lang = "en-IN"; rec.interimResults = true; rec.continuous = false;
    let finalText = "";
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
      }
      setText((finalText + interim).trim());
    };
    rec.onerror = (ev) => toast(ev.error === "not-allowed" ? "Allow microphone access to talk to Violet." : "Didn't catch that. Try again.", true);
    rec.onend = () => {
      setListening(false); recRef.current = null;
      const said = finalText.trim();
      if (said) sendRef.current(said);
    };
    recRef.current = rec; setListening(true); rec.start();
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
  }
  async function handoff() {
    try { await api(`/conversations/${cid}/handoff`, { method: "POST", workspaceId: ws.id }); toast("Handed off. Violet stays quiet in this conversation."); void convs.reload(); }
    catch (e) { toast(msg(e), true); }
  }
  const copy = (s: string) => navigator.clipboard?.writeText(s).then(() => toast("Copied"));

  const prompts = ws.kind === "personal"
    ? ["/task Book dentist appointment", "/remember I prefer replies in Tamil", "Help me plan tomorrow"]
    : ["/task Follow up with new enquiries", "What are our opening hours?", "Draft a reply to a delayed order"];

  return (
    <>
      <PageHead title="Assistant" sub={ws.kind === "personal" ? "Your private space. Violet only uses what you've saved to Memory." : "Violet answers from your Business Knowledge and hands off to you when asked."}>
        <button className="btn ghost" onClick={fresh}><Icon name="plus" />New chat</button>
      </PageHead>
      <div className="chat-wrap">
        <aside className="card convs flat" aria-label="Conversations">
          {convs.data?.length === 0 && <p className="muted small" style={{ padding: 8 }}>Your conversations will show up here.</p>}
          {convs.data?.map((c) => (
            <button key={c.id} className="c" aria-current={c.id === cid} onClick={() => setCid(c.id)}>{c.title}</button>))}
        </aside>

        <section className="card thread" aria-label="Chat">
          {cur?.status === "handoff_requested" && <div className="handoff-banner"><Icon name="users" />A human has been asked to take over. Violet won&apos;t reply here.</div>}
          <div className="msgs" aria-live="polite">
            {msgs.length === 0 && !busy && (
              <div className="empty-chat">
                <HuskyPet mode={mode} mood="idle" size={230} />
                <h3>What can I do for you?</h3>
                <p className="muted">Type a message, or start with <b>/task</b> to add a task{ws.kind === "personal" ? " or /remember to save something" : ""}.</p>
                <div className="chips">{prompts.map((p) => <button key={p} className="chip" onClick={() => { setText(p); box.current?.focus(); }}>{p}</button>)}</div>
              </div>)}
            {msgs.map((m) => (
              <div key={m.id} className={`msg ${m.role}`}>
                {m.role !== "user" && <HuskyAvatar mode={mode} size={34} />}
                <div>
                  <div className="bubble">{m.content}</div>
                  <div className="meta">
                    <time>{fmtTime(m.created_at)}</time>{m.is_demo && <span>Demo reply</span>}
                    <button onClick={() => copy(m.content)} aria-label="Copy message">Copy</button>
                  </div>
                </div>
              </div>))}
            {busy && <div className="msg assistant"><HuskyPet mode={mode} mood="thinking" size={34} interactive={false} /><div className="bubble"><span className="typing" role="status" aria-label="Violet is thinking"><i /><i /><i /></span></div></div>}
            <div ref={end} />
          </div>
          <form className="composer" onSubmit={send}>
            <div className="box">
              <textarea ref={box} aria-label="Message" rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} placeholder="Message Violet" maxLength={8000} />
              <button type="button" className={listening ? "btn icon" : "btn icon quiet"} aria-label={listening ? "Stop listening" : "Talk to Violet"} aria-pressed={listening} onClick={toggleListen} disabled={busy}><Icon name="mic" /></button>
              <button className="btn icon" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" /></button>
            </div>
            <div className="row small muted">
              <span className="grow">Enter to send · Shift+Enter for a new line · Tap the mic to talk</span>
              <label><input type="checkbox" checked={speak} onChange={(e) => setSpeakOn(e.target.checked)} /> Speak replies</label>
              {ws.kind === "business" && cid && cur?.status !== "handoff_requested" && <button type="button" className="btn quiet sm" onClick={handoff}><Icon name="users" />Hand off to a human</button>}
            </div>
          </form>
        </section>
      </div>
    </>
  );
}

/* ───────────────────────── Tasks ───────────────────────── */
type TaskRow = { id: string; title: string; status: "open" | "done"; due_at: string | null; notes?: string | null };
type TaskFilter = "open" | "done" | "all";
const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function Tasks({ ws }: P) {
  const toast = useToast();
  const { data, err, reload } = useLoad<TaskRow[]>("/tasks", ws);
  const [filter, setFilter] = useState<TaskFilter>("open");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    try { await f(); if (ok) toast(ok); await reload(); } catch (x) { toast(msg(x), true); }
  };

  const all = data ?? [];
  const today = dayOf(new Date());
  const open = all.filter((t) => t.status === "open");
  const done = all.filter((t) => t.status === "done");
  const dayIdx = (t: TaskRow) => (t.due_at ? dayOf(new Date(t.due_at)) : null);
  const overdue = open.filter((t) => dayIdx(t) !== null && (dayIdx(t) as number) < today);
  const dueToday = open.filter((t) => dayIdx(t) === today);
  const upcoming = open.filter((t) => dayIdx(t) !== null && (dayIdx(t) as number) > today)
    .sort((a, b) => (dayIdx(a) as number) - (dayIdx(b) as number));
  const noDate = open.filter((t) => t.due_at === null);

  const groups: { key: string; label: string; items: TaskRow[]; tone?: string }[] = [];
  if (filter !== "done") {
    groups.push({ key: "late", label: "Overdue", items: overdue, tone: "late" });
    groups.push({ key: "today", label: "Today", items: dueToday });
    groups.push({ key: "later", label: "Upcoming", items: upcoming });
    groups.push({ key: "nodate", label: "No date", items: noDate });
  }
  if (filter !== "open") groups.push({ key: "done", label: "Done", items: done, tone: "done" });

  const addTask = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    void run(async () => {
      await api("/tasks", { body: { title: title.trim(), due_at: due ? new Date(due).toISOString() : null }, workspaceId: ws.id });
      setTitle(""); setDue("");
    }, "Task added");
  };
  const toggle = (t: TaskRow) => run(() => api(`/tasks/${t.id}`, { method: "PATCH", body: { status: t.status === "done" ? "open" : "done" }, workspaceId: ws.id }));
  const saveEdit = (t: TaskRow) => {
    const next = editText.trim();
    setEditId(null);
    if (!next || next === t.title) return;
    void run(() => api(`/tasks/${t.id}`, { method: "PATCH", body: { title: next }, workspaceId: ws.id }), "Task updated");
  };

  const counts = { open: open.length, today: dueToday.length, late: overdue.length, done: done.length };

  return (
    <div className="tk halden">
      <PageHead title="Tasks" sub="Plan the day. Add a task here, or tell Violet “/task …” in the assistant." >
        <div className="seg" role="group" aria-label="Show">
          {([["open", "Open"], ["done", "Done"], ["all", "All"]] as const).map(([k, l]) => (
            <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
      </PageHead>

      <div className="tk-stats" aria-label="Summary">
        <div className="tk-stat"><span className="tk-stat-n">{counts.open}</span><span className="tk-stat-l">Open</span></div>
        <div className="tk-stat"><span className="tk-stat-n">{counts.today}</span><span className="tk-stat-l">Due today</span></div>
        <div className={`tk-stat ${counts.late ? "warn" : ""}`}><span className="tk-stat-n">{counts.late}</span><span className="tk-stat-l">Overdue</span></div>
        <div className="tk-stat"><span className="tk-stat-n">{counts.done}</span><span className="tk-stat-l">Done</span></div>
      </div>

      <form className="tk-add" onSubmit={addTask}>
        <input aria-label="Task title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task and press Enter…" />
        <input aria-label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <button className="btn" disabled={!title.trim()}><Icon name="plus" />Add</button>
      </form>

      {err && <div className="err" role="alert">{err}</div>}
      {!data && !err && <Skeleton h={56} n={3} />}

      {data && all.length === 0 && (
        <Empty icon="check" title="Nothing on the list yet">Add your first task above. It will sort itself into today, upcoming and overdue.</Empty>
      )}

      {data && all.length > 0 && groups.map((g) => g.items.length > 0 && (
        <section className="tk-group" key={g.key} aria-label={g.label}>
          <h3 className={`tk-group-h ${g.tone ?? ""}`}>{g.label}<span>{g.items.length}</span></h3>
          <ul className="tk-list">
            {g.items.map((t) => {
              const late = t.status === "open" && dayIdx(t) !== null && (dayIdx(t) as number) < today;
              const editing = editId === t.id;
              return (
                <li key={t.id} className={`tk-row ${t.status === "done" ? "is-done" : ""} ${late ? "is-late" : ""}`}>
                  <button className="tk-check" aria-label={`${t.status === "done" ? "Reopen" : "Complete"} “${t.title}”`} aria-pressed={t.status === "done"} onClick={() => void toggle(t)}>
                    {t.status === "done" && <Icon name="check" />}
                  </button>
                  <div className="tk-main">
                    {editing ? (
                      <input className="tk-edit" aria-label="Edit task" autoFocus value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onBlur={() => saveEdit(t)}
                        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setEditId(null); } }} />
                    ) : (
                      <button className="tk-title" onClick={() => { setEditId(t.id); setEditText(t.title); }} title="Click to edit">{t.title}</button>
                    )}
                    {t.notes && <div className="tk-notes">{t.notes}</div>}
                  </div>
                  {t.due_at && <span className={`tk-due ${late ? "late" : ""}`}>{late ? "Overdue · " : ""}{fmtDate(t.due_at)}</span>}
                  <button className="tk-del" aria-label={`Delete “${t.title}”`} onClick={() => run(() => api(`/tasks/${t.id}`, { method: "DELETE", workspaceId: ws.id }), "Task deleted")}>
                    <Icon name="trash" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {data && all.length > 0 && filter === "done" && done.length === 0 && (
        <Empty icon="check" title="Nothing finished yet">Completed tasks will appear here.</Empty>
      )}
    </div>
  );
}

/* ───────────────────────── Memory ───────────────────────── */
type Mem = { id: string; category: string; content: string };
const CATS = ["fact", "preference", "instruction", "context", "task_history"];
export function Memory({ ws }: P) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const { data, err, reload } = useLoad<Mem[]>(`/memory${q ? `?q=${encodeURIComponent(q)}` : ""}`, ws);
  const [content, setContent] = useState("");
  const [cat, setCat] = useState("fact");
  const [edit, setEdit] = useState("");
  const [txt, setTxt] = useState("");
  const run = async (f: () => Promise<unknown>, ok?: string) => { try { await f(); if (ok) toast(ok); await reload(); } catch (x) { toast(msg(x), true); } };
  async function exportAll() {
    try {
      const d = await api<unknown>("/memory/export", { workspaceId: ws.id });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
      a.download = "violet-memory.json"; a.click(); toast("Memory exported");
    } catch (x) { toast(msg(x), true); }
  }
  return (
    <>
      <PageHead title="Memory" sub="Only what you save here, or with “/remember”, is shared with Violet. It never reaches business workspaces.">
        <button className="btn ghost" onClick={exportAll}><Icon name="download" />Export JSON</button>
      </PageHead>
      <div className="stack">
        <form className="quick" onSubmit={(e) => { e.preventDefault(); if (content.trim()) void run(async () => { await api("/memory", { body: { content: content.trim(), category: cat }, workspaceId: ws.id }); setContent(""); }, "Saved to memory"); }}>
          <select aria-label="Category" style={{ maxWidth: 160, border: 0, background: "var(--violet-soft)", fontWeight: 550 }} value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c} value={c}>{c.replace("_", " ")}</option>)}</select>
          <input aria-label="Memory" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Something Violet should remember" />
          <button className="btn" disabled={!content.trim()}>Save</button>
        </form>
        <div className="row"><Icon name="search" /><input aria-label="Search memory" placeholder="Search memories" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {err && <div className="err" role="alert">{err}</div>}
        {!data && !err && <Skeleton h={56} n={3} />}
        {data?.map((m) => (
          <div className="item" key={m.id}>
            <span className="pill">{m.category.replace("_", " ")}</span>
            {edit === m.id
              ? <form className="row grow" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/memory/${m.id}`, { method: "PATCH", body: { content: txt }, workspaceId: ws.id }); setEdit(""); }, "Memory updated"); }}>
                <input aria-label="Edit memory" autoFocus value={txt} onChange={(e) => setTxt(e.target.value)} /><button className="btn sm">Save</button><button type="button" className="btn ghost sm" onClick={() => setEdit("")}>Cancel</button></form>
              : <><span className="grow">{m.content}</span>
                <span className="actions">
                  <button className="btn quiet sm icon" aria-label="Edit memory" onClick={() => { setEdit(m.id); setTxt(m.content); }}><Icon name="edit" /></button>
                  <button className="btn quiet danger sm icon" aria-label="Delete memory" onClick={() => run(() => api(`/memory/${m.id}`, { method: "DELETE", workspaceId: ws.id }), "Memory deleted")}><Icon name="trash" /></button>
                </span></>}
          </div>))}
        {data?.length === 0 && <Empty icon="brain" title={q ? "No matches" : "Nothing remembered yet"}>{q ? "Try a different word." : "Save a preference or fact above and Violet will use it in your chats."}</Empty>}
      </div>
    </>
  );
}

/* ───────────────────────── Voice ───────────────────────── */
type VP = { name: string; reference_id: string | null; speed: number; language: string; audio_format: string; greeting: string; tts_configured: boolean; stt_configured: boolean };
export function Voice({ ws }: P) {
  const toast = useToast();
  const { data, err, reload } = useLoad<VP>("/voice/profile", ws);
  const [f, setF] = useState<Partial<VP>>({});
  const [text, setText] = useState("Hello, I'm Violet. How can I help?");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF(data); }, [data]);
  async function save() {
    try {
      await api("/voice/profile", { method: "PUT", workspaceId: ws.id, body: { reference_id: f.reference_id || null, speed: Number(f.speed), language: f.language, audio_format: f.audio_format, greeting: f.greeting } });
      toast("Voice saved"); await reload();
    } catch (x) { toast(msg(x), true); }
  }
  async function test() {
    setBusy(true);
    try { const b = await api<Blob>("/voice/synthesize", { body: { text }, workspaceId: ws.id, raw: true }); setUrl(URL.createObjectURL(b)); }
    catch (x) { toast(msg(x), true); } finally { setBusy(false); }
  }
  if (err) return <div className="err" role="alert">{err}</div>;
  if (!data) return <Skeleton h={140} n={3} />;
  return (
    <div className="vx">
      <header className="vx-hero">
        <div className={`vx-orb ${busy ? "talking" : ""}`} aria-hidden="true"><i /><i /><i /><b /></div>
        <div className="vx-hero-text">
          <h2>Voice</h2>
          <p>Choose how Violet sounds. Audio is made when you ask for it. Live phone calls aren’t available yet.</p>
          <div className="vx-pills">
            <span className={`pill ${data.tts_configured ? "ok" : "warn"}`}><span className="dot" />Speech: {data.tts_configured ? "ready" : "not set up"}</span>
            <span className={`pill ${data.stt_configured ? "ok" : "warn"}`}><span className="dot" />Listening: {data.stt_configured ? "ready" : "not set up"}</span>
          </div>
        </div>
      </header>

      <div className="vx-grid">
        <section className="vx-card">
          <h3>Voice settings</h3>
          <div className="vx-fields">
            <label className="vx-field full">Fish Audio voice ID<input value={f.reference_id ?? ""} onChange={(e) => setF({ ...f, reference_id: e.target.value })} placeholder="Paste a reference ID" /></label>
            <label className="vx-field">Speed<span className="hint">0.5 to 2</span><input type="number" step="0.1" min="0.5" max="2" value={f.speed ?? 1} onChange={(e) => setF({ ...f, speed: Number(e.target.value) })} /></label>
            <label className="vx-field">Language<select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>{[["en", "English"], ["ta", "Tamil"], ["hi", "Hindi"], ["ta-en", "Tamil + English"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="vx-field">Audio format<select value={f.audio_format} onChange={(e) => setF({ ...f, audio_format: e.target.value })}>{["mp3", "wav", "opus"].map((l) => <option key={l}>{l}</option>)}</select></label>
            <label className="vx-field full">Greeting<input value={f.greeting ?? ""} onChange={(e) => setF({ ...f, greeting: e.target.value })} /></label>
          </div>
          <div className="vx-actions"><button className="btn" onClick={save}>Save voice</button></div>
        </section>

        <section className="vx-card">
          <h3>Try it</h3>
          <div className={`vx-wave ${busy ? "live" : ""}`} aria-hidden="true">{Array.from({ length: 28 }, (_, i) => <span key={i} style={{ animationDelay: `${(i % 7) * 0.09}s` }} />)}</div>
          <label className="vx-field full">What should Violet say?<textarea rows={3} aria-label="Text to speak" value={text} onChange={(e) => setText(e.target.value)} /></label>
          <div className="vx-actions"><button className="btn" disabled={busy || !text.trim()} onClick={test}><Icon name="mic" />{busy ? "Generating…" : "Speak"}</button></div>
          {url && <audio controls src={url} autoPlay className="vx-audio" />}
        </section>
      </div>
    </div>
  );
}

/* ───────────────────────── Knowledge ───────────────────────── */
type Doc = { id: string; title: string; content: string };
export function Knowledge({ ws }: P) {
  const toast = useToast();
  const { data, err, reload } = useLoad<Doc[]>("/knowledge", ws);
  const [t, setT] = useState("");
  const [c, setC] = useState("");
  const run = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok); await reload(); } catch (x) { toast(msg(x), true); } };
  return (
    <>
      <PageHead title="Business knowledge" sub="The receptionist answers only from these documents. Admins and owners can edit." />
      <div className="stack">
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/knowledge", { body: { title: t, content: c }, workspaceId: ws.id }); setT(""); setC(""); }, "Document added"); }}>
          <label className="f">Title<input placeholder="Opening hours" value={t} onChange={(e) => setT(e.target.value)} required /></label>
          <label className="f">What should Violet know?<textarea rows={4} placeholder="Mon–Sat 9am to 7pm. Closed on Sundays." value={c} onChange={(e) => setC(e.target.value)} required /></label>
          <div><button className="btn"><Icon name="plus" />Add document</button></div>
        </form>
        {err && <div className="err" role="alert">{err}</div>}
        {!data && !err && <Skeleton h={90} n={2} />}
        {data?.map((d) => (
          <article className="card" key={d.id}>
            <div className="row"><h3 className="grow">{d.title}</h3><button className="btn quiet danger sm icon" aria-label={`Delete ${d.title}`} onClick={() => run(() => api(`/knowledge/${d.id}`, { method: "DELETE", workspaceId: ws.id }), "Document deleted")}><Icon name="trash" /></button></div>
            <p className="muted" style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{d.content}</p>
          </article>))}
        {data?.length === 0 && <Empty icon="book" title="No documents yet">Add your hours, prices and policies so Violet can answer customers correctly.</Empty>}
      </div>
    </>
  );
}

/* ───────────────────────── Trust ───────────────────────── */
type A = { id: string; action_type: string; summary: string; status: string };
type Au = { id: string; action: string; created_at: string };
export function Trust({ ws }: P) {
  const toast = useToast();
  const ap = useLoad<A[]>("/approvals", ws);
  const au = useLoad<Au[]>("/audit", ws);
  async function decide(id: string, d: "approve" | "reject") {
    try { const r = await api<{ note: string }>(`/approvals/${id}/${d}`, { method: "POST", workspaceId: ws.id }); toast(r.note); await ap.reload(); await au.reload(); }
    catch (x) { toast(msg(x), true); }
  }
  return (
    <>
      <PageHead title="Trust Center" sub="See what Violet is asking to do, and what has happened in this workspace." />
      <div className="stack-lg">
        <section className="card row" style={{ alignItems: "flex-start" }}>
          <Icon name="shield" />
          <p>
            <b>{ws.name}</b> is isolated on the server. {ws.kind === "personal" ? "Your memory is never shared with business workspaces." : "Personal memories are never included here."} AI provider keys exist only on the server, never in your browser.
          </p>
        </section>
        <section className="stack">
          <h3>Approvals</h3>
          {ap.err && <div className="err">{ap.err}</div>}
          {ap.data?.map((a) => (
            <div className="item" key={a.id}>
              <span className={`pill ${a.status === "pending" ? "warn" : a.status === "approved" ? "ok" : "plain"}`}>{a.status}</span>
              <span className="grow">{a.summary} <span className="muted small">({a.action_type})</span></span>
              {a.status === "pending" && <><button className="btn sm" onClick={() => decide(a.id, "approve")}>Approve</button><button className="btn ghost sm" onClick={() => decide(a.id, "reject")}>Reject</button></>}
            </div>))}
          {ap.data?.length === 0 && <Empty icon="shield" title="No requests waiting">When Violet needs your OK before acting, it will show up here.</Empty>}
        </section>
        <section className="card">
          <h3 style={{ marginBottom: 6 }}>Activity</h3>
          {au.err && <p className="muted">{au.err}</p>}
          {au.data?.slice(0, 30).map((a) => (
            <div className="list-row small" key={a.id}><span className="grow">{a.action.replace(/[._]/g, " ")}</span><time className="muted tnum">{new Date(a.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time></div>))}
          {au.data?.length === 0 && <p className="muted">No activity yet.</p>}
        </section>
      </div>
    </>
  );
}

/* ───────────────────────── Settings ───────────────────────── */
export function Settings({ ws, onCreated, theme, setTheme }: P & { onCreated: () => void; theme: string; setTheme: (t: "light" | "dark" | "system") => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState("business");
  const [days, setDays] = useState("");
  return (
    <>
      <PageHead title="Settings" />
      <div className="stack">
        <section className="card">
          <h3 style={{ marginBottom: 12 }}>Appearance</h3>
          <div className="seg" role="group" aria-label="Theme">
            {([["system", "System"], ["light", "Light"], ["dark", "Dark"]] as const).map(([k, l]) => <button key={k} aria-pressed={theme === k} onClick={() => setTheme(k)}>{l}</button>)}
          </div>
          <MotionToggle />
        </section>
        <form className="card stack" onSubmit={async (e) => { e.preventDefault(); try { await api("/workspaces", { body: { name, kind } }); setName(""); toast("Workspace created"); onCreated(); } catch (x) { toast(msg(x), true); } }}>
          <h3>New workspace</h3>
          <div className="form-grid">
            <label className="f">Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label className="f">Type<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="business">Business</option><option value="personal">Personal</option></select></label>
          </div>
          <div><button className="btn">Create workspace</button></div>
        </form>
        <form className="card stack" onSubmit={async (e: FormEvent) => { e.preventDefault(); try { await api("/workspaces/current/settings", { method: "PATCH", body: { retention_days: days ? Number(days) : null }, workspaceId: ws.id }); toast("Retention saved. It applies the next time the cleanup job runs."); } catch (x) { toast(msg(x), true); } }}>
          <h3>Message retention</h3>
          <label className="f">Delete messages after (days)<span className="hint">Leave blank to keep everything. Applies to {ws.name}.</span><input type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} placeholder="Keep forever" style={{ maxWidth: 220 }} /></label>
          <div><button className="btn">Save</button></div>
        </form>
      </div>
    </>
  );
}

/* ───────────────────────── Contacts ───────────────────────── */
type ContactT = { id: string; name: string; email: string | null; phone: string | null; notes: string | null; lead_status: string | null };
const LEADS = [["", "No status"], ["new", "New"], ["qualified", "Qualified"], ["follow_up", "Follow up"], ["won", "Won"], ["lost", "Lost"]] as const;
type ContactForm = { name: string; email: string; phone: string; lead_status: string };
const EMPTY_FORM: ContactForm = { name: "", email: "", phone: "", lead_status: "" };

export function Contacts({ ws }: P) {
  const toast = useToast();
  const { data, err, reload } = useLoad<ContactT[]>("/contacts", ws);
  const [q, setQ] = useState("");
  const [form, setForm] = useState<ContactForm>(EMPTY_FORM);
  const [editing, setEditing] = useState<string | null>(null);
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    try { await f(); if (ok) toast(ok); await reload(); } catch (x) { toast(msg(x), true); }
  };
  const payload = (f: ContactForm) => ({
    name: f.name.trim(), email: f.email.trim() || null, phone: f.phone.trim() || null, lead_status: f.lead_status || null,
  });
  const needle = q.trim().toLowerCase();
  const shown = (data ?? []).filter((c) => !needle || [c.name, c.email ?? "", c.phone ?? ""].some((v) => v.toLowerCase().includes(needle)));
  const startEdit = (c: ContactT) => { setEditing(c.id); setForm({ name: c.name, email: c.email ?? "", phone: c.phone ?? "", lead_status: c.lead_status ?? "" }); };
  const reset = () => { setEditing(null); setForm(EMPTY_FORM); };

  return (
    <>
      <PageHead title="Contacts" sub="People and leads you work with. Violet can look them up when you ask.">
        <input aria-label="Search contacts" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </PageHead>
      <div className="stack">
        <form className="quick" onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!form.name.trim()) return;
          const body = payload(form);
          void run(async () => {
            if (editing) await api(`/contacts/${editing}`, { method: "PATCH", body, workspaceId: ws.id });
            else await api("/contacts", { body, workspaceId: ws.id });
            reset();
          }, editing ? "Contact updated" : "Contact added");
        }}>
          <input aria-label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" />
          <input aria-label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email (optional)" />
          <input aria-label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone (optional)" />
          <select aria-label="Lead status" value={form.lead_status} onChange={(e) => setForm({ ...form, lead_status: e.target.value })}>
            {LEADS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button className="btn" disabled={!form.name.trim()}><Icon name="plus" />{editing ? "Save contact" : "Add contact"}</button>
          {editing && <button type="button" className="btn quiet" onClick={reset}>Cancel</button>}
        </form>
        {err && <div className="err" role="alert">{err}</div>}
        {!data && !err && <Skeleton h={56} n={3} />}
        {shown.map((c) => (
          <div className="item" key={c.id}>
            <div className="grow">
              <button className="btn quiet sm" style={{ justifyContent: "flex-start", padding: 0 }} onClick={() => startEdit(c)} aria-label={`Edit ${c.name}`}>
                <span className="t">{c.name}</span>
              </button>
              <div className="muted small">{[c.email, c.phone].filter(Boolean).join(" · ") || "No contact details"}</div>
            </div>
            {c.lead_status && <span className="due">{LEADS.find(([k]) => k === c.lead_status)?.[1] ?? c.lead_status}</span>}
            <span className="actions">
              <button className="btn quiet danger sm icon" aria-label={`Delete ${c.name}`}
                onClick={() => run(async () => { await api(`/contacts/${c.id}`, { method: "DELETE", workspaceId: ws.id }); if (editing === c.id) reset(); }, "Contact deleted")}>
                <Icon name="trash" />
              </button>
            </span>
          </div>
        ))}
        {data && shown.length === 0 && (
          <Empty icon="users" title={needle ? "No matches" : "No contacts yet"}>{needle ? "Try a different search." : "Add someone above to get started."}</Empty>
        )}
      </div>
    </>
  );
}

/* ───────────────────────── Analytics ───────────────────────── */
type AnalyticsT = {
  tasks: { open: number; done: number };
  contacts: { total: number; by_status: Record<string, number> };
  usage_30d: { kind: string; units: number; calls: number }[];
};
const KIND_LABEL: Record<string, string> = { llm: "Assistant replies", tts: "Voice output", stt: "Voice input" };

export function Analytics({ ws }: P) {
  const { data, err } = useLoad<AnalyticsT>("/analytics", ws);
  const totalTasks = (data?.tasks.open ?? 0) + (data?.tasks.done ?? 0);
  const donePct = totalTasks ? Math.round(((data?.tasks.done ?? 0) / totalTasks) * 100) : 0;
  const statuses = data ? Object.entries(data.contacts.by_status) : [];
  const maxStatus = Math.max(1, ...statuses.map(([, n]) => n));
  const maxUsage = Math.max(1, ...(data?.usage_30d ?? []).map((u) => u.units));
  return (
    <>
      <PageHead title="Analytics" sub="Your tasks, contacts and assistant usage. Usage covers the last 30 days." />
      <div className="stack">
        {err && <div className="err" role="alert">{err}</div>}
        {!data && !err && <Skeleton h={120} n={2} />}
        {data && (
          <>
            <div className="stat-row">
              <div className="stat"><div className="muted small">Open tasks</div><div className="stat-n">{data.tasks.open}</div></div>
              <div className="stat"><div className="muted small">Tasks done</div><div className="stat-n">{data.tasks.done}</div><div className="muted small">{donePct}% complete</div></div>
              <div className="stat"><div className="muted small">Contacts</div><div className="stat-n">{data.contacts.total}</div></div>
            </div>

            <div className="panel">
              <h3 className="panel-h">Contacts by lead status</h3>
              {statuses.length === 0 && <div className="muted small">No contacts yet.</div>}
              {statuses.map(([k, n]) => (
                <div className="bar-row" key={k}>
                  <span className="bar-label">{LEADS.find(([v]) => v === k)?.[1] ?? (k === "none" ? "No status" : k)}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${(n / maxStatus) * 100}%` }} /></span>
                  <span className="bar-n">{n}</span>
                </div>
              ))}
            </div>

            <div className="panel">
              <h3 className="panel-h">Usage, last 30 days</h3>
              {data.usage_30d.length === 0 && <div className="muted small">No assistant or voice activity yet.</div>}
              {data.usage_30d.map((u) => (
                <div className="bar-row" key={u.kind}>
                  <span className="bar-label">{KIND_LABEL[u.kind] ?? u.kind}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${(u.units / maxUsage) * 100}%` }} /></span>
                  <span className="bar-n">{u.calls} runs</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

/* ───────────────────────── Calendar ───────────────────────── */
type CalEvent = { id: string; title: string; notes: string | null; starts_at: string; ends_at: string | null };
const pad2 = (n: number) => String(n).padStart(2, "0");
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

export function Calendar({ ws }: P) {
  const toast = useToast();
  const { data, err, reload } = useLoad<CalEvent[]>("/calendar", ws);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayIso());
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("");
  const [notes, setNotes] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !date || !start) return;
    try {
      const body = {
        title: title.trim(), notes: notes.trim() || null,
        starts_at: new Date(`${date}T${start}`).toISOString(),
        ends_at: end ? new Date(`${date}T${end}`).toISOString() : null,
      };
      await api("/calendar", { method: "POST", body, workspaceId: ws.id });
      setTitle(""); setNotes(""); setEnd(""); toast("Event added"); await reload();
    } catch (x) { toast(msg(x), true); }
  }
  async function remove(id: string) {
    try { await api(`/calendar/${id}`, { method: "DELETE", workspaceId: ws.id }); toast("Event removed"); await reload(); }
    catch (x) { toast(msg(x), true); }
  }

  const byDay = new Map<string, CalEvent[]>();
  for (const ev of data ?? []) {
    const k = new Date(ev.starts_at).toDateString();
    byDay.set(k, [...(byDay.get(k) ?? []), ev]);
  }

  return (
    <>
      <PageHead title="Calendar" sub="Your events, kept inside Violet. Add one below." />
      <form className="card tk-add" onSubmit={add} style={{ flexWrap: "wrap", gap: 8 }}>
        <input aria-label="Event title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Event title" maxLength={200} />
        <input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input aria-label="Start time" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        <input aria-label="End time" type="time" value={end} onChange={(e) => setEnd(e.target.value)} placeholder="End (optional)" />
        <input aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" maxLength={2000} />
        <button className="btn" disabled={!title.trim() || !date || !start}><Icon name="plus" />Add event</button>
      </form>

      {err && <div className="err" role="alert">{err}</div>}
      {!data && !err && <Skeleton h={56} n={3} />}
      {data && data.length === 0 && <Empty icon="calendar" title="Nothing scheduled">Add an event above. It will show up here, grouped by day.</Empty>}

      {data && [...byDay.entries()].map(([day, evs]) => (
        <section className="tk-group" key={day} aria-label={day}>
          <h3 className="tk-group-h">{new Date(day).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}<span>{evs.length}</span></h3>
          <ul className="tk-list">
            {evs.map((ev) => (
              <li key={ev.id} className="tk-row">
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{ev.title}</div>
                  <div className="muted small">
                    {fmtTime(ev.starts_at)}{ev.ends_at ? ` – ${fmtTime(ev.ends_at)}` : ""}{ev.notes ? ` · ${ev.notes}` : ""}
                  </div>
                </div>
                <button className="btn quiet icon sm" aria-label={`Delete ${ev.title}`} onClick={() => void remove(ev.id)}><Icon name="trash" /></button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/* ───────────────────────── Automations ───────────────────────── */
type Auto = { id: string; name: string; command: string; tz: string; hour: number; minute: number; enabled: boolean; last_run_at: string | null; last_result: string | null };

export function Automations({ ws }: P) {
  const toast = useToast();
  const { data, err, reload } = useLoad<Auto[]>("/automations", ws);
  const [name, setName] = useState("");
  const [command, setCommand] = useState("show tasks");
  const [time, setTime] = useState("08:00");
  const tz = (typeof Intl !== "undefined" && Intl.DateTimeFormat().resolvedOptions().timeZone) || "UTC";

  async function add(e: FormEvent) {
    e.preventDefault();
    const [h, m] = time.split(":").map(Number);
    try {
      await api("/automations", { method: "POST", body: { name: name.trim(), command: command.trim(), tz, hour: h, minute: m }, workspaceId: ws.id });
      setName(""); toast("Automation saved"); await reload();
    } catch (x) { toast(msg(x), true); }
  }
  async function toggle(a: Auto) {
    try { await api(`/automations/${a.id}`, { method: "PATCH", body: { enabled: !a.enabled }, workspaceId: ws.id }); await reload(); }
    catch (x) { toast(msg(x), true); }
  }
  async function runNow(a: Auto) {
    try {
      const r = await api<{ result: string }>(`/automations/${a.id}/run`, { method: "POST", workspaceId: ws.id });
      toast(r.result.slice(0, 120)); await reload();
    } catch (x) { toast(msg(x), true); }
  }
  async function remove(a: Auto) {
    try { await api(`/automations/${a.id}`, { method: "DELETE", workspaceId: ws.id }); toast("Automation deleted"); await reload(); }
    catch (x) { toast(msg(x), true); }
  }

  return (
    <>
      <PageHead title="Automations" sub="Run a chat command every day at a set time, such as “show tasks” each morning." />
      <form className="card tk-add" onSubmit={add} style={{ flexWrap: "wrap", gap: 8 }}>
        <input aria-label="Automation name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Morning list" maxLength={120} />
        <input aria-label="Command" value={command} onChange={(e) => setCommand(e.target.value)} placeholder="show tasks" maxLength={500} />
        <input aria-label="Run time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        <span className="muted small">{tz}</span>
        <button className="btn" disabled={!name.trim() || !command.trim()}><Icon name="plus" />Save automation</button>
      </form>

      {err && <div className="err" role="alert">{err}</div>}
      {!data && !err && <Skeleton h={56} n={2} />}
      {data && data.length === 0 && <Empty icon="bolt" title="No automations yet">Try “show tasks” at 08:00 to get your list every morning.</Empty>}

      {data && data.length > 0 && (
        <ul className="tk-list">
          {data.map((a) => (
            <li key={a.id} className={`tk-row ${a.enabled ? "" : "is-done"}`}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{a.name} <span className="muted small">· “{a.command}”</span></div>
                <div className="muted small">
                  Daily at {pad2(a.hour)}:{pad2(a.minute)} ({a.tz}){a.last_run_at ? ` · last ran ${fmtDate(a.last_run_at)} ${fmtTime(a.last_run_at)}` : " · not run yet"}
                </div>
                {a.last_result && <div className="small" style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>{a.last_result}</div>}
              </div>
              <button className="btn quiet sm" aria-pressed={a.enabled} onClick={() => void toggle(a)}>{a.enabled ? "Pause" : "Resume"}</button>
              <button className="btn quiet sm" onClick={() => void runNow(a)}>Run now</button>
              <button className="btn quiet icon sm" aria-label={`Delete ${a.name}`} onClick={() => void remove(a)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ───────────────────────── Agents ───────────────────────── */
type AgentRow = { id: string; name: string; instructions: string };

export function Agents({ ws, go }: P & { go: Go }) {
  const toast = useToast();
  const [petMode] = useHuskyMode();
  const { data, err, reload } = useLoad<AgentRow[]>("/agents", ws);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/agents", { method: "POST", body: { name: name.trim(), instructions: instructions.trim() }, workspaceId: ws.id });
      setName(""); setInstructions(""); toast("Agent saved"); await reload();
    } catch (x) { toast(msg(x), true); }
  }
  async function remove(a: AgentRow) {
    try { await api(`/agents/${a.id}`, { method: "DELETE", workspaceId: ws.id }); toast("Agent deleted"); await reload(); }
    catch (x) { toast(msg(x), true); }
  }

  return (
    <>
      <PageHead title="Agents" sub="Saved personas: a name and standing instructions. Open one to start a chat with those instructions." />
      <section className="card" style={{ display: "grid", justifyItems: "center", padding: 16 }}>
        <HuskyPet mode={petMode} mood="idle" size={220} />
        <p className="muted small" style={{ margin: "6px 0 0" }}>Tap Violet to hear her bark.</p>
      </section>
      <form className="card tk-add" onSubmit={add} style={{ flexWrap: "wrap", gap: 8 }}>
        <input aria-label="Agent name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Trip planner" maxLength={80} />
        <input aria-label="Instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="How should this agent behave?" maxLength={4000} style={{ flex: 1, minWidth: 240 }} />
        <button className="btn" disabled={!name.trim() || !instructions.trim()}><Icon name="plus" />Save agent</button>
      </form>

      {err && <div className="err" role="alert">{err}</div>}
      {!data && !err && <Skeleton h={56} n={2} />}
      {data && data.length === 0 && <Empty icon="spark" title="No agents yet">Save a persona above, then open it in chat.</Empty>}

      {data && data.length > 0 && (
        <ul className="tk-list">
          {data.map((a) => (
            <li key={a.id} className="tk-row">
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{a.name}</div>
                <div className="muted small">{a.instructions}</div>
              </div>
              <button className="btn quiet sm" onClick={() => go("assistant", a.instructions)}><Icon name="chat" />Open in chat</button>
              <button className="btn quiet icon sm" aria-label={`Delete ${a.name}`} onClick={() => void remove(a)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ───────────────────────── Calls ───────────────────────── */
type CallEvent = { seq: number; type: "peer_joined" | "offer" | "answer" | "ice" | "ended"; sender: string; payload: RTCSessionDescriptionInit | RTCIceCandidateInit | Record<string, never> };
export function Calls({ ws }: P) {
  const toast = useToast();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("Not connected");
  const [muted, setMuted] = useState(false);
  const [peerConnected, setPeerConnected] = useState(false);
  const [showJitsi, setShowJitsi] = useState(false);
  const [jitsiRoom, setJitsiRoom] = useState<string | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cursorRef = useRef(0);
  const roleRef = useRef<"caller" | "callee">("caller");
  const offerSentRef = useRef(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const roomRef = useRef<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("call");
    if (code) setJoinCode(code);
  }, []);

  useEffect(() => () => {
    const id = roomRef.current;
    roomRef.current = null;
    if (id) void api(`/calls/p2p/${id}/leave`, { method: "POST", workspaceId: ws.id }).catch(() => undefined);
    pcRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, [ws.id]);

  async function signal(type: "offer" | "answer" | "ice", payload: RTCSessionDescriptionInit | RTCIceCandidateInit) {
    const id = roomRef.current;
    if (!id) return;
    await api(`/calls/p2p/${id}/signal`, { method: "POST", body: { type, payload }, workspaceId: ws.id });
  }

  async function flushIce() {
    const pc = pcRef.current;
    if (!pc?.remoteDescription) return;
    for (const candidate of pendingIceRef.current.splice(0)) {
      try { await pc.addIceCandidate(candidate); } catch { /* stale ICE candidate */ }
    }
  }

  async function makeOffer() {
    const pc = pcRef.current;
    if (!pc || offerSentRef.current) return;
    offerSentRef.current = true;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await signal("offer", offer);
      setStatus("Calling… waiting for answer");
    } catch (e) { toast(msg(e), true); }
  }

  async function setupPeer() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    streamRef.current = stream;
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    });
    pcRef.current = pc;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    pc.ontrack = (event) => {
      if (audioRef.current) {
        audioRef.current.srcObject = event.streams[0];
        void audioRef.current.play().catch(() => setStatus("Tap the audio player to hear the call"));
      }
      setStatus("Connected");
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) void signal("ice", event.candidate.toJSON()).catch((e) => toast(msg(e), true));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") setStatus("Connected");
      else if (pc.connectionState === "connecting") setStatus("Connecting audio…");
      else if (pc.connectionState === "disconnected") setStatus("Connection interrupted");
      else if (pc.connectionState === "failed") setStatus("Connection failed — try again or use a TURN server");
    };
    setReady(true);
  }

  async function startCall() {
    setBusy(true);
    try {
      const created = await api<{ room_id: string }>("/calls/p2p/rooms", { method: "POST", workspaceId: ws.id });
      roomRef.current = created.room_id;
      setRoomId(created.room_id);
      roleRef.current = "caller";
      await setupPeer();
      setStatus("Waiting for the other person to join…");
    } catch (e) {
      if (roomRef.current) void api(`/calls/p2p/${roomRef.current}/leave`, { method: "POST", workspaceId: ws.id }).catch(() => undefined);
      roomRef.current = null; setRoomId(null); toast(msg(e), true);
    } finally { setBusy(false); }
  }

  async function joinCall() {
    const id = joinCode.trim();
    if (!id) return;
    setBusy(true);
    try {
      await api("/calls/p2p/join", { method: "POST", body: { room_id: id }, workspaceId: ws.id });
      roomRef.current = id; setRoomId(id); roleRef.current = "callee";
      await setupPeer(); setStatus("Joining call…");
    } catch (e) {
      if (roomRef.current) void api(`/calls/p2p/${roomRef.current}/leave`, { method: "POST", workspaceId: ws.id }).catch(() => undefined);
      roomRef.current = null; setRoomId(null); toast(msg(e), true);
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (!roomId || !ready) return;
    let stopped = false;
    const poll = async () => {
      if (stopped) return;
      try {
        const data = await api<{ events: CallEvent[]; cursor: number; peer_connected: boolean }>(
          `/calls/p2p/${roomId}/events?after=${cursorRef.current}`, { workspaceId: ws.id });
        cursorRef.current = data.cursor;
        setPeerConnected(data.peer_connected);
        for (const event of data.events) {
          if (stopped) return;
          const pc = pcRef.current;
          if (!pc) return;
          if (event.type === "peer_joined" && roleRef.current === "caller") {
            await makeOffer();
          } else if (event.type === "offer" && roleRef.current === "callee") {
            await pc.setRemoteDescription(event.payload as RTCSessionDescriptionInit);
            await flushIce();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await signal("answer", answer);
            setStatus("Connecting audio…");
          } else if (event.type === "answer" && roleRef.current === "caller") {
            await pc.setRemoteDescription(event.payload as RTCSessionDescriptionInit);
            await flushIce();
            setStatus("Connecting audio…");
          } else if (event.type === "ice") {
            const candidate = event.payload as RTCIceCandidateInit;
            if (pc.remoteDescription) {
              try { await pc.addIceCandidate(candidate); } catch { /* candidate may be obsolete */ }
            } else pendingIceRef.current.push(candidate);
          } else if (event.type === "ended") {
            setStatus("The other person ended the call");
            setPeerConnected(false);
          }
        }
      } catch (e) {
        if (!stopped) setStatus(msg(e));
      }
    };
    const timer = window.setInterval(() => void poll(), 800);
    void poll();
    return () => { stopped = true; window.clearInterval(timer); };
  }, [roomId, ready, ws.id]);

  async function endCall() {
    const id = roomRef.current;
    roomRef.current = null;
    if (id) await api(`/calls/p2p/${id}/leave`, { method: "POST", workspaceId: ws.id }).catch(() => undefined);
    pcRef.current?.close(); pcRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    setRoomId(null); setReady(false); setPeerConnected(false); setMuted(false);
    setStatus("Call ended"); cursorRef.current = 0; offerSentRef.current = false; pendingIceRef.current = [];
  }

  async function copyInvite() {
    if (!roomId) return;
    const invite = `${window.location.origin}${window.location.pathname}?call=${encodeURIComponent(roomId)}`;
    try { await navigator.clipboard.writeText(invite); toast("VIOLET call invite copied"); }
    catch { toast(`Share this call code: ${roomId}`, true); }
  }

  async function startJitsi() {
    setBusy(true);
    try { const r = await api<{ url: string }>("/calls/room", { method: "POST", workspaceId: ws.id }); setJitsiRoom(r.url); }
    catch (e) { toast(msg(e), true); } finally { setBusy(false); }
  }

  return (
    <div className="stack-lg">
      <PageHead title="Calls" sub="Private browser-to-browser audio calls. No phone number, external calling service, or paid telephony account." />
      <section className="card" style={{ padding: 22, display: "grid", gap: 16 }}>
        <div className="row" style={{ alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div><h3 style={{ margin: 0 }}>VIOLET Web Call</h3><p className="muted small" style={{ margin: "5px 0 0" }}>Audio stays between participants after WebRTC connects.</p></div>
          <span className={`pill ${peerConnected ? "ok" : "warn"}`}><span className="dot" />{peerConnected ? "Peer joined" : roomId ? "Waiting" : "Ready"}</span>
        </div>
        {!roomId ? (
          <>
            <button className="btn" onClick={() => void startCall()} disabled={busy}><Icon name="phone" />{busy ? "Starting…" : "Start browser call"}</button>
            <div style={{ display: "grid", gap: 8 }}>
              <label className="small muted" htmlFor="violet-call-code">Join someone else's call</label>
              <input id="violet-call-code" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Paste VIOLET invite code" autoComplete="off" />
              <button className="btn ghost" onClick={() => void joinCall()} disabled={busy || !joinCode.trim()}><Icon name="phone" />Join call</button>
            </div>
          </>
        ) : (
          <>
            <div className="card" style={{ padding: 18, background: "var(--surface-2, rgba(127,127,127,.08))", display: "grid", gap: 10, textAlign: "center" }}>
              <div style={{ fontSize: 36 }}>🎙️</div>
              <strong>{status}</strong>
              <span className="muted small">{roleRef.current === "caller" ? "You started this call" : "You joined this call"}</span>
              <div className="row" style={{ justifyContent: "center", flexWrap: "wrap" }}>
                <button className="btn ghost sm" onClick={() => void copyInvite()}><Icon name="copy" />Copy invite</button>
                <button className="btn ghost sm" onClick={() => { const next = !muted; setMuted(next); streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next; }); }}><Icon name={muted ? "mic-off" : "mic"} />{muted ? "Unmute" : "Mute"}</button>
                <button className="btn danger sm" onClick={() => void endCall()}><Icon name="phone-off" />End call</button>
              </div>
              {roomId && <div className="muted small" style={{ overflowWrap: "anywhere" }}>Invite code: {roomId}</div>}
            </div>
            <audio ref={audioRef} autoPlay playsInline controls aria-label="Call audio" style={{ width: "100%" }} />
          </>
        )}
      </section>
      <section className="card" style={{ padding: 18, display: "grid", gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div><strong>Group video meeting</strong><p className="muted small" style={{ margin: "4px 0 0" }}>Keep the existing Jitsi meeting feature.</p></div>
          <button className="btn ghost sm" onClick={() => setShowJitsi((v) => !v)}>{showJitsi ? "Hide" : "Open"}</button>
        </div>
        {showJitsi && !jitsiRoom && <button className="btn ghost" onClick={() => void startJitsi()} disabled={busy}>Create Jitsi meeting</button>}
        {jitsiRoom && <><div className="row small"><span className="grow muted" style={{ overflowWrap: "anywhere" }}>{jitsiRoom}</span><button className="btn ghost sm" onClick={() => void navigator.clipboard?.writeText(jitsiRoom).then(() => toast("Meeting link copied"))}>Copy link</button><button className="btn quiet sm" onClick={() => setJitsiRoom(null)}>Close</button></div><iframe src={jitsiRoom} title="Violet group meeting" allow="camera; microphone; fullscreen; display-capture; autoplay" style={{ width: "100%", height: 520, border: 0, borderRadius: 16 }} /></>}
      </section>
    </div>
  );
}

/* Animations: on by default, but the 3D model and husky stop when the OS asks for reduced motion. This overrides that. */
function MotionToggle() {
  // Checked = animations on. Animations are on by default, so the box starts checked.
  const [on, setOn] = useState(true);
  useEffect(() => { try { setOn(localStorage.getItem("violet-motion") !== "off"); } catch { /* storage blocked */ } }, []);
  function set(v: boolean) { setOn(v); try { localStorage.setItem("violet-motion", v ? "on" : "off"); } catch { /* ignore */ } }
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12 }}>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      Animate Violet and the 3D pets
    </label>
  );
}
