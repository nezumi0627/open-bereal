import { BeRealError, errorCodeForStatus } from "../errors.js";

export interface HttpOptions {
  method?: string;
  headers?: Record<string, string>;
  /** JSON-serialisable body. */
  json?: unknown;
  /** Raw body. */
  body?: BodyInit;
  /** Abort timeout in ms (default 30_000). */
  timeoutMs?: number;
}

/**
 * Serialize a query object. Array values repeat the key (`?a=1&a=2`).
 * Some BeReal endpoints (multi-format-upload-url) reject comma-joined
 * values, so arrays are never joined.
 */
export function buildQueryString(query: Record<string, string | number | string[]>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (Array.isArray(v)) {
      for (const item of v) qs.append(k, String(item));
    } else {
      qs.append(k, String(v));
    }
  }
  return qs.toString();
}

/** Minimal fetch wrapper that throws BeRealError on non-2xx. */
export async function http<T>(url: string, opts: HttpOptions = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30_000);
  try {
    const res = await fetch(url, {
      method: opts.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(opts.json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...opts.headers,
      },
      body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON body */
    }
    if (!res.ok) {
      const code =
        (data as { error?: { message?: string; code?: string } } | null)?.error?.message ??
        (data as { message?: string } | null)?.message;
      throw new BeRealError(
        `HTTP ${res.status} ${res.statusText}${code ? `: ${code}` : ""} — ${opts.method ?? "GET"} ${url}`,
        { status: res.status, code: errorCodeForStatus(res.status), body: data },
      );
    }
    return data as T;
  } catch (err) {
    if (err instanceof BeRealError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new BeRealError(`Request timed out: ${opts.method ?? "GET"} ${url}`, { code: "TIMEOUT" });
    }
    throw new BeRealError(`Network error: ${opts.method ?? "GET"} ${url}`, { code: "NETWORK", cause: err });
  } finally {
    clearTimeout(timer);
  }
}
