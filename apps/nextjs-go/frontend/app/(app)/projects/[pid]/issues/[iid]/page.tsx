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
import { LabelChip } from "@/components/LabelChips";
import type { Comment, Issue, Label, Member, Project, StatusHistory } from "@/lib/types";

export default function IssuePage() {
  const { pid, iid } = useParams<{ pid: string; iid: string }>();
  const router = useRouter();
  const project = useApi<Project>(`/api/projects/${pid}`);
  const members = useApi<Member[]>(`/api/projects/${pid}/members`);
  const issue = useApi<Issue>(`/api/projects/${pid}/issues/${iid}`);
  const comments = useApi<Comment[]>(`/api/projects/${pid}/issues/${iid}/comments`);
  const labels = useApi<Label[]>(`/api/projects/${pid}/labels`);
  const history = useApi<StatusHistory[]>(`/api/projects/${pid}/issues/${iid}/status-history`);
  const [editing, setEditing] = useState(false);
  const [labelChoice, setLabelChoice] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);

  if (project.error?.status === 404 || issue.error?.status === 404) return <NotFound />;
  const err = project.error ?? issue.error;
  if (err) return <FormError message={err.message} />;
  if (!project.data || !issue.data) return <Loading />;
  const i = issue.data;
  const attachedIds = new Set(i.labels.map((l) => l.id));
  const available = (labels.data ?? []).filter((l) => !attachedIds.has(l.id));

  async function attach() {
    if (!labelChoice) return;
    setLabelError(null);
    try {
      await api(`/api/projects/${pid}/issues/${iid}/labels`, { method: "POST", body: { labelId: labelChoice } });
      setLabelChoice("");
      await issue.reload();
    } catch (e) {
      setLabelError(e instanceof ApiError ? e.message : "付与できませんでした。");
    }
  }

  async function detach(lid: string) {
    setLabelError(null);
    try {
      await api(`/api/projects/${pid}/issues/${iid}/labels/${lid}`, { method: "DELETE" });
      await issue.reload();
    } catch (e) {
      setLabelError(e instanceof ApiError ? e.message : "解除できませんでした。");
    }
  }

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
            await Promise.all([issue.reload(), history.reload()]);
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

      <section aria-labelledby="labels-heading" className="card">
        <h2 id="labels-heading" style={{ marginTop: 0 }}>ラベル</h2>
        <FormError message={labelError} />
        <div className="row" style={{ marginBottom: 8 }}>
          <span data-testid="issue-labels" className="row" style={{ display: "inline-flex", gap: 4 }}>
            {i.labels.map((l) => (
              <span key={l.id} className="row" style={{ gap: 2 }}>
                <LabelChip label={l} />
                <button type="button" className="secondary" data-testid="issue-label-remove" aria-label={`ラベル「${l.name}」を解除`} onClick={() => detach(l.id)} style={{ padding: "0 6px" }}>
                  ×
                </button>
              </span>
            ))}
          </span>
          {i.labels.length === 0 && <span className="muted">ラベルは付いていません。</span>}
        </div>
        <div className="row">
          <label htmlFor="issue-label-select" className="muted">ラベルを付与</label>
          <select id="issue-label-select" data-testid="issue-label-select" value={labelChoice} onChange={(e) => setLabelChoice(e.target.value)}>
            <option value="">選択してください</option>
            {available.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <button type="button" data-testid="issue-label-add" onClick={attach} disabled={!labelChoice}>
            付与
          </button>
          <Link href={`/projects/${pid}/labels`}>ラベル管理</Link>
        </div>
      </section>

      <section aria-labelledby="history-heading">
        <h2 id="history-heading">状態変更履歴</h2>
        <div data-testid="status-history" className="card">
          {history.data && history.data.length === 0 && <p className="muted">状態の変更履歴はありません。</p>}
          {history.data && history.data.length > 0 && (
            <ul className="plain history">
              {history.data.map((h) => (
                <li key={h.id} data-testid="status-history-item" data-id={h.id} style={{ border: "none", borderRadius: 0, background: "transparent", padding: "4px 0" }}>
                  <span data-testid="status-history-change">{h.from} → {h.to}</span> ／ 変更者: {h.changedBy.name}{h.changedBy.former ? "（元メンバー）" : ""} ／ {formatJst(h.changedAt)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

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
