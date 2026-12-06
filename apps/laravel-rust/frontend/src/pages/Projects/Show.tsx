import { Link, router } from '@inertiajs/react'
import ConfirmDelete from '../../components/ConfirmDelete'
import { type IssueItem, type ProjectInfo, roleLabel } from '../../types'

type Props = { project: ProjectInfo; can_manage: boolean; issues: IssueItem[] }

export default function Show({ project, can_manage, issues }: Props) {
  return (
    <section>
      <h1>{project.name}</h1>
      <p className="muted">
        オーナー: {project.owner_name} ／ あなたの役割: <span className="badge">{roleLabel(project.role)}</span>
      </p>
      {project.description && <p>{project.description}</p>}
      {can_manage && (
        <div className="actions">
          <Link href={`/projects/${project.id}/edit`} className="button" data-testid="project-edit">
            プロジェクトを編集
          </Link>
          <ConfirmDelete
            testPrefix="project"
            label="プロジェクトを削除"
            message="このプロジェクトと、含まれるIssueなどすべてのデータが削除されます。よろしいですか？"
            onConfirm={() => router.delete(`/projects/${project.id}`)}
          />
        </div>
      )}

      <h2>Issue</h2>
      <p>
        <Link href={`/projects/${project.id}/issues/new`} className="button" data-testid="issue-create">
          Issueを作成
        </Link>
      </p>
      {issues.length === 0 ? (
        <div data-testid="empty-state" className="empty">
          <p>このプロジェクトにはまだIssueがありません。</p>
          <p>「Issueを作成」から最初のIssueを登録しましょう。</p>
        </div>
      ) : (
        <ul data-testid="issue-list" className="list">
          {issues.map((i) => (
            <li key={i.id} data-testid="issue-item" data-id={i.id}>
              <Link href={`/projects/${project.id}/issues/${i.id}`} className="item-title">
                {i.title}
              </Link>
              <span className={`badge status-${i.status.toLowerCase()}`}>{i.status}</span>
              <span className="muted">更新: {i.updated_at}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
