import { Head, Link } from '@inertiajs/react'

type Project = { id: string; name: string; description: string; ownerName: string; roleLabel: string }

export default function Index({ projects }: { projects: Project[] }) {
  return (
    <div>
      <Head title="プロジェクト一覧" />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>プロジェクト一覧</h1>
        <Link href="/projects/new" className="btn" data-testid="project-create">プロジェクトを作成</Link>
      </div>
      {projects.length === 0 ? (
        <div className="empty" data-testid="empty-state">
          <p>参加しているプロジェクトはまだありません。</p>
          <p>「プロジェクトを作成」から最初のプロジェクトを作りましょう。</p>
        </div>
      ) : (
        <ul className="items" data-testid="project-list">
          {projects.map((p) => (
            <li key={p.id} data-testid="project-item" data-id={p.id}>
              <div>
                <Link href={`/projects/${p.id}`}><strong>{p.name}</strong></Link>
                {p.description && <div className="muted">{p.description}</div>}
              </div>
              <div className="muted">
                <span className="badge" data-testid="project-role">{p.roleLabel}</span> オーナー: {p.ownerName}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
