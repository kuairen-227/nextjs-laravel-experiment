"use client";

import Link from "next/link";
import { useState } from "react";
import { FormError } from "@/components/FormError";
import { ProjectForm } from "@/components/ProjectForm";
import { Loading } from "@/components/Loading";
import { api, useApi } from "@/lib/api";
import { formatJst, roleLabel } from "@/lib/format";
import type { Project } from "@/lib/types";

export default function ProjectsPage() {
  const { data, error, loading, reload } = useApi<Project[]>("/api/projects");
  const [creating, setCreating] = useState(false);

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>プロジェクト一覧</h1>
        {!creating && (
          <button type="button" data-testid="project-create" onClick={() => setCreating(true)}>
            プロジェクトを作成
          </button>
        )}
      </div>
      {creating && (
        <ProjectForm
          title="新しいプロジェクト"
          onCancel={() => setCreating(false)}
          onSubmit={async (v) => {
            await api("/api/projects", { method: "POST", body: v });
            setCreating(false);
            await reload();
          }}
        />
      )}
      {loading && <Loading />}
      {error && <FormError message={error.message} />}
      {data && data.length === 0 && (
        <div className="empty" data-testid="empty-state">
          <p>参加しているプロジェクトはまだありません。</p>
          <p>「プロジェクトを作成」から最初のプロジェクトを作りましょう。</p>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className="plain" data-testid="project-list">
          {data.map((p) => (
            <li key={p.id} data-testid="project-item" data-id={p.id}>
              <div className="row">
                <Link href={`/projects/${p.id}`}>
                  <strong>{p.name}</strong>
                </Link>
                <span className="badge" data-testid="project-role">{roleLabel(p.role)}</span>
              </div>
              {p.description && <div className="muted">{p.description}</div>}
              <div className="muted">オーナー: {p.ownerName} ／ 作成: {formatJst(p.createdAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
