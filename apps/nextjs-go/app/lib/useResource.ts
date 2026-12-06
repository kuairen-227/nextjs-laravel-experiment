"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";
import { useSession } from "../components/Session";

/** Loads a protected resource. 401 → session is cleared (redirect to login), 404 → notFound. */
export function useResource<T>(path: string | null) {
  const { expire } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      setData(d);
      setNotFound(false);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) expire();
      else if (e instanceof ApiError && (e.status === 404 || e.status === 403)) setNotFound(true);
      else setError(e instanceof Error ? e.message : "エラーが発生しました");
    } finally {
      setLoading(false);
    }
  }, [path, expire]);

  useEffect(() => {
    setData(null);
    setLoading(true);
    setNotFound(false);
    void load();
  }, [load]);

  return { data, notFound, error, loading, reload: load, setData };
}
