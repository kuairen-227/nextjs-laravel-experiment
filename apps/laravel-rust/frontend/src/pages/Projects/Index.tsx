import { Link } from '@inertiajs/react'
import { roleLabel } from '../../types'

type Row = { id: string; name: string; description: string | null; role: string; owner_name: string }

export default function Index({ projects }: { projects: Row[] }) {
  return (
    <section>
      <h1>プロジェクト一覧</h1>
      <p>
        <Link href="/projects/new" className="button" data-testid="project-create">
          プロジェクトを作成
        </Link>
      </p>
      {projects.length === 0 ? (
        <div data-testid="empty-state" className="empty">
          <p>参加しているプロジェクトはまだありません。</p>
          <p>「プロジェクトを作成」から最初のプロジェクトを作りましょう。</p>
        </div>
      ) : (
        <ul data-testid="project-list" className="list">
          {projects.map((p) => (
            <li key={p.id} data-testid="project-item" data-id={p.id}>
              <Link href={`/projects/${p.id}`} className="item-title">
                {p.name}
              </Link>
              <span className="badge">{roleLabel(p.role)}</span>
              <span className="muted">オーナー: {p.owner_name}</span>
              {p.description && <p className="muted">{p.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
