import { Head, Link, router, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'
import { LabelChip } from '../Labels/Index'
import { useState } from 'react'

type Project = { id: string; name: string }
type Issue = { id: string; title: string; description: string; status: string; creatorName: string; assigneeName: string; createdAt: string; updatedAt: string }
type Label = { id: string; name: string; hex: string }
type History = { id: string; from: string; to: string; changedBy: string; changedAt: string }
type Comment = { id: string; body: string; authorName: string; createdAt: string }

export default function Show({ project, issue, comments, history, labels, availableLabels }: { project: Project; issue: Issue; comments: Comment[]; history: History[]; labels: Label[]; availableLabels: Label[] }) {
  const [confirming, setConfirming] = useState(false)
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ body: '' })
  const labelForm = useForm({ label: '' })
  const attachable = availableLabels.filter((l) => !labels.some((a) => a.id === l.id))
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
      <section className="card" data-testid="issue-labels" aria-label="ラベル">
        <h2>ラベル</h2>
        <div>
          {labels.length === 0 && <span className="muted">ラベルは付与されていません。</span>}
          {labels.map((l) => (
            <span key={l.id} data-testid="issue-label" data-id={l.id}>
              <LabelChip label={l} />
              <button type="button" className="link" aria-label={`ラベル「${l.name}」を解除`} data-testid="issue-label-remove"
                onClick={() => router.delete(`/projects/${project.id}/issues/${issue.id}/labels/${l.id}`, { preserveScroll: true })}>解除</button>{' '}
            </span>
          ))}
        </div>
        {attachable.length > 0 ? (
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (labelForm.data.label) labelForm.post(`/projects/${project.id}/issues/${issue.id}/labels`, { preserveScroll: true, onSuccess: () => labelForm.reset() }) }}>
            <label htmlFor="issue-label-select" style={{ margin: 0 }}>付与するラベル</label>
            <select id="issue-label-select" data-testid="issue-label-select" style={{ width: 'auto' }} value={labelForm.data.label} onChange={(e) => labelForm.setData('label', e.target.value)}>
              <option value="">選択してください</option>
              {attachable.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
            <button type="submit" data-testid="issue-label-add">ラベルを付与</button>
          </form>
        ) : (
          availableLabels.length === 0 && <p className="muted">プロジェクトにラベルがありません。<Link href={`/projects/${project.id}/labels`}>ラベル管理</Link>で作成できます。</p>
        )}
      </section>
      <section className="card">
        <h2>状態の変更履歴</h2>
        <ul className="items" data-testid="status-history">
          {history.map((h) => (
            <li key={h.id} data-testid="status-history-item" style={{ display: 'block' }}>
              <span className={`badge ${h.from}`}>{h.from}</span> → <span className={`badge ${h.to}`}>{h.to}</span>
              <span className="muted"> ／ 変更者: {h.changedBy} ／ {h.changedAt}</span>
            </li>
          ))}
        </ul>
        {history.length === 0 && <p className="muted" data-testid="status-history-empty">状態の変更履歴はありません。</p>}
      </section>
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
