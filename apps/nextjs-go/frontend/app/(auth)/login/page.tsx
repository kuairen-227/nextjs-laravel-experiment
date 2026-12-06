"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/FormError";
import { api, ApiError } from "@/lib/api";
import { safeNext } from "@/lib/nav";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", body: { email, password } });
      router.replace(safeNext());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ログインできませんでした。");
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 480, margin: "48px auto" }}>
      <h1>ログイン</h1>
      <form onSubmit={submit} noValidate>
        <FormError message={error} />
        <div className="field">
          <label htmlFor="login-email">メールアドレス</label>
          <input id="login-email" data-testid="login-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="login-password">パスワード</label>
          <input id="login-password" data-testid="login-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" data-testid="login-submit" disabled={busy}>
          ログイン
        </button>
      </form>
      <p className="muted">
        アカウントをお持ちでない方は <Link href="/register">新規登録</Link>
      </p>
    </div>
  );
}
