import { Link, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import AssigneeSelect from '../../components/AssigneeSelect'
import FormError from '../../components/FormError'
import LabelPicker from '../../components/LabelPicker'
import type { LabelItem, Participant, ProjectInfo } from '../../types'

type Props = {
  project: ProjectInfo
  participants: Participant[]
  labels: LabelItem[]
  values: { title: string; description: string; status: string; assignee_id: string; label_ids: string[] }
}

export default function IssueForm({ project, participants, labels, values }: Props) {
  const page = usePage()
  const form = useForm({ ...values })
  function submit(e: FormEvent) {
    e.preventDefault()
    form.post(page.url)
  }
  return (
    <section>
      <h1>Issueを作成</h1>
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
          <Link href={`/projects/${project.id}`}>キャンセル</Link>
        </div>
      </form>
    </section>
  )
}
