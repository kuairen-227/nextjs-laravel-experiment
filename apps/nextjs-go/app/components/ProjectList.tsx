"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "../lib/api";
import { roleLabel } from "../lib/format";
import type { Project } from "../lib/types";
import { useResource } from "../lib/useResource";
import { FormError, Loading } from "./ui";

export function ProjectList() {
  const { data, loading, error } = useResource<{ projects: Project[] }>("/api/projects");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const router = useRouter();

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      const r = await api<{ project: Project }>("/api/projects", { method: "POST", body: { name, description } });
      router.push(`/projects/${r.project.id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>プロジェクト</h1>
        {!creating && (
          <button type="button" className="primary" data-testid="project-create" onClick={() => setCreating(true)}>
            プロジェクトを作成
          </button>
        )}
      </div>
      {creating && (
        <form onSubmit={create} noValidate className="card stack" aria-label="プロジェクト作成">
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
            <button type="submit" className="primary" data-testid="project-save">
              保存
            </button>
            <button type="button" onClick={() => { setCreating(false); setFormError(null); }}>
              キャンセル
            </button>
          </div>
        </form>
      )}
      {loading && <Loading />}
      {error && <FormError message={error} />}
      {data && (
        <div data-testid="project-list">
          {data.projects.length === 0 ? (
            <div data-testid="empty-state" className="card">
              <p>参加しているプロジェクトはまだありません。</p>
              <p>「プロジェクトを作成」からプロジェクトを作成してください。</p>
            </div>
          ) : (
            <ul className="list">
              {data.projects.map((p) => (
                <li key={p.id} data-testid="project-item" data-id={p.id}>
                  <Link className="item" href={`/projects/${p.id}`}>
                    <strong>{p.name}</strong>
                    <span className="badge">{roleLabel(p.role)}</span>
                    {p.description && <div className="muted">{p.description}</div>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
