"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "../lib/api";
import type { User } from "../lib/types";
import { useSession } from "./Session";
import { FormError } from "./ui";

function safeNext(n: string | null): string {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

export function AuthForms() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { setUser } = useSession();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body = mode === "login" ? { email, password } : { name, email, password };
      const r = await api<{ user: User }>(`/api/auth/${mode}`, { method: "POST", body });
      setUser(r.user);
      router.replace(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    } finally {
      setBusy(false);
    }
  }

  function switchTo(m: "login" | "register") {
    setMode(m);
    setError(null);
  }

  return (
    <div className="card" style={{ maxWidth: 440, margin: "0 auto" }}>
      {mode === "login" ? (
        <form onSubmit={submit} noValidate className="stack" aria-label="ログイン">
          <h1>ログイン</h1>
          <FormError message={error} />
          <div>
            <label htmlFor="login-email">メールアドレス</label>
            <input id="login-email" data-testid="login-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="login-password">パスワード</label>
            <input id="login-password" data-testid="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="row">
            <button type="submit" className="primary" data-testid="login-submit" disabled={busy}>
              ログイン
            </button>
            <button type="button" data-testid="register-open" onClick={() => switchTo("register")}>
              アカウント登録
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={submit} noValidate className="stack" aria-label="アカウント登録">
          <h1>アカウント登録</h1>
          <FormError message={error} />
          <div>
            <label htmlFor="register-name">名前</label>
            <input id="register-name" data-testid="register-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="register-email">メールアドレス</label>
            <input id="register-email" data-testid="register-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="register-password">パスワード</label>
            <input id="register-password" data-testid="register-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="row">
            <button type="submit" className="primary" data-testid="register-submit" disabled={busy}>
              登録
            </button>
            <button type="button" data-testid="login-open" onClick={() => switchTo("login")}>
              ログインへ
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
