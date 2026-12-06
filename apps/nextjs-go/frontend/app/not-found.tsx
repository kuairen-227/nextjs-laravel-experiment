import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main>
      <div className="card" data-testid="not-found" role="alert">
        <h1>見つかりません</h1>
        <p>お探しのページは見つかりませんでした。</p>
        <Link href="/projects">プロジェクト一覧へ戻る</Link>
      </div>
    </main>
  );
}
