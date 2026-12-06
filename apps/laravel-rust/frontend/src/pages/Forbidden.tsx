import { Link } from '@inertiajs/react'

export default function Forbidden() {
  return (
    <section data-testid="forbidden">
      <h1>権限がありません</h1>
      <p>この操作を行う権限がありません（プロジェクトのオーナーのみ実行できます）。</p>
      <Link href="/projects">プロジェクト一覧へ戻る</Link>
    </section>
  )
}
