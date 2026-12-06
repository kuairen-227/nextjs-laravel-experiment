"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError } from "../lib/api";
import type { User } from "../lib/types";

type SessionState = {
  user: User | null;
  loading: boolean;
  setUser: (u: User | null) => void;
  logout: () => Promise<void>;
  /** The server rejected our session (401): drop it and go to the login screen. */
  expire: () => void;
};

const Ctx = createContext<SessionState | null>(null);

export function useSession(): SessionState {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider missing");
  return v;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    api<{ user: User }>("/api/auth/me")
      .then((r) => setUser(r.user))
      .catch((e) => {
        if (!(e instanceof ApiError) || e.status !== 401) console.error(e);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // 戻る/進む（bfcache）で保護画面が復元された場合は必ず再読み込みして認可を再確認する。
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const expire = useCallback(() => {
    setUser(null);
    const here = window.location.pathname + window.location.search;
    router.replace(here === "/" ? "/" : `/?next=${encodeURIComponent(here)}`);
  }, [router]);

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      router.replace("/");
    }
  }, [router]);

  void pathname;
  return <Ctx.Provider value={{ user, loading, setUser, logout, expire }}>{children}</Ctx.Provider>;
}

/** Renders children only for a logged-in user; otherwise redirects to the login screen. */
export function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) {
      const here = window.location.pathname + window.location.search;
      router.replace(`/?next=${encodeURIComponent(here)}`);
    }
  }, [loading, user, router]);
  if (loading || !user) return <p className="muted">読み込み中…</p>;
  return <>{children}</>;
}
