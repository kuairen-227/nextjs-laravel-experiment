"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/FormError";
import { api, ApiError } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api("/api/auth/register", { method: "POST", body: { name, email, password } });
      router.replace("/projects"); // 登録後は自動ログイン済み
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else setError("登録できませんでした。");
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 480, margin: "48px auto" }}>
      <h1>アカウント登録</h1>
      <form onSubmit={submit} noValidate>
        <FormError message={Object.keys(fields).length ? null : error} fields={fields} />
        <div className="field">
          <label htmlFor="register-name">名前</label>
          <input id="register-name" data-testid="register-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="register-email">メールアドレス</label>
          <input id="register-email" data-testid="register-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="register-password">パスワード（8〜128文字）</label>
          <input id="register-password" data-testid="register-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" data-testid="register-submit" disabled={busy}>
          登録
        </button>
      </form>
      <p className="muted">
        既にアカウントをお持ちの方は <Link href="/login">ログイン</Link>
      </p>
    </div>
  );
}
