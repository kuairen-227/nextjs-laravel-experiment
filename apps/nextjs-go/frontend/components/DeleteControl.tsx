"use client";

import { useState } from "react";
import { FormError } from "@/components/FormError";

/** 削除ボタン + インライン確認（確定／取消）。testidPrefix: "project" | "issue" */
export function DeleteControl({
  prefix,
  label,
  message,
  onDelete,
}: {
  prefix: "project" | "issue";
  label: string;
  message: string;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "削除できませんでした。");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="danger" data-testid={`${prefix}-delete`} onClick={() => setConfirming(true)} disabled={confirming}>
        {label}
      </button>
      {confirming && (
        <div className="confirm" role="alertdialog" aria-label="削除の確認">
          <p>{message}</p>
          <FormError message={error} />
          <div className="row">
            <button type="button" className="danger" data-testid={`${prefix}-delete-confirm`} onClick={run} disabled={busy}>
              削除する
            </button>
            <button type="button" className="secondary" data-testid={`${prefix}-delete-cancel`} onClick={() => setConfirming(false)} disabled={busy}>
              キャンセル
            </button>
          </div>
        </div>
      )}
    </>
  );
}
