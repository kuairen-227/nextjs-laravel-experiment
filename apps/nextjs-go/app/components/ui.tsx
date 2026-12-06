"use client";

import Link from "next/link";

export function NotFoundView() {
  return (
    <div data-testid="not-found" className="card">
      <h1>見つかりません</h1>
      <p>お探しのページは存在しないか、アクセスできません。</p>
      <Link href="/">プロジェクト一覧へ戻る</Link>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" data-testid="form-error" className="error">
      {message}
    </p>
  );
}

export function Loading() {
  return <p className="muted">読み込み中…</p>;
}
