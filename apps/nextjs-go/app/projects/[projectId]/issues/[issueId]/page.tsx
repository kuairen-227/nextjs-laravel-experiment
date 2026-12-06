"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError } from "../../../../lib/api";
import { fmtJst } from "../../../../lib/format";
import type { Comment, Issue, Label, Member, Project, StatusChange } from "../../../../lib/types";
import { useResource } from "../../../../lib/useResource";
import { IssueForm } from "../../../../components/IssueForm";
import { Protected } from "../../../../components/Session";
import { FormError, LabelChip, Loading, NotFoundView } from "../../../../components/ui";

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
  const { data, notFound, loading, error, reload } = useResource<{ project: Project; issue: Issue; comments: Comment[]; history: StatusChange[] }>(
    `/api/projects/${projectId}/issues/${issueId}`,
  );
  const labelsRes = useResource<{ labels: Label[] }>(`/api/projects/${projectId}/labels`);
  const [labelMsg, setLabelMsg] = useState<string | null>(null);
  const [labelErr, setLabelErr] = useState<string | null>(null);
  const membersRes = useResource<{ members: Member[] }>(`/api/projects/${projectId}/members`);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (notFound) return <NotFoundView />;
  if (loading && !data) return <Loading />;
  if (!data) return <FormError message={error} />;
  const { project, issue, comments, history } = data;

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
          {" ／ "}担当者: {issue.assignee ? issue.assignee.name : "未割当"}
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
      <section aria-label="ラベル" className="card">
        <h2>ラベル</h2>
        <div className="row" style={{ marginBottom: 8 }}>
          {issue.labels.length === 0 && <span className="muted">ラベルは付いていません</span>}
          {issue.labels.map((l) => (
            <LabelChip key={l.id} name={l.name} color={l.color} />
          ))}
        </div>
        <FormError message={labelErr} />
        <LabelPicker
          key={issue.labels.map((l) => l.id).join(",")}
          projectId={projectId}
          issueId={issueId}
          all={labelsRes.data?.labels ?? []}
          initial={issue.labels.map((l) => l.id)}
          onMessage={setLabelMsg}
          onError={setLabelErr}
          onSaved={reload}
        />
        {labelMsg && (
          <p role="status" className="muted">
            {labelMsg}
          </p>
        )}
      </section>
      {editing && (
        <IssueForm
          initial={{ title: issue.title, description: issue.description, status: issue.status, assigneeId: issue.assignee?.id ?? "" }}
          members={membersRes.data?.members ?? []}
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            await api(`/api/projects/${projectId}/issues/${issueId}`, { method: "PATCH", body: v });
            setEditing(false);
            setSaved(true);
            await reload();
          }}
        />
      )}
      <section aria-label="状態履歴">
        <h2>状態履歴</h2>
        <ul className="list" data-testid="status-history">
          {history.length === 0 && <li className="item-body muted">状態の変更履歴はありません。</li>}
          {history.map((h) => (
            <li key={h.id} data-testid="status-history-item" data-id={h.id}>
              <div className="item-body">
                <strong>
                  {h.from} → {h.to}
                </strong>{" "}
                <span className="muted">
                  {h.changedBy.name} ／ {fmtJst(h.changedAt)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <Comments projectId={projectId} issueId={issueId} comments={comments} onChanged={reload} />
    </div>
  );
}

function Comments({ projectId, issueId, comments, onChanged }: { projectId: string; issueId: string; comments: Comment[]; onChanged: () => Promise<void> }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api(`/api/projects/${projectId}/issues/${issueId}/comments`, { method: "POST", body: { body } });
      setBody("");
      await onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }
  return (
    <section aria-label="コメント">
      <h2>コメント</h2>
      <ul className="list" data-testid="comment-list">
        {comments.length === 0 && <li className="item-body muted">コメントはまだありません。</li>}
        {comments.map((c) => (
          <li key={c.id} data-testid="comment-item" data-id={c.id}>
            <div className="item-body">
              <div className="muted">
                {c.author.name} ／ {fmtJst(c.createdAt)}
              </div>
              <div className="pre">{c.body}</div>
            </div>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} noValidate className="card stack" aria-label="コメント投稿">
        <FormError message={error} />
        <div>
          <label htmlFor="comment-body">コメント</label>
          <textarea id="comment-body" data-testid="comment-body" value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <button type="submit" className="primary" data-testid="comment-submit">
          コメントを投稿
        </button>
      </form>
    </section>
  );
}

/** ラベル付与の操作部品。選択は即時に画面へ反映し、サーバー保存に失敗したら元に戻す。 */
function LabelPicker({
  projectId,
  issueId,
  all,
  initial,
  onMessage,
  onError,
  onSaved,
}: {
  projectId: string;
  issueId: string;
  all: Label[];
  initial: string[];
  onMessage: (m: string | null) => void;
  onError: (m: string | null) => void;
  onSaved: () => Promise<void>;
}) {
  const [checked, setChecked] = useState<Set<string>>(new Set(initial));

  async function toggle(l: Label, on: boolean) {
    const prev = checked;
    const next = new Set(prev);
    if (on) next.add(l.id);
    else next.delete(l.id);
    setChecked(next);
    onError(null);
    try {
      await api(`/api/projects/${projectId}/issues/${issueId}/labels`, { method: "PUT", body: { labelIds: [...next] } });
      onMessage(on ? `ラベル「${l.name}」を付与しました` : `ラベル「${l.name}」を解除しました`);
      await onSaved();
    } catch (err) {
      setChecked(prev);
      onError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <div role="group" aria-label="ラベルを付与" data-testid="issue-labels" className="row">
      {all.map((l) => (
        <label key={l.id} style={{ fontWeight: 400 }}>
          <input type="checkbox" checked={checked.has(l.id)} onChange={(e) => void toggle(l, e.target.checked)} /> {l.name}
        </label>
      ))}
      {all.length === 0 && (
        <span className="muted">
          ラベルがありません。<Link href={`/projects/${projectId}/labels`}>ラベル管理</Link>で作成できます。
        </span>
      )}
    </div>
  );
}
