"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DeleteControl } from "@/components/DeleteControl";
import { FormError } from "@/components/FormError";
import { IssueForm } from "@/components/IssueForm";
import { IssueLabels } from "@/components/LabelChips";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { api, useApi } from "@/lib/api";
import { formatJst, roleLabel } from "@/lib/format";
import type { IssuePage, Label, Member, Project } from "@/lib/types";

type Filters = { q: string; status: string; assignee: string; unassigned: boolean; label: string };

export default function ProjectPage() {
  const { pid } = useParams<{ pid: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const filters: Filters = {
    q: sp.get("q") ?? "",
    status: sp.get("status") ?? "",
    assignee: sp.get("assignee") ?? "",
    unassigned: sp.get("unassigned") === "1",
    label: sp.get("label") ?? "",
  };
  const q = filters.q;
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);

  const project = useApi<Project>(`/api/projects/${pid}`);
  const members = useApi<Member[]>(`/api/projects/${pid}/members`);
  const labels = useApi<Label[]>(`/api/projects/${pid}/labels`);
  const apiParams = new URLSearchParams({ q: filters.q, page: String(page) });
  if (filters.status) apiParams.set("status", filters.status);
  if (filters.assignee) apiParams.set("assignee", filters.assignee);
  if (filters.unassigned) apiParams.set("unassigned", "1");
  if (filters.label) apiParams.set("label", filters.label);
  const issues = useApi<IssuePage>(`/api/projects/${pid}/issues?${apiParams.toString()}`, { keepPrevious: true });
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Filters | null>(null);
  const filterKey = JSON.stringify(filters);
  useEffect(() => setDraft(null), [filterKey]); // URL側の条件が変わったら入力欄を同期する
  const cur = draft ?? filters;
  const setCur = (patch: Partial<Filters>) => setDraft({ ...cur, ...patch });

  if (project.error?.status === 404) return <NotFound />;
  if (project.error) return <FormError message={project.error.message} />;
  if (!project.data) return <Loading />;
  const p = project.data;
  const isOwner = p.role === "Owner";
  const base = `/projects/${pid}`;

  // 検索条件・ページはURLのクエリに持たせ、ページ移動時も維持する
  const go = (f: Filters, np: number) => {
    const params = new URLSearchParams();
    if (f.q) params.set("q", f.q);
    if (f.status) params.set("status", f.status);
    if (f.unassigned) params.set("unassigned", "1");
    else if (f.assignee) params.set("assignee", f.assignee);
    if (f.label) params.set("label", f.label);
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
          <Link className="button secondary" href={`${base}/labels`} data-testid="label-manage-link">
            ラベル管理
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
        className="card"
        role="search"
        aria-label="Issue検索・絞り込み"
        onSubmit={(e) => {
          e.preventDefault();
          go({ ...cur, q: cur.q.trim() }, 1);
        }}
      >
        <div className="row">
          <label htmlFor="issue-search" className="muted">キーワード</label>
          <input id="issue-search" data-testid="issue-search" type="search" placeholder="タイトル・説明で検索" value={cur.q} onChange={(e) => setCur({ q: e.target.value })} style={{ minWidth: 280 }} />
          <button type="submit" data-testid="issue-search-submit">検索</button>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <label htmlFor="filter-status" className="muted">状態</label>
          <select id="filter-status" data-testid="filter-status" value={cur.status} onChange={(e) => setCur({ status: e.target.value })}>
            <option value="">すべて</option>
            <option value="Open">Open</option>
            <option value="Closed">Closed</option>
          </select>
          <label htmlFor="filter-assignee" className="muted">担当者</label>
          <select id="filter-assignee" data-testid="filter-assignee" value={cur.unassigned ? "" : cur.assignee} disabled={cur.unassigned} onChange={(e) => setCur({ assignee: e.target.value })}>
            <option value="">すべて</option>
            {(members.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <label className="row" style={{ gap: 4 }}>
            <input type="checkbox" data-testid="filter-unassigned" checked={cur.unassigned} onChange={(e) => setCur({ unassigned: e.target.checked, assignee: e.target.checked ? "" : cur.assignee })} />
            担当者なし
          </label>
          <label htmlFor="filter-label" className="muted">ラベル</label>
          <select id="filter-label" data-testid="filter-label" value={cur.label} onChange={(e) => setCur({ label: e.target.value })}>
            <option value="">すべて</option>
            {(labels.data ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button type="submit" data-testid="filter-apply">絞り込む</button>
          <button
            type="button"
            className="secondary"
            data-testid="filter-clear"
            onClick={() => {
              setDraft(null);
              go({ q: "", status: "", assignee: "", unassigned: false, label: "" }, 1);
            }}
          >
            条件をクリア
          </button>
        </div>
      </form>

      {issues.loading && <Loading />}
      {issues.error && <FormError message={issues.error.message} />}
      {data && data.total === 0 && (
        <div className="empty" data-testid="empty-state">
          {data.q || filters.status || filters.assignee || filters.unassigned || filters.label ? (
            <>
              <p>{data.q ? `「${data.q}」に一致する` : "指定した条件に一致する"}Issueはありません。</p>
              <p>条件を変更するか、「条件をクリア」で全件を表示してください。</p>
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
              {i.labels.length > 0 && <IssueLabels labels={i.labels} />}
              <div className="muted">
                担当: <span data-testid="issue-item-assignee">{i.assignee ? i.assignee.name : "未割当"}</span> ／ 更新: {formatJst(i.updatedAt)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.total > 0 && (
        <nav className="row" data-testid="issue-pagination" aria-label="ページ移動" style={{ marginTop: 12 }}>
          <button type="button" className="secondary" data-testid="issue-page-previous" disabled={data.page <= 1} onClick={() => go(filters, data.page - 1)}>
            前のページ
          </button>
          <span data-testid="issue-page-info">
            {data.page} / {data.totalPages} ページ（全{data.total}件）
          </span>
          <button type="button" className="secondary" data-testid="issue-page-next" disabled={data.page >= data.totalPages} onClick={() => go(filters, data.page + 1)}>
            次のページ
          </button>
        </nav>
      )}
    </>
  );
}
