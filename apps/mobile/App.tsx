// STARTER ONLY: login + text chat against the VIOLET API. Not built or run on a device in this repo's validation.
// No provider keys live here; the app only holds a short-lived session token (stored with SecureStore).
import { useState } from "react";
import { Button, FlatList, SafeAreaView, Text, TextInput, View } from "react-native";
import * as SecureStore from "expo-secure-store";

const API = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";
type Msg = { id: string; role: string; content: string };

async function call<T>(path: string, token: string | null, ws: string | null, body?: unknown): Promise<T> {
  const r = await fetch(`${API}/api/v1${path}`, { method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ws ? { "X-Workspace-Id": ws } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { detail?: string }).detail ?? `HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export default function App() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null); const [ws, setWs] = useState<string | null>(null);
  const [cid, setCid] = useState<string | null>(null); const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState(""); const [err, setErr] = useState("");
  async function login() {
    try { const d = await call<{ access_token: string }>("/auth/login", null, null, { email, password });
      await SecureStore.setItemAsync("violet_token", d.access_token); setToken(d.access_token);
      const w = await call<{ id: string }[]>("/workspaces", d.access_token, null); setWs(w[0]?.id ?? null); setErr("");
    } catch (e) { setErr((e as Error).message); }
  }
  async function send() {
    if (!token || !ws || !text.trim()) return;
    try { let id = cid; if (!id) { id = (await call<{ id: string }>("/conversations", token, ws, {})).id; setCid(id); }
      const r = await call<{ user_message: Msg; assistant_message: Msg | null }>(`/conversations/${id}/messages`, token, ws, { content: text });
      setMsgs((m) => [...m, r.user_message, ...(r.assistant_message ? [r.assistant_message] : [])]); setText(""); setErr("");
    } catch (e) { setErr((e as Error).message); }
  }
  return (<SafeAreaView style={{ flex: 1, backgroundColor: "#07040d", padding: 16 }}>
    <Text style={{ color: "#9b5cf6", fontSize: 22, letterSpacing: 3 }}>VIOLET</Text>
    {!token ? (<View><TextInput placeholder="Email" autoCapitalize="none" value={email} onChangeText={setEmail} style={{ color: "#fff", borderBottomWidth: 1, borderColor: "#444", marginVertical: 8 }} />
      <TextInput placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} style={{ color: "#fff", borderBottomWidth: 1, borderColor: "#444", marginVertical: 8 }} />
      <Button title="Log in" onPress={login} /></View>) : (<View style={{ flex: 1 }}>
      <FlatList data={msgs} keyExtractor={(m) => m.id} renderItem={({ item }) => <Text style={{ color: item.role === "user" ? "#c4b5fd" : "#fff", marginVertical: 4 }}>{item.content}</Text>} />
      <TextInput placeholder="Message" value={text} onChangeText={setText} style={{ color: "#fff", borderWidth: 1, borderColor: "#444", padding: 8 }} /><Button title="Send" onPress={send} /></View>)}
    {!!err && <Text style={{ color: "#f87171" }}>{err}</Text>}
  </SafeAreaView>);
}
