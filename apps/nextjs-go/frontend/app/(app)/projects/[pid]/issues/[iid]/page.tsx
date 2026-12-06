"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { DeleteControl } from "@/components/DeleteControl";
import { FormError } from "@/components/FormError";
import { IssueForm } from "@/components/IssueForm";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { api, ApiError, useApi } from "@/lib/api";
import { formatJst } from "@/lib/format";
import type { Comment, Issue, Member, Project } from "@/lib/types";

export default function IssuePage() {
  const { pid, iid } = useParams<{ pid: string; iid: string }>();
  const router = useRouter();
  const project = useApi<Project>(`/api/projects/${pid}`);
  const members = useApi<Member[]>(`/api/projects/${pid}/members`);
  const issue = useApi<Issue>(`/api/projects/${pid}/issues/${iid}`);
  const comments = useApi<Comment[]>(`/api/projects/${pid}/issues/${iid}/comments`);
  const [editing, setEditing] = useState(false);

  if (project.error?.status === 404 || issue.error?.status === 404) return <NotFound />;
  const err = project.error ?? issue.error;
  if (err) return <FormError message={err.message} />;
  if (!project.data || !issue.data) return <Loading />;
  const i = issue.data;

  return (
    <>
      <p className="muted">
        <Link href="/projects">プロジェクト一覧</Link> / <Link href={`/projects/${pid}`}>{project.data.name}</Link> / Issue
      </p>
      {editing ? (
        <IssueForm
          title="Issueを編集"
          members={members.data ?? []}
          initial={{ title: i.title, description: i.description, status: i.status, assigneeId: i.assignee?.id ?? null }}
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await api(`/api/projects/${pid}/issues/${iid}`, { method: "PUT", body: v });
            setEditing(false);
            await issue.reload();
          }}
        />
      ) : (
        <div className="card">
          <h1 data-testid="issue-title-view">{i.title}</h1>
          <p>
            状態: <span className={`badge ${i.status === "Open" ? "open" : "closed"}`} data-testid="issue-status-view">{i.status}</span>
            {" ／ "}担当者: <span data-testid="issue-assignee-view">{i.assignee ? i.assignee.name : "未割当"}</span>
          </p>
          {i.description ? <pre className="desc" data-testid="issue-description-view">{i.description}</pre> : <p className="muted">説明はありません。</p>}
          <p className="muted">
            作成者: <span data-testid="issue-creator">{i.createdBy.name}{i.createdBy.former ? "（元メンバー）" : ""}</span> ／ 作成: {formatJst(i.createdAt)} ／ 更新:{" "}
            <span data-testid="issue-updated-at">{formatJst(i.updatedAt)}</span>
          </p>
          <div className="row">
            <button type="button" className="secondary" data-testid="issue-edit" onClick={() => setEditing(true)}>
              編集
            </button>
            <DeleteControl
              prefix="issue"
              label="Issueを削除"
              message="このIssueを削除します。よろしいですか？"
              onDelete={async () => {
                await api(`/api/projects/${pid}/issues/${iid}`, { method: "DELETE" });
                router.replace(`/projects/${pid}`);
              }}
            />
          </div>
        </div>
      )}

      <section aria-labelledby="comments-heading">
        <h2 id="comments-heading">コメント</h2>
        {comments.error && <FormError message={comments.error.message} />}
        {comments.data && comments.data.length === 0 && (
          <div className="empty" data-testid="empty-state">
            <p>まだコメントはありません。下のフォームから最初のコメントを投稿できます。</p>
          </div>
        )}
        {comments.data && comments.data.length > 0 && (
          <ul className="plain" data-testid="comment-list">
            {comments.data.map((c) => (
              <li key={c.id} data-testid="comment-item" data-id={c.id}>
                <div className="muted">
                  <strong data-testid="comment-author">{c.author.name}{c.author.former ? "（元メンバー）" : ""}</strong> ／ {formatJst(c.createdAt)}
                </div>
                <pre className="desc" data-testid="comment-text">{c.body}</pre>
              </li>
            ))}
          </ul>
        )}
        <CommentForm
          onSubmit={async (body) => {
            await api(`/api/projects/${pid}/issues/${iid}/comments`, { method: "POST", body: { body } });
            await comments.reload();
          }}
        />
      </section>
    </>
  );
}

function CommentForm({ onSubmit }: { onSubmit: (body: string) => Promise<void> }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await onSubmit(body);
      setBody("");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else setError("投稿できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} noValidate aria-label="コメント投稿" style={{ marginTop: 12 }}>
      <FormError message={Object.keys(fields).length ? null : error} fields={fields} />
      <div className="field">
        <label htmlFor="comment-body">コメント</label>
        <textarea id="comment-body" data-testid="comment-body" value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <button type="submit" data-testid="comment-submit" disabled={busy}>
        コメントを投稿
      </button>
    </form>
  );
}
