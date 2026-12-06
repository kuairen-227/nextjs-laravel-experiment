import { Head, Link, router, useForm, usePage } from '@inertiajs/react'
import { useState } from 'react'
import { FormErrors } from '../../Layout'

type Project = { id: string; name: string; description: string }

export default function Form({ project }: { project: Project | null }) {
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ name: project?.name ?? '', description: project?.description ?? '' })
  const [confirming, setConfirming] = useState(false)
  const title = project ? 'プロジェクト編集' : 'プロジェクト作成'

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (project) form.put(`/projects/${project.id}`)
    else form.post('/projects')
  }

  return (
    <div className="card">
      <Head title={title} />
      <h1>{title}</h1>
      <FormErrors errors={errors} form={form} />
      <form noValidate onSubmit={submit}>
        <label htmlFor="project-name">プロジェクト名</label>
        <input id="project-name" type="text" data-testid="project-name" value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} />
        <label htmlFor="project-description">説明（任意）</label>
        <textarea id="project-description" data-testid="project-description" value={form.data.description} onChange={(e) => form.setData('description', e.target.value)} />
        <div className="row">
          <button type="submit" data-testid="project-save" disabled={form.processing}>保存</button>
          <Link href={project ? `/projects/${project.id}` : '/projects'} className="btn secondary">キャンセル</Link>
        </div>
      </form>
      {project && (
        <div className="row">
          {!confirming && (
            <button type="button" className="danger" data-testid="project-delete" onClick={() => setConfirming(true)}>プロジェクトを削除</button>
          )}
          {confirming && (
            <div className="confirm" role="alertdialog" aria-label="プロジェクト削除の確認">
              <p>このプロジェクトとすべてのIssueを削除します。この操作は取り消せません。よろしいですか？</p>
              <div className="row">
                <button type="button" className="danger" data-testid="project-delete-confirm" onClick={() => router.delete(`/projects/${project.id}`)}>削除する</button>
                <button type="button" className="secondary" data-testid="project-delete-cancel" onClick={() => setConfirming(false)}>キャンセル</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
