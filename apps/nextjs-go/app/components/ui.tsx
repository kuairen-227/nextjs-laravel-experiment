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

export function LabelChip({ name, color }: { name: string; color: string }) {
  // 背景色の明暗で文字色を切り替える
  const n = parseInt(color.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return (
    <span className="chip" style={{ background: color, color: lum > 0.6 ? "#1f2328" : "#fff" }}>
      {name}
    </span>
  );
}
