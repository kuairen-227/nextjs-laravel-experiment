// Thin client for the Go route handlers under /api.
export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields ?? {};
  }
  /** Message(s) suitable for the shared `form-error` element. */
  get display(): string {
    const parts = [this.message, ...Object.values(this.fields)];
    return Array.from(new Set(parts)).join(" / ");
  }
}

export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = opts.method ?? "GET";
  const res = await fetch(path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      "X-Requested-With": "issue-tracker",
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const e = (data ?? {}) as { error?: string; fields?: Record<string, string> };
    throw new ApiError(res.status, e.error ?? "エラーが発生しました", e.fields);
  }
  return data as T;
}
