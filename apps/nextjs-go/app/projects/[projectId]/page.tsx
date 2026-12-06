"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError } from "../../lib/api";
import { fmtJst, roleLabel } from "../../lib/format";
import type { Issue, Project } from "../../lib/types";
import { useResource } from "../../lib/useResource";
import { Protected } from "../../components/Session";
import { FormError, Loading, NotFoundView } from "../../components/ui";

type Data = { project: Project; issues: Issue[] };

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
  const { data, notFound, loading, error, reload } = useResource<Data>(`/api/projects/${projectId}/issues`);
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
      <div data-testid="issue-list">
        {issues.length === 0 ? (
          <div data-testid="empty-state" className="card">
            <p>Issueはまだありません。</p>
            <p>「Issueを作成」から最初のIssueを作成してください。</p>
          </div>
        ) : (
          <ul className="list">
            {issues.map((i) => (
              <li key={i.id} data-testid="issue-item" data-id={i.id}>
                <Link className="item" href={`/projects/${project.id}/issues/${i.id}`}>
                  <strong>{i.title}</strong>
                  <span className={`badge ${i.status === "Open" ? "open" : "closed"}`}>{i.status}</span>
                  <div className="muted">更新: {fmtJst(i.updatedAt)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
