"use client";

import { useState } from "react";
import { FormError } from "@/components/FormError";
import { ApiError } from "@/lib/api";
import type { Member } from "@/lib/types";

export type IssueFormValue = { title: string; description: string; status: "Open" | "Closed"; assigneeId: string | null };

/** Issueの作成・編集共通フォーム。 */
export function IssueForm({
  title,
  initial,
  members,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial?: IssueFormValue;
  members: Member[];
  onSubmit: (v: IssueFormValue) => Promise<void>;
  onCancel: () => void;
}) {
  const [t, setT] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [status, setStatus] = useState<"Open" | "Closed">(initial?.status ?? "Open");
  const [assigneeId, setAssigneeId] = useState<string>(initial?.assigneeId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await onSubmit({ title: t, description, status, assigneeId: assigneeId || null });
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
        <label htmlFor="issue-title">タイトル</label>
        <input id="issue-title" data-testid="issue-title" value={t} onChange={(e) => setT(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="issue-description">説明（任意）</label>
        <textarea id="issue-description" data-testid="issue-description" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="issue-status">状態</label>
        <select id="issue-status" data-testid="issue-status" value={status} onChange={(e) => setStatus(e.target.value as "Open" | "Closed")}>
          <option value="Open">Open</option>
          <option value="Closed">Closed</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="issue-assignee">担当者</label>
        <select id="issue-assignee" data-testid="issue-assignee" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
          <option value="">未割当</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div className="row">
        <button type="submit" data-testid="issue-save" disabled={busy}>
          保存
        </button>
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
          キャンセル
        </button>
      </div>
    </form>
  );
}
