"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, ApiError } from "../../../lib/api";
import { LABEL_COLORS, type Label, type Project } from "../../../lib/types";
import { useResource } from "../../../lib/useResource";
import { Protected } from "../../../components/Session";
import { FormError, LabelChip, Loading, NotFoundView } from "../../../components/ui";

export default function LabelsPage() {
  return (
    <Protected>
      <LabelsView />
    </Protected>
  );
}

function LabelsView() {
  const { projectId } = useParams<{ projectId: string }>();
  const { data, notFound, loading, setData } = useResource<{ project: Project; labels: Label[] }>(`/api/projects/${projectId}/labels`);
  const [name, setName] = useState("");
  const [color, setColor] = useState(LABEL_COLORS[0].value);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (notFound) return <NotFoundView />;
  if (loading || !data) return <Loading />;
  const { project, labels } = data;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const r = await api<{ labels: Label[] }>(`/api/projects/${projectId}/labels`, { method: "POST", body: { name, color } });
      setData({ project, labels: r.labels });
      setName("");
      setMessage("ラベルを作成しました");
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  async function remove(id: string) {
    setError(null);
    setMessage(null);
    try {
      const r = await api<{ labels: Label[] }>(`/api/projects/${projectId}/labels/${id}`, { method: "DELETE" });
      setData({ project, labels: r.labels });
      setMessage("ラベルを削除しました");
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <div>
      <p>
        <Link href={`/projects/${projectId}`}>← {project.name}</Link>
      </p>
      <h1>ラベル管理</h1>
      <form onSubmit={create} noValidate className="card stack" aria-label="ラベル作成">
        <FormError message={error} />
        <div className="grid2">
          <div>
            <label htmlFor="label-name">ラベル名</label>
            <input id="label-name" data-testid="label-name" type="text" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="label-color">色</label>
            <select id="label-color" data-testid="label-color" value={color} onChange={(e) => setColor(e.target.value)}>
              {LABEL_COLORS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button type="submit" className="primary" data-testid="label-create">
          ラベルを作成
        </button>
      </form>
      {message && (
        <p role="status" className="success">
          {message}
        </p>
      )}
      <ul className="list" data-testid="label-list">
        {labels.length === 0 && <li className="item-body muted">ラベルはまだありません。上のフォームから作成してください。</li>}
        {labels.map((l) => (
          <li key={l.id} data-testid="label-item" data-id={l.id}>
            <div className="item-body row" style={{ justifyContent: "space-between" }}>
              <LabelChip name={l.name} color={l.color} />
              <button type="button" data-testid="label-delete" aria-label={`ラベル「${l.name}」を削除`} onClick={() => void remove(l.id)}>
                削除
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
