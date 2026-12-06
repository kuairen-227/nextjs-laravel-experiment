"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main>
      <div className="card" role="alert">
        <h1>エラーが発生しました</h1>
        <p>問題が発生しました。時間をおいて再度お試しください。</p>
        <button type="button" onClick={reset}>再読み込み</button>
      </div>
    </main>
  );
}
