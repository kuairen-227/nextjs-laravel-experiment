import { Head, Link } from '@inertiajs/react'

function NotFound() {
  return (
    <div className="card" data-testid="not-found">
      <Head title="見つかりません" />
      <h1>見つかりません</h1>
      <p>お探しのページは存在しないか、アクセスできません。</p>
      <Link href="/projects" className="btn secondary">プロジェクト一覧へ戻る</Link>
    </div>
  )
}

// Identical for guests, members and non-members so nothing about the target is revealed.
NotFound.layout = (page: React.ReactNode) => (
  <div className="app">
    <header className="nav"><span className="brand">Issue Tracker</span></header>
    <main>{page}</main>
  </div>
)

export default NotFound
