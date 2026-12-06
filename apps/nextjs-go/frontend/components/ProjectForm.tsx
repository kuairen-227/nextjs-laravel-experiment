"use client";

import { useState } from "react";
import { FormError } from "@/components/FormError";
import { ApiError } from "@/lib/api";

/** プロジェクトの作成・編集共通フォーム。 */
export function ProjectForm({
  title,
  initial,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial?: { name: string; description: string };
  onSubmit: (v: { name: string; description: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await onSubmit({ name, description });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else setError("保存できませんでした。");
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} noValidate aria-label={title}>
      <h2>{title}</h2>
      <FormError message={Object.keys(fields).length ? null : error} fields={fields} />
      <div className="field">
        <label htmlFor="project-name">プロジェクト名</label>
        <input id="project-name" data-testid="project-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="project-description">説明（任意）</label>
        <textarea id="project-description" data-testid="project-description" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="row">
        <button type="submit" data-testid="project-save" disabled={busy}>
          保存
        </button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
          キャンセル
        </button>
      </div>
    </form>
  );
}
