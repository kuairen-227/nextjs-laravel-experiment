import { Head, Link, router, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'
import { useState } from 'react'

type Project = { id: string; name: string }
type Issue = { id: string; title: string; description: string; status: string; creatorName: string; assigneeName: string; createdAt: string; updatedAt: string }
type Comment = { id: string; body: string; authorName: string; createdAt: string }

export default function Show({ project, issue, comments }: { project: Project; issue: Issue; comments: Comment[] }) {
  const [confirming, setConfirming] = useState(false)
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ body: '' })
  return (
    <div>
      <Head title={issue.title} />
      <p><Link href={`/projects/${project.id}`}>← {project.name}</Link></p>
      <div className="card">
        <h1 data-testid="issue-detail-title">{issue.title}</h1>
        <p><span className={`badge ${issue.status}`} data-testid="issue-detail-status">{issue.status}</span></p>
        <p className="pre" data-testid="issue-detail-description">{issue.description || '（説明なし）'}</p>
        <p className="muted">
          作成者: <span data-testid="issue-detail-creator">{issue.creatorName}</span> ／ 担当者: <span data-testid="issue-detail-assignee">{issue.assigneeName || '未割当'}</span> ／ 作成: <span data-testid="issue-detail-created">{issue.createdAt}</span> ／ 更新: <span data-testid="issue-detail-updated">{issue.updatedAt}</span>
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
      <section className="card">
        <h2>コメント</h2>
        <ul className="items" data-testid="comment-list">
          {comments.map((c) => (
            <li key={c.id} data-testid="comment-item" data-id={c.id} style={{ display: 'block' }}>
              <div className="muted"><span data-testid="comment-author">{c.authorName}</span> ／ {c.createdAt}</div>
              <div className="pre" data-testid="comment-text">{c.body}</div>
            </li>
          ))}
        </ul>
        {comments.length === 0 && <p className="muted" data-testid="comment-empty">コメントはまだありません。</p>}
        <FormErrors errors={errors} form={form} />
        <form noValidate onSubmit={(e) => { e.preventDefault(); form.post(`/projects/${project.id}/issues/${issue.id}/comments`, { preserveScroll: true, onSuccess: () => form.reset() }) }}>
          <label htmlFor="comment-body">コメントを書く</label>
          <textarea id="comment-body" data-testid="comment-body" value={form.data.body} onChange={(e) => form.setData('body', e.target.value)} />
          <div className="row"><button type="submit" data-testid="comment-submit" disabled={form.processing}>コメントを投稿</button></div>
        </form>
      </section>
    </div>
  )
}
