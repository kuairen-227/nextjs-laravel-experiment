"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "../../lib/api";
import { fmtJst, roleLabel } from "../../lib/format";
import type { Issue, Label, Member, Project } from "../../lib/types";
import { useResource } from "../../lib/useResource";
import { Protected } from "../../components/Session";
import { FormError, LabelChip, Loading, NotFoundView } from "../../components/ui";

type Data = { project: Project; issues: Issue[]; page: number; totalPages: number; total: number };

export default function ProjectPage() {
  return (
    <Protected>
      <ProjectView />
    </Protected>
  );
}

function ProjectView() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  const fStatus = sp.get("status") ?? "";
  const fAssignee = sp.get("assignee") ?? "";
  const fUnassigned = sp.get("unassigned") === "1";
  const fLabel = sp.get("label") ?? "";
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (fStatus) query.set("status", fStatus);
  if (fAssignee) query.set("assignee", fAssignee);
  if (fUnassigned) query.set("unassigned", "1");
  if (fLabel) query.set("label", fLabel);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  const { data, notFound, loading, error, reload } = useResource<Data>(`/api/projects/${projectId}/issues${qs ? `?${qs}` : ""}`);
  const membersRes = useResource<{ members: Member[] }>(`/api/projects/${projectId}/members`);
  const labelsRes = useResource<{ labels: Label[] }>(`/api/projects/${projectId}/labels`);
  const [filterOpen, setFilterOpen] = useState(false);
  const [fd, setFd] = useState({ q: "", status: "", assignee: "", unassigned: false, label: "" });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState(q);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (notFound) return <NotFoundView />;
  if (loading && !data) return <Loading />;
  if (!data) return <FormError message={error} />;
  const { project, issues } = data;
  // 現在の検索条件（URL）を保ったまま、一部だけ変えて遷移する
  const go = (nextQ: string, nextPage: number, over: Partial<{ status: string; assignee: string; unassigned: boolean; label: string }> = {}) => {
    const f = { status: fStatus, assignee: fAssignee, unassigned: fUnassigned, label: fLabel, ...over };
    const u = new URLSearchParams();
    if (nextQ) u.set("q", nextQ);
    if (f.status) u.set("status", f.status);
    if (f.assignee) u.set("assignee", f.assignee);
    if (f.unassigned) u.set("unassigned", "1");
    if (f.label) u.set("label", f.label);
    if (nextPage > 1) u.set("page", String(nextPage));
    const t = u.toString();
    router.push(`/projects/${project.id}${t ? `?${t}` : ""}`);
  };
  const filtering = !!(q || fStatus || fAssignee || fUnassigned || fLabel);
  const isOwner = project.role === "owner";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      await api(`/api/projects/${project.id}`, { method: "PATCH", body: { name, description } });
      setEditing(false);
      setSaved(true);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  async function remove() {
    setFormError(null);
    try {
      await api(`/api/projects/${project.id}`, { method: "DELETE" });
      router.replace("/");
    } catch (err) {
      setFormError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <div data-testid="project-detail" data-id={project.id}>
      <div className="card">
        <h1>{project.name}</h1>
        {project.description && <p className="pre">{project.description}</p>}
        <p className="muted">
          オーナー: {project.ownerName}（あなたの役割: {roleLabel(project.role)}）
        </p>
        {saved && !editing && (
          <p role="status" className="success">
            プロジェクトを更新しました
          </p>
        )}
        <div className="row" style={{ marginBottom: 8 }}>
          <Link className="btn" data-testid="label-management-open" href={`/projects/${project.id}/labels`}>
            ラベル管理
          </Link>
          {isOwner && (
            <Link className="btn" data-testid="project-members-open" href={`/projects/${project.id}/members`}>
              メンバー管理
            </Link>
          )}
          {!isOwner && (
            <Link className="btn" href={`/projects/${project.id}/members`}>
              メンバー一覧
            </Link>
          )}
        </div>
        {isOwner && !editing && !confirmDelete && (
          <div className="row">
            <button type="button" data-testid="project-edit" onClick={() => { setName(project.name); setDescription(project.description); setSaved(false); setEditing(true); }}>
              プロジェクトを編集
            </button>
            <button type="button" className="danger" data-testid="project-delete" onClick={() => { setConfirmDelete(true); setFormError(null); }}>
              プロジェクトを削除
            </button>
          </div>
        )}
        {editing && (
          <form onSubmit={save} noValidate className="stack" aria-label="プロジェクト編集">
            <FormError message={formError} />
            <div>
              <label htmlFor="project-name">プロジェクト名</label>
              <input id="project-name" data-testid="project-name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="project-description">説明</label>
              <textarea id="project-description" data-testid="project-description" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="row">
              <button type="submit" className="primary" data-testid="project-save">保存</button>
              <button type="button" onClick={() => { setEditing(false); setFormError(null); }}>キャンセル</button>
            </div>
          </form>
        )}
        {confirmDelete && (
          <div role="alertdialog" aria-label="プロジェクト削除の確認" className="stack">
            <p>「{project.name}」を削除します。Issueなどの関連データもすべて削除され、元に戻せません。よろしいですか？</p>
            <FormError message={formError} />
            <div className="row">
              <button type="button" className="danger" data-testid="project-delete-confirm" onClick={() => void remove()}>削除する</button>
              <button type="button" data-testid="project-delete-cancel" onClick={() => setConfirmDelete(false)}>キャンセル</button>
            </div>
          </div>
        )}
      </div>

      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Issue</h2>
        <Link className="btn primary" data-testid="issue-create" href={`/projects/${project.id}/issues/new`}>
          Issueを作成
        </Link>
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        {!searchOpen && (
          <button type="button" data-testid="issue-search-open" onClick={() => { setSearchText(q); setSearchOpen(true); }}>
            検索
          </button>
        )}
      </div>
      {searchOpen && (
        <form
          className="card row"
          role="search"
          aria-label="Issue検索"
          onSubmit={(e) => { e.preventDefault(); go(searchText.trim(), 1); }}
        >
          <label htmlFor="issue-search" className="muted" style={{ margin: 0 }}>
            検索語
          </label>
          <input id="issue-search" data-testid="issue-search" type="text" style={{ width: 280 }} value={searchText} onChange={(e) => setSearchText(e.target.value)} />
          <button type="submit" className="primary" data-testid="issue-search-submit">
            検索する
          </button>
        </form>
      )}
      <div className="row" style={{ marginBottom: 8 }}>
        {!filterOpen && (
          <button
            type="button"
            data-testid="filter-open"
            onClick={() => { setFd({ q, status: fStatus, assignee: fAssignee, unassigned: fUnassigned, label: fLabel }); setFilterOpen(true); }}
          >
            絞り込み
          </button>
        )}
      </div>
      {filterOpen && (
        <form
          className="card stack"
          aria-label="Issue絞り込み"
          onSubmit={(e) => {
            e.preventDefault();
            go(fd.q.trim(), 1, { status: fd.status, assignee: fd.unassigned ? "" : fd.assignee, unassigned: fd.unassigned, label: fd.label });
          }}
        >
          <div className="grid2">
            <div>
              <label htmlFor="filter-keyword">キーワード</label>
              <input id="filter-keyword" data-testid="filter-keyword" type="text" value={fd.q} onChange={(e) => setFd({ ...fd, q: e.target.value })} />
            </div>
            <div>
              <label htmlFor="filter-status">状態</label>
              <select id="filter-status" data-testid="filter-status" value={fd.status} onChange={(e) => setFd({ ...fd, status: e.target.value })}>
                <option value="">すべて</option>
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
              </select>
            </div>
            <div>
              <label htmlFor="filter-assignee">担当者</label>
              <select id="filter-assignee" data-testid="filter-assignee" value={fd.assignee} disabled={fd.unassigned} onChange={(e) => setFd({ ...fd, assignee: e.target.value })}>
                <option value="">指定なし</option>
                {(membersRes.data?.members ?? []).map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="filter-label">ラベル</label>
              <select id="filter-label" data-testid="filter-label" value={fd.label} onChange={(e) => setFd({ ...fd, label: e.target.value })}>
                <option value="">指定なし</option>
                {(labelsRes.data?.labels ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label style={{ fontWeight: 400 }}>
            <input
              type="checkbox"
              data-testid="filter-unassigned"
              checked={fd.unassigned}
              onChange={(e) => setFd({ ...fd, unassigned: e.target.checked, assignee: e.target.checked ? "" : fd.assignee })}
            />{" "}
            担当者なし
          </label>
          <div className="row">
            <button type="submit" className="primary" data-testid="filter-apply">
              絞り込む
            </button>
            <button
              type="button"
              data-testid="filter-clear"
              onClick={() => { setFd({ q: "", status: "", assignee: "", unassigned: false, label: "" }); router.push(`/projects/${project.id}`); }}
            >
              条件をクリア
            </button>
          </div>
        </form>
      )}
      {filtering && <p className="muted">条件に一致するIssue: {data.total}件</p>}
      <div data-testid="issue-list">
        {issues.length === 0 ? (
          <div data-testid="empty-state" className="card">
            {filtering ? (
              <p>条件に一致するIssueはありません。検索語や絞り込み条件を変更してください。</p>
            ) : (
              <>
                <p>Issueはまだありません。</p>
                <p>「Issueを作成」から最初のIssueを作成してください。</p>
              </>
            )}
          </div>
        ) : (
          <ul className="list">
            {issues.map((i) => (
              <li key={i.id} data-testid="issue-item" data-id={i.id}>
                <Link className="item" href={`/projects/${project.id}/issues/${i.id}`}>
                  <strong>{i.title}</strong>
                  <span className={`badge ${i.status === "Open" ? "open" : "closed"}`}>{i.status}</span>
                  {i.labels.map((l) => (
                    <LabelChip key={l.id} name={l.name} color={l.color} />
                  ))}
                  <div className="muted">
                    担当者: {i.assignee ? i.assignee.name : "未割当"} ／ 更新: {fmtJst(i.updatedAt)}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      {data.total > 0 && (
        <nav data-testid="issue-pagination" aria-label="ページ移動" className="row" style={{ justifyContent: "center" }}>
          <button type="button" data-testid="issue-page-previous" disabled={data.page <= 1} onClick={() => go(q, data.page - 1)}>
            前のページ
          </button>
          <span>
            {data.page} / {data.totalPages} ページ（全{data.total}件）
          </span>
          <button type="button" data-testid="issue-page-next" disabled={data.page >= data.totalPages} onClick={() => go(q, data.page + 1)}>
            次のページ
          </button>
        </nav>
      )}
    </div>
  );
}
