import { Link, router, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import ConfirmDelete from '../../components/ConfirmDelete'
import FormError from '../../components/FormError'
import type { IssueItem, ProjectInfo } from '../../types'

type Props = {
  project: ProjectInfo
  issue: IssueItem
  editing: boolean
  values: { title: string; description: string; status: string }
}

export default function Show({ project, issue, editing, values }: Props) {
  const page = usePage()
  const form = useForm({ ...values })
  const base = `/projects/${project.id}/issues/${issue.id}`

  function submit(e: FormEvent) {
    e.preventDefault()
    form.post(page.url)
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
        </>
      )}
    </section>
  )
}
