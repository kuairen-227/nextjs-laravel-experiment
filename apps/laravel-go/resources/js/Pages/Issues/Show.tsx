import { Head, Link, router } from '@inertiajs/react'
import { useState } from 'react'

type Project = { id: string; name: string }
type Issue = { id: string; title: string; description: string; status: string; creatorName: string; createdAt: string; updatedAt: string }

export default function Show({ project, issue }: { project: Project; issue: Issue }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div>
      <Head title={issue.title} />
      <p><Link href={`/projects/${project.id}`}>← {project.name}</Link></p>
      <div className="card">
        <h1 data-testid="issue-detail-title">{issue.title}</h1>
        <p><span className={`badge ${issue.status}`} data-testid="issue-detail-status">{issue.status}</span></p>
        <p className="pre" data-testid="issue-detail-description">{issue.description || '（説明なし）'}</p>
        <p className="muted">
          作成者: <span data-testid="issue-detail-creator">{issue.creatorName}</span> ／ 作成: <span data-testid="issue-detail-created">{issue.createdAt}</span> ／ 更新: <span data-testid="issue-detail-updated">{issue.updatedAt}</span>
        </p>
        <div className="row">
          <Link href={`/projects/${project.id}/issues/${issue.id}/edit`} className="btn" data-testid="issue-edit">編集</Link>
          {!confirming && <button type="button" className="danger" data-testid="issue-delete" onClick={() => setConfirming(true)}>削除</button>}
        </div>
        {confirming && (
          <div className="confirm" role="alertdialog" aria-label="Issue削除の確認">
            <p>このIssueを削除します。この操作は取り消せません。よろしいですか？</p>
            <div className="row">
              <button type="button" className="danger" data-testid="issue-delete-confirm" onClick={() => router.delete(`/projects/${project.id}/issues/${issue.id}`)}>削除する</button>
              <button type="button" className="secondary" data-testid="issue-delete-cancel" onClick={() => setConfirming(false)}>キャンセル</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
