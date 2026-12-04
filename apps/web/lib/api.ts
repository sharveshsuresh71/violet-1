export type Workspace = { id: string; name: string; kind: "personal" | "business"; role: string };
export type Me = { id: string; email: string; display_name: string; workspaces: Workspace[] };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function errorMessage(body: unknown, status: number): string {
  const d = (body as { detail?: unknown } | null)?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => (x as { msg?: string }).msg ?? "Invalid input").join("; ");
  return `Request failed (${status})`;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; workspaceId?: string; form?: FormData; raw?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.workspaceId) headers["X-Workspace-Id"] = opts.workspaceId;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`/api/v1${path}`, {
    method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
    headers, credentials: "same-origin", signal: opts.signal,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (!res.ok) {
    let b: unknown = null;
    try { b = await res.json(); } catch { /* non-JSON error */ }
    throw new ApiError(res.status, errorMessage(b, res.status));
  }
  if (opts.raw) return (await res.blob()) as unknown as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
