export type Workspace = { id: string; name: string; kind: "personal" | "business"; role: string };
export type Me = { id: string; email: string; display_name: string; workspaces: Workspace[] };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const TIMEOUT_MS = 20_000;   // free hosts can take ~a minute to wake; never hang silently longer than this

export function errorMessage(body: unknown, status: number): string {
  const d = (body as { detail?: unknown } | null)?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x as { msg?: string }).msg ?? "Invalid input").join("; ");
  if (status === 429) return "Too many attempts. Wait a minute, then try again.";
  if (status === 502 || status === 503 || status === 504)
    return `Violet's server isn't answering (error ${status}). It may be waking up, so try again in a minute. If you run Violet yourself, check that API_URL points at the running API.`;
  return `Request failed (${status})`;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; workspaceId?: string; form?: FormData; raw?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.workspaceId) headers["X-Workspace-Id"] = opts.workspaceId;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onCaller = () => ctrl.abort();
  opts.signal?.addEventListener("abort", onCaller);

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
      headers, credentials: "same-origin", signal: ctrl.signal,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch (e) {
    if (opts.signal?.aborted) throw e;   // the caller cancelled on purpose
    throw new ApiError(0, ctrl.signal.aborted
      ? "Violet's server is taking too long to answer. It may be waking up. Try again in a minute."
      : "Can't reach Violet's server. Check your connection, then try again.");
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onCaller);
  }

  if (!res.ok) {
    let b: unknown = null;
    try { b = await res.json(); } catch { /* non-JSON error page from the proxy */ }
    throw new ApiError(res.status, errorMessage(b, res.status));
  }
  if (opts.raw) return (await res.blob()) as unknown as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
