"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function goLogin() {
  const here = window.location.pathname + window.location.search;
  window.location.assign("/login?next=" + encodeURIComponent(here));
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "X-Requested-With": "issue-tracker",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", "サーバーに接続できませんでした。");
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; message?: string; fields?: Record<string, string> };
    // ログイン試行以外の401は、セッション切れとしてログイン画面へ戻す
    if (res.status === 401 && d.error === "unauthorized") {
      goLogin();
    }
    throw new ApiError(res.status, d.error ?? "error", d.message ?? "エラーが発生しました。", d.fields ?? {});
  }
  return data as T;
}

/** GET して結果を保持するフック。path が null の間は取得しない。 */
export function useApi<T>(path: string | null, opts: { keepPrevious?: boolean } = {}) {
  const keepPrevious = opts.keepPrevious ?? false;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (path === null) return;
    const my = ++seq.current;
    try {
      const d = await api<T>(path);
      if (my === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError(e instanceof ApiError ? e : new ApiError(0, "unknown", "エラーが発生しました。"));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setLoading(path !== null);
    if (!keepPrevious) setData(null); // 一覧のページ移動などでは直前の表示を保って切り替わりのちらつきを避ける
    setError(null);
    void load();
  }, [load, path, keepPrevious]);

  return { data, error, loading, reload: load };
}
