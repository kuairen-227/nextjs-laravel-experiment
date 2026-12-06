"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/types";

const UserContext = createContext<User | null>(null);
export const useUser = () => useContext(UserContext)!;

/** 認証済み領域の共通ラッパー。ユーザー確認が済むまで子（保護データ）を描画しない。 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const check = useCallback(async () => {
    try {
      setUser(await api<User>("/api/auth/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
    }
  }, []);

  useEffect(() => {
    void check();
    // bfcache から復元されたとき（ログアウト後の「戻る」等）にセッションを再確認する
    const onShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) {
        setUser(null);
        void check();
      }
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [check]);

  async function logout() {
    setLoggingOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      router.replace("/login");
    }
  }

  if (!user) return <p className="muted" style={{ padding: 24 }}>読み込み中…</p>;

  return (
    <UserContext.Provider value={user}>
      <header className="nav">
        <strong>Issue Tracker</strong>
        <Link href="/projects">プロジェクト一覧</Link>
        <Link href="/notifications" data-testid="nav-notifications">通知</Link>
        <span className="spacer" />
        <span data-testid="current-user">{user.name}</span>
        <button type="button" className="secondary" data-testid="logout-button" onClick={logout} disabled={loggingOut}>
          ログアウト
        </button>
      </header>
      <main>{children}</main>
    </UserContext.Provider>
  );
}
