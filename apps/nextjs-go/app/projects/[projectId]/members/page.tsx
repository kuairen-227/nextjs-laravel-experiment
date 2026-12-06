"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, ApiError } from "../../../lib/api";
import type { Member, Project } from "../../../lib/types";
import { roleLabel } from "../../../lib/format";
import { useResource } from "../../../lib/useResource";
import { Protected } from "../../../components/Session";
import { FormError, Loading, NotFoundView } from "../../../components/ui";

export default function MembersPage() {
  return (
    <Protected>
      <MembersView />
    </Protected>
  );
}

function MembersView() {
  const { projectId } = useParams<{ projectId: string }>();
  const { data, notFound, loading, setData } = useResource<{ project: Project; members: Member[] }>(
    `/api/projects/${projectId}/members`,
  );
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (notFound) return <NotFoundView />;
  if (loading || !data) return <Loading />;
  const { project, members } = data;
  const isOwner = project.role === "owner";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const r = await api<{ members: Member[] }>(`/api/projects/${projectId}/members`, { method: "POST", body: { email } });
      setData({ project, members: r.members });
      setEmail("");
      setMessage("メンバーを追加しました");
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  async function remove(userId: string) {
    setError(null);
    setMessage(null);
    try {
      const r = await api<{ members: Member[] }>(`/api/projects/${projectId}/members/${userId}`, { method: "DELETE" });
      setData({ project, members: r.members });
      setMessage("メンバーを削除しました");
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <div>
      <p>
        <Link href={`/projects/${projectId}`}>← {project.name}</Link>
      </p>
      <h1>メンバー管理</h1>
      {!isOwner && <p className="muted">メンバーの追加・削除はプロジェクトのオーナーのみ可能です。</p>}
      {isOwner && (
        <form onSubmit={add} noValidate className="card stack" aria-label="メンバー追加">
          <FormError message={error} />
          <div>
            <label htmlFor="member-email">メールアドレス</label>
            <input id="member-email" data-testid="member-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button type="submit" className="primary" data-testid="member-add">
            メンバーを追加
          </button>
        </form>
      )}
      {!isOwner && <FormError message={error} />}
      {message && (
        <p role="status" className="success">
          {message}
        </p>
      )}
      <ul className="list" data-testid="member-list">
        {members.map((m) => (
          <li key={m.userId} data-testid="member-item" data-id={m.userId}>
            <div className="item-body row" style={{ justifyContent: "space-between" }}>
              <span>
                <strong>{m.name}</strong>
                <span className="badge">{roleLabel(m.role)}</span>
                {m.email && <span className="muted"> {m.email}</span>}
              </span>
              {isOwner && m.role !== "owner" && (
                <button type="button" data-testid="member-remove" aria-label={`${m.name}をメンバーから削除`} onClick={() => void remove(m.userId)}>
                  削除
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
