"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/FormError";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { api, ApiError, useApi } from "@/lib/api";
import { formatJst, roleLabel } from "@/lib/format";
import type { Member, Project } from "@/lib/types";

export default function MembersPage() {
  const { pid } = useParams<{ pid: string }>();
  const project = useApi<Project>(`/api/projects/${pid}`);
  const members = useApi<Member[]>(`/api/projects/${pid}/members`);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  if (project.error?.status === 404 || members.error?.status === 404) return <NotFound />;
  const err = project.error ?? members.error;
  if (err) return <FormError message={err.message} />;
  if (!project.data || !members.data) return <Loading />;
  const isOwner = project.data.role === "Owner";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    setNotice(null);
    try {
      const m = await api<Member>(`/api/projects/${pid}/members`, { method: "POST", body: { email } });
      setEmail("");
      setNotice(`${m.name} さんをメンバーに追加しました。`);
      await members.reload();
    } catch (e2) {
      if (e2 instanceof ApiError) {
        setError(e2.message);
        setFields(e2.fields);
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(uid: string) {
    setRemoveError(null);
    try {
      await api(`/api/projects/${pid}/members/${uid}`, { method: "DELETE" });
      await members.reload();
    } catch (e2) {
      setRemoveError(e2 instanceof ApiError ? e2.message : "削除できませんでした。");
    }
  }

  return (
    <>
      <p className="muted">
        <Link href="/projects">プロジェクト一覧</Link> / <Link href={`/projects/${pid}`}>{project.data.name}</Link> / メンバー
      </p>
      <h1>メンバー{isOwner ? "管理" : "一覧"}</h1>
      {!isOwner && <p className="muted">メンバーの追加・削除はオーナーのみ行えます。</p>}

      {isOwner && (
        <form className="card" onSubmit={add} noValidate aria-label="メンバー追加">
          <h2>メンバーを追加</h2>
          <FormError message={Object.keys(fields).length ? null : error} fields={fields} />
          {notice && <p role="status" data-testid="member-notice">{notice}</p>}
          <div className="field">
            <label htmlFor="member-email">登録済みユーザーのメールアドレス</label>
            <input id="member-email" data-testid="member-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button type="submit" data-testid="member-add" disabled={busy}>
            メンバーを追加
          </button>
        </form>
      )}

      <FormError message={removeError} />
      <ul className="plain" data-testid="member-list">
        {members.data.map((m) => (
          <li key={m.id} data-testid="member-item" data-id={m.id}>
            <div className="row">
              <strong>{m.name}</strong>
              <span className="badge">{roleLabel(m.role)}</span>
              <span className="muted">{m.email}</span>
              <span className="muted">参加: {formatJst(m.joinedAt)}</span>
              <span style={{ flex: 1 }} />
              {isOwner && m.role !== "Owner" && (
                <button type="button" className="danger" data-testid="member-remove" onClick={() => remove(m.id)}>
                  削除
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
