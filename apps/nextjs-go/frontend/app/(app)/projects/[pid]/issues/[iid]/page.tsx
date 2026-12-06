"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { DeleteControl } from "@/components/DeleteControl";
import { FormError } from "@/components/FormError";
import { IssueForm } from "@/components/IssueForm";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { api, useApi } from "@/lib/api";
import { formatJst } from "@/lib/format";
import type { Issue, Project } from "@/lib/types";

export default function IssuePage() {
  const { pid, iid } = useParams<{ pid: string; iid: string }>();
  const router = useRouter();
  const project = useApi<Project>(`/api/projects/${pid}`);
  const issue = useApi<Issue>(`/api/projects/${pid}/issues/${iid}`);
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
          initial={{ title: i.title, description: i.description, status: i.status }}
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
    </>
  );
}
