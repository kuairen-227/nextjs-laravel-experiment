import { Link } from '@inertiajs/react'

export default function NotFound() {
  return (
    <section data-testid="not-found">
      <h1>見つかりません</h1>
      <p>お探しのページまたはデータは存在しないか、アクセスできません。</p>
      <Link href="/projects">プロジェクト一覧へ戻る</Link>
    </section>
  )
}
