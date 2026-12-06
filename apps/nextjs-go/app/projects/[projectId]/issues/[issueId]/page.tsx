"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError } from "../../../../lib/api";
import { fmtJst } from "../../../../lib/format";
import type { Issue, Project } from "../../../../lib/types";
import { useResource } from "../../../../lib/useResource";
import { IssueForm } from "../../../../components/IssueForm";
import { Protected } from "../../../../components/Session";
import { FormError, Loading, NotFoundView } from "../../../../components/ui";

export default function IssuePage() {
  return (
    <Protected>
      <IssueView />
    </Protected>
  );
}

function IssueView() {
  const { projectId, issueId } = useParams<{ projectId: string; issueId: string }>();
  const router = useRouter();
  const { data, notFound, loading, error, reload } = useResource<{ project: Project; issue: Issue }>(
    `/api/projects/${projectId}/issues/${issueId}`,
  );
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (notFound) return <NotFoundView />;
  if (loading && !data) return <Loading />;
  if (!data) return <FormError message={error} />;
  const { project, issue } = data;

  async function remove() {
    try {
      await api(`/api/projects/${projectId}/issues/${issueId}`, { method: "DELETE" });
      router.replace(`/projects/${projectId}`);
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <div>
      <p>
        <Link href={`/projects/${project.id}`}>← {project.name}</Link>
      </p>
      <div data-testid="issue-detail" data-id={issue.id} className="card">
        <h1>{issue.title}</h1>
        <p>
          状態: <span className={`badge ${issue.status === "Open" ? "open" : "closed"}`}>{issue.status}</span>
        </p>
        <p className="pre">{issue.description}</p>
        <p className="muted">
          作成者: {issue.author.name} ／ 作成: {fmtJst(issue.createdAt)} ／ 更新: {fmtJst(issue.updatedAt)}
        </p>
        {saved && !editing && (
          <p role="status" className="success">
            保存しました
          </p>
        )}
        {!editing && !confirmDelete && (
          <div className="row">
            <button type="button" data-testid="issue-edit" onClick={() => { setSaved(false); setEditing(true); }}>
              編集
            </button>
            <button type="button" className="danger" data-testid="issue-delete" onClick={() => { setConfirmDelete(true); setDeleteError(null); }}>
              削除
            </button>
          </div>
        )}
        {confirmDelete && (
          <div role="alertdialog" aria-label="Issue削除の確認" className="stack">
            <p>このIssueを削除します。元に戻せません。よろしいですか？</p>
            <FormError message={deleteError} />
            <div className="row">
              <button type="button" className="danger" data-testid="issue-delete-confirm" onClick={() => void remove()}>削除する</button>
              <button type="button" data-testid="issue-delete-cancel" onClick={() => setConfirmDelete(false)}>キャンセル</button>
            </div>
          </div>
        )}
      </div>
      {editing && (
        <IssueForm
          initial={{ title: issue.title, description: issue.description, status: issue.status }}
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await api(`/api/projects/${projectId}/issues/${issueId}`, { method: "PATCH", body: v });
            setEditing(false);
            setSaved(true);
            await reload();
          }}
        />
      )}
    </div>
  );
}
