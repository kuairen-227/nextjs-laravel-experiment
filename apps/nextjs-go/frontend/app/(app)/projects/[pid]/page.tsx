"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DeleteControl } from "@/components/DeleteControl";
import { FormError } from "@/components/FormError";
import { IssueForm } from "@/components/IssueForm";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { api, useApi } from "@/lib/api";
import { formatJst, roleLabel } from "@/lib/format";
import type { IssuePage, Member, Project } from "@/lib/types";

export default function ProjectPage() {
  const { pid } = useParams<{ pid: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);

  const project = useApi<Project>(`/api/projects/${pid}`);
  const members = useApi<Member[]>(`/api/projects/${pid}/members`);
  const issues = useApi<IssuePage>(`/api/projects/${pid}/issues?q=${encodeURIComponent(q)}&page=${page}`, { keepPrevious: true });
  const [creating, setCreating] = useState(false);
  const [draftQ, setDraftQ] = useState<string | null>(null);
  useEffect(() => setDraftQ(null), [q]); // URL側の検索語が変わったら入力欄を同期する

  if (project.error?.status === 404) return <NotFound />;
  if (project.error) return <FormError message={project.error.message} />;
  if (!project.data) return <Loading />;
  const p = project.data;
  const isOwner = p.role === "Owner";
  const base = `/projects/${pid}`;

  // 検索条件・ページはURLのクエリに持たせ、ページ移動時も維持する
  const go = (nq: string, np: number) => {
    const params = new URLSearchParams();
    if (nq) params.set("q", nq);
    if (np > 1) params.set("page", String(np));
    const qs = params.toString();
    router.push(qs ? `${base}?${qs}` : base);
  };
  const data = issues.data;

  return (
    <>
      <p className="muted">
        <Link href="/projects">プロジェクト一覧</Link> / {p.name}
      </p>
      <div className="card">
        <h1 data-testid="project-title">{p.name}</h1>
        {p.description && <pre className="desc" data-testid="project-desc">{p.description}</pre>}
        <p className="muted">
          オーナー: <span data-testid="project-owner">{p.ownerName}</span> ／ あなたの役割: <span data-testid="project-role">{roleLabel(p.role)}</span>
        </p>
        <div className="row">
          <Link className="button secondary" href={`${base}/members`} data-testid="member-manage-link">
            メンバー{isOwner ? "管理" : "一覧"}
          </Link>
          {isOwner && (
            <>
              <Link className="button secondary" href={`${base}/edit`} data-testid="project-edit">
                プロジェクトを編集
              </Link>
              <DeleteControl
                prefix="project"
                label="プロジェクトを削除"
                message="このプロジェクトを削除すると、Issueなどの関連データもすべて削除されます。よろしいですか？"
                onDelete={async () => {
                  await api(`/api/projects/${pid}`, { method: "DELETE" });
                  router.replace("/projects");
                }}
              />
            </>
          )}
        </div>
      </div>

      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Issue一覧</h2>
        {!creating && (
          <button type="button" data-testid="issue-create" onClick={() => setCreating(true)}>
            Issueを作成
          </button>
        )}
      </div>
      {creating && (
        <IssueForm
          title="新しいIssue"
          members={members.data ?? []}
          onCancel={() => setCreating(false)}
          onSubmit={async (v) => {
            await api(`/api/projects/${pid}/issues`, { method: "POST", body: v });
            setCreating(false);
            await issues.reload();
          }}
        />
      )}

      <form
        className="row"
        role="search"
        aria-label="Issue検索"
        style={{ marginBottom: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          go((draftQ ?? q).trim(), 1);
        }}
      >
        <label htmlFor="issue-search" className="muted">キーワード</label>
        <input id="issue-search" data-testid="issue-search" type="search" placeholder="タイトル・説明で検索" value={draftQ ?? q} onChange={(e) => setDraftQ(e.target.value)} style={{ minWidth: 280 }} />
        <button type="submit" data-testid="issue-search-submit">検索</button>
      </form>

      {issues.loading && <Loading />}
      {issues.error && <FormError message={issues.error.message} />}
      {data && data.total === 0 && (
        <div className="empty" data-testid="empty-state">
          {data.q ? (
            <>
              <p>「{data.q}」に一致するIssueはありません。</p>
              <p>キーワードを変更するか、検索を空にして全件を表示してください。</p>
            </>
          ) : (
            <>
              <p>このプロジェクトにはまだIssueがありません。</p>
              <p>「Issueを作成」から最初のIssueを追加しましょう。</p>
            </>
          )}
        </div>
      )}
      {data && data.items.length > 0 && (
        <ul className="plain" data-testid="issue-list">
          {data.items.map((i) => (
            <li key={i.id} data-testid="issue-item" data-id={i.id}>
              <div className="row">
                <Link href={`${base}/issues/${i.id}`}>
                  <strong>{i.title}</strong>
                </Link>
                <span className={`badge ${i.status === "Open" ? "open" : "closed"}`} data-testid="issue-item-status">{i.status}</span>
              </div>
              {i.description && <div className="muted">{i.description.slice(0, 80)}</div>}
              <div className="muted">
                担当: <span data-testid="issue-item-assignee">{i.assignee ? i.assignee.name : "未割当"}</span> ／ 更新: {formatJst(i.updatedAt)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.total > 0 && (
        <nav className="row" data-testid="issue-pagination" aria-label="ページ移動" style={{ marginTop: 12 }}>
          <button type="button" className="secondary" data-testid="issue-page-previous" disabled={data.page <= 1} onClick={() => go(data.q, data.page - 1)}>
            前のページ
          </button>
          <span data-testid="issue-page-info">
            {data.page} / {data.totalPages} ページ（全{data.total}件）
          </span>
          <button type="button" className="secondary" data-testid="issue-page-next" disabled={data.page >= data.totalPages} onClick={() => go(data.q, data.page + 1)}>
            次のページ
          </button>
        </nav>
      )}
    </>
  );
}
