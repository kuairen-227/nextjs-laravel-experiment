import { Head, Link, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'

type Project = { id: string; name: string }
type Issue = { id: string; title: string; description: string; status: string; assigneeId: string }
type Member = { id: string; name: string }

export default function Form({ project, issue, members }: { project: Project; issue: Issue | null; members: Member[] }) {
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ title: issue?.title ?? '', description: issue?.description ?? '', status: issue?.status ?? 'Open', assignee: issue?.assigneeId ?? '' })
  const title = issue ? 'Issue編集' : 'Issue作成'
  const back = issue ? `/projects/${project.id}/issues/${issue.id}` : `/projects/${project.id}`

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (issue) form.put(`/projects/${project.id}/issues/${issue.id}`)
    else form.post(`/projects/${project.id}/issues`)
  }

  return (
    <div className="card">
      <Head title={title} />
      <h1>{title}</h1>
      <p className="muted">プロジェクト: {project.name}</p>
      <FormErrors errors={errors} form={form} />
      <form noValidate onSubmit={submit}>
        <label htmlFor="issue-title">タイトル</label>
        <input id="issue-title" type="text" data-testid="issue-title" value={form.data.title} onChange={(e) => form.setData('title', e.target.value)} />
        <label htmlFor="issue-description">説明（任意）</label>
        <textarea id="issue-description" data-testid="issue-description" value={form.data.description} onChange={(e) => form.setData('description', e.target.value)} />
        <label htmlFor="issue-status">状態</label>
        <select id="issue-status" data-testid="issue-status" value={form.data.status} onChange={(e) => form.setData('status', e.target.value)}>
          <option value="Open">Open</option>
          <option value="Closed">Closed</option>
        </select>
        <label htmlFor="issue-assignee">担当者</label>
        <select id="issue-assignee" data-testid="issue-assignee" value={form.data.assignee} onChange={(e) => form.setData('assignee', e.target.value)}>
          <option value="">未割当</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <div className="row">
          <button type="submit" data-testid="issue-save" disabled={form.processing}>保存</button>
          <Link href={back} className="btn secondary">キャンセル</Link>
        </div>
      </form>
    </div>
  )
}
