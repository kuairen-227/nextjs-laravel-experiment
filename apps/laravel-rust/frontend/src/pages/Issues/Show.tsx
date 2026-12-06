import { Link, router, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import AssigneeSelect from '../../components/AssigneeSelect'
import ConfirmDelete from '../../components/ConfirmDelete'
import FormError from '../../components/FormError'
import LabelChips from '../../components/LabelChips'
import LabelPicker from '../../components/LabelPicker'
import type { CommentItem, HistoryItem, IssueItem, LabelItem, Participant, ProjectInfo } from '../../types'

type Props = {
  project: ProjectInfo
  issue: IssueItem
  editing: boolean
  participants: Participant[]
  labels: LabelItem[]
  comments: CommentItem[]
  history: HistoryItem[]
  comment_value: string
  values: { title: string; description: string; status: string; assignee_id: string; label_ids: string[] }
}

export default function Show({
  project,
  issue,
  editing,
  participants,
  labels,
  comments,
  history,
  comment_value,
  values,
}: Props) {
  const page = usePage()
  const form = useForm({ ...values })
  const commentForm = useForm({ body: comment_value })
  const base = `/projects/${project.id}/issues/${issue.id}`

  function submit(e: FormEvent) {
    e.preventDefault()
    form.post(page.url)
  }

  function submitComment(e: FormEvent) {
    e.preventDefault()
    const submitted = commentForm.data.body
    // keep the form mounted, and only clear what was submitted (not newer input)
    commentForm.post(base, {
      preserveState: true,
      preserveScroll: true,
      onSuccess: () => commentForm.setData((d) => (d.body === submitted ? { ...d, body: '' } : d)),
    })
  }

  return (
    <section>
      <p>
        <Link href={`/projects/${project.id}`}>← {project.name}</Link>
      </p>
      {editing ? (
        <>
          <h1>Issueを編集</h1>
          <FormError />
          <form onSubmit={submit} noValidate className="form">
            <label>
              タイトル
              <input
                type="text"
                name="title"
                data-testid="issue-title"
                value={form.data.title}
                onChange={(e) => form.setData('title', e.target.value)}
              />
            </label>
            <label>
              説明（任意）
              <textarea
                name="description"
                rows={6}
                data-testid="issue-description"
                value={form.data.description}
                onChange={(e) => form.setData('description', e.target.value)}
              />
            </label>
            <label>
              状態
              <select
                name="status"
                data-testid="issue-status"
                value={form.data.status}
                onChange={(e) => form.setData('status', e.target.value)}
              >
                <option value="Open">Open</option>
                <option value="Closed">Closed</option>
              </select>
            </label>
            <AssigneeSelect
              participants={participants}
              value={form.data.assignee_id}
              onChange={(v) => form.setData('assignee_id', v)}
            />
            <LabelPicker
              projectId={project.id}
              labels={labels}
              value={form.data.label_ids}
              onChange={(ids) => form.setData('label_ids', ids)}
            />
            <div className="actions">
              <button type="submit" data-testid="issue-save" disabled={form.processing}>
                保存
              </button>
              <Link href={base}>キャンセル</Link>
            </div>
          </form>
        </>
      ) : (
        <>
          <h1>{issue.title}</h1>
          <dl className="meta">
            <dt>状態</dt>
            <dd>
              <span className={`badge status-${issue.status.toLowerCase()}`}>{issue.status}</span>
            </dd>
            <dt>担当者</dt>
            <dd data-testid="issue-assignee-name">{issue.assignee_name ?? '未割当'}</dd>
            <dt>ラベル</dt>
            <dd data-testid="issue-labels">
              {issue.labels.length === 0 ? 'ラベルなし' : <LabelChips labels={issue.labels} />}
            </dd>
            <dt>作成者</dt>
            <dd>{issue.author_name ?? '元メンバー'}</dd>
            <dt>作成日時</dt>
            <dd>{issue.created_at}</dd>
            <dt>更新日時</dt>
            <dd>{issue.updated_at}</dd>
          </dl>
          <h2>説明</h2>
          <p className="description">{issue.description ?? '（説明なし）'}</p>
          <div className="actions">
            <Link href={`${base}/edit`} className="button" data-testid="issue-edit">
              編集
            </Link>
            <ConfirmDelete
              testPrefix="issue"
              label="削除"
              message="このIssueを削除します。よろしいですか？"
              onConfirm={() => router.delete(base)}
            />
          </div>

          <h2>状態の変更履歴</h2>
          <ul data-testid="status-history" className="history">
            {history.length === 0 && <li className="muted">状態の変更履歴はありません。</li>}
            {history.map((h) => (
              <li key={h.id} data-testid="status-history-item" data-id={h.id}>
                <span>
                  <span className={`badge status-${h.from_status.toLowerCase()}`}>{h.from_status}</span>
                  {' → '}
                  <span className={`badge status-${h.to_status.toLowerCase()}`}>{h.to_status}</span>
                </span>
                <span>変更者: {h.changed_by_name ?? '元メンバー'}</span>
                <span className="muted">{h.changed_at}</span>
              </li>
            ))}
          </ul>

          <h2>コメント</h2>
          <ul data-testid="comment-list" className="list">
            {comments.length === 0 && <li className="muted">コメントはまだありません。</li>}
            {comments.map((c) => (
              <li key={c.id} data-testid="comment-item" data-id={c.id}>
                <strong>{c.author_name ?? '元メンバー'}</strong>
                <span className="muted">{c.created_at}</span>
                <p className="description">{c.body}</p>
              </li>
            ))}
          </ul>
          <FormError />
          <form onSubmit={submitComment} noValidate className="form">
            <label>
              コメントを書く
              <textarea
                name="body"
                rows={4}
                data-testid="comment-body"
                value={commentForm.data.body}
                onChange={(e) => commentForm.setData('body', e.target.value)}
              />
            </label>
            <div className="actions">
              <button type="submit" data-testid="comment-submit" disabled={commentForm.processing}>
                コメントを投稿
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  )
}
