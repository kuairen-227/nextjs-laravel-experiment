import { Head, Link } from '@inertiajs/react'

type Project = { id: string; name: string; description: string; ownerName: string; roleLabel: string; isOwner: boolean }
type Issue = { id: string; title: string; status: string; creatorName: string; updatedAt: string }

export default function Show({ project, issues }: { project: Project; issues: Issue[] }) {
  return (
    <div>
      <Head title={project.name} />
      <div className="card">
        <h1 data-testid="project-title">{project.name}</h1>
        {project.description && <p className="pre">{project.description}</p>}
        <p className="muted">
          オーナー: <span data-testid="project-owner">{project.ownerName}</span> ／ あなたの役割: {project.roleLabel}
        </p>
        <div className="row">
          {project.isOwner && <Link href={`/projects/${project.id}/edit`} className="btn secondary" data-testid="project-edit">プロジェクトを編集</Link>}
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Issue一覧</h2>
        <Link href={`/projects/${project.id}/issues/new`} className="btn" data-testid="issue-create">Issueを作成</Link>
      </div>
      {issues.length === 0 ? (
        <div className="empty" data-testid="empty-state">
          <p>Issueはまだありません。</p>
          <p>「Issueを作成」から最初のIssueを登録しましょう。</p>
        </div>
      ) : (
        <ul className="items" data-testid="issue-list">
          {issues.map((i) => (
            <li key={i.id} data-testid="issue-item" data-id={i.id}>
              <div>
                <Link href={`/projects/${project.id}/issues/${i.id}`}><strong>{i.title}</strong></Link>
                <div className="muted">作成者: {i.creatorName} ／ 更新: {i.updatedAt}</div>
              </div>
              <span className={`badge ${i.status}`} data-testid="issue-item-status">{i.status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
