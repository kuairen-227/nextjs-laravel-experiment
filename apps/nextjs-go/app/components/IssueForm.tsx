"use client";

import { useState } from "react";
import { ApiError } from "../lib/api";
import { FormError } from "./ui";

export type IssueFormValues = { title: string; description: string; status: "Open" | "Closed"; assigneeId: string };

export function IssueForm({
  initial,
  members,
  onSubmit,
  onCancel,
}: {
  initial: IssueFormValues;
  members: { userId: string; name: string }[];
  onSubmit: (v: IssueFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await onSubmit(v);
    } catch (err) {
      setError(err instanceof ApiError ? err.display : "エラーが発生しました");
    }
  }

  return (
    <form onSubmit={submit} noValidate className="card stack" aria-label="Issue入力">
      <FormError message={error} />
      <div>
        <label htmlFor="issue-title">タイトル</label>
        <input id="issue-title" data-testid="issue-title" type="text" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </div>
      <div>
        <label htmlFor="issue-description">説明</label>
        <textarea id="issue-description" data-testid="issue-description" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
      </div>
      <div>
        <label htmlFor="issue-status">状態</label>
        <select id="issue-status" data-testid="issue-status" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as "Open" | "Closed" })}>
          <option value="Open">Open</option>
          <option value="Closed">Closed</option>
        </select>
      </div>
      <div>
        <label htmlFor="issue-assignee">担当者</label>
        <select id="issue-assignee" data-testid="issue-assignee" value={v.assigneeId} onChange={(e) => setV({ ...v, assigneeId: e.target.value })}>
          <option value="">未割当</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div className="row">
        <button type="submit" className="primary" data-testid="issue-save">保存</button>
        <button type="button" onClick={onCancel}>キャンセル</button>
      </div>
    </form>
  );
}
