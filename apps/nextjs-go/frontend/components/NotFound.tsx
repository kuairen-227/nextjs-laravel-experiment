import Link from "next/link";

export function NotFound() {
  return (
    <div className="card" data-testid="not-found" role="alert">
      <h1>見つかりません</h1>
      <p>お探しのページまたはデータは見つかりませんでした。</p>
      <Link href="/projects">プロジェクト一覧へ戻る</Link>
    </div>
  );
}
