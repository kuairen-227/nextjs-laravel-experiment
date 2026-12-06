"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/FormError";
import { LabelChip } from "@/components/LabelChips";
import { Loading } from "@/components/Loading";
import { NotFound } from "@/components/NotFound";
import { api, ApiError, useApi } from "@/lib/api";
import type { Label, Project } from "@/lib/types";

// 全構成共通の固定パレット（バックエンドと同一の値）
const PALETTE: { value: string; name: string }[] = [
  { value: "#d73a4a", name: "赤" },
  { value: "#e99695", name: "ピンク" },
  { value: "#fbca04", name: "黄" },
  { value: "#0e8a16", name: "緑" },
  { value: "#1d76db", name: "青" },
  { value: "#5319e7", name: "紫" },
  { value: "#6a737d", name: "灰" },
  { value: "#c5def5", name: "水色" },
];

export default function LabelsPage() {
  const { pid } = useParams<{ pid: string }>();
  const project = useApi<Project>(`/api/projects/${pid}`);
  const labels = useApi<Label[]>(`/api/projects/${pid}/labels`);
  const [name, setName] = useState("");
  const [color, setColor] = useState(PALETTE[0].value);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);

  if (project.error?.status === 404 || labels.error?.status === 404) return <NotFound />;
  const err = project.error ?? labels.error;
  if (err) return <FormError message={err.message} />;
  if (!project.data || !labels.data) return <Loading />;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api(`/api/projects/${pid}/labels`, { method: "POST", body: { name, color } });
      setName("");
      await labels.reload();
    } catch (e2) {
      if (e2 instanceof ApiError) {
        setError(e2.message);
        setFields(e2.fields);
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setDelError(null);
    try {
      await api(`/api/projects/${pid}/labels/${id}`, { method: "DELETE" });
      await labels.reload();
    } catch (e2) {
      setDelError(e2 instanceof ApiError ? e2.message : "削除できませんでした。");
    }
  }

  return (
    <>
      <p className="muted">
        <Link href="/projects">プロジェクト一覧</Link> / <Link href={`/projects/${pid}`}>{project.data.name}</Link> / ラベル
      </p>
      <h1>ラベル管理</h1>
      <form className="card" onSubmit={create} noValidate aria-label="ラベル作成">
        <h2>ラベルを作成</h2>
        <FormError message={Object.keys(fields).length ? null : error} fields={fields} />
        <div className="field">
          <label htmlFor="label-name">ラベル名</label>
          <input id="label-name" data-testid="label-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="label-color">色</label>
          <select id="label-color" data-testid="label-color" value={color} onChange={(e) => setColor(e.target.value)}>
            {PALETTE.map((c) => (
              <option key={c.value} value={c.value}>
                {c.name}（{c.value}）
              </option>
            ))}
          </select>
        </div>
        <button type="submit" data-testid="label-create" disabled={busy}>
          ラベルを作成
        </button>
      </form>

      <FormError message={delError} />
      {labels.data.length === 0 ? (
        <div className="empty" data-testid="empty-state">
          <p>このプロジェクトにはまだラベルがありません。</p>
          <p>上のフォームからラベルを作成できます。</p>
        </div>
      ) : (
        <ul className="plain" data-testid="label-list">
          {labels.data.map((l) => (
            <li key={l.id} data-testid="label-item" data-id={l.id}>
              <div className="row">
                <LabelChip label={l} />
                <span style={{ flex: 1 }} />
                <button type="button" className="danger" data-testid="label-delete" aria-label={`ラベル「${l.name}」を削除`} onClick={() => remove(l.id)}>
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
