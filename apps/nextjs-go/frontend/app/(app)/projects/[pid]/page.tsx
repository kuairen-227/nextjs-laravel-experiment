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
import { formatJst, roleLabel } from "@/lib/format";
import type { Issue, Project } from "@/lib/types";

export default function ProjectPage() {
  const { pid } = useParams<{ pid: string }>();
  const router = useRouter();
  const project = useApi<Project>(`/api/projects/${pid}`);
  const issues = useApi<Issue[]>(`/api/projects/${pid}/issues`);
  const [creating, setCreating] = useState(false);

  if (project.error?.status === 404) return <NotFound />;
  if (project.error) return <FormError message={project.error.message} />;
  if (!project.data) return <Loading />;
  const p = project.data;
  const isOwner = p.role === "Owner";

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
        {isOwner && (
          <div className="row">
            <Link className="button secondary" href={`/projects/${pid}/edit`} data-testid="project-edit">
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
          </div>
        )}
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
          onCancel={() => setCreating(false)}
          onSubmit={async (v) => {
            await api(`/api/projects/${pid}/issues`, { method: "POST", body: v });
            setCreating(false);
            await issues.reload();
          }}
        />
      )}
      {issues.loading && <Loading />}
      {issues.error && <FormError message={issues.error.message} />}
      {issues.data && issues.data.length === 0 && (
        <div className="empty" data-testid="empty-state">
          <p>このプロジェクトにはまだIssueがありません。</p>
          <p>「Issueを作成」から最初のIssueを追加しましょう。</p>
        </div>
      )}
      {issues.data && issues.data.length > 0 && (
        <ul className="plain" data-testid="issue-list">
          {issues.data.map((i) => (
            <li key={i.id} data-testid="issue-item" data-id={i.id}>
              <div className="row">
                <Link href={`/projects/${pid}/issues/${i.id}`}>
                  <strong>{i.title}</strong>
                </Link>
                <span className={`badge ${i.status === "Open" ? "open" : "closed"}`} data-testid="issue-item-status">{i.status}</span>
              </div>
              {i.description && <div className="muted">{i.description.slice(0, 80)}</div>}
              <div className="muted">更新: {formatJst(i.updatedAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
