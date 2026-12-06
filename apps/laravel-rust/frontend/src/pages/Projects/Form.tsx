import { Link, router, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import ConfirmDelete from '../../components/ConfirmDelete'
import FormError from '../../components/FormError'
import type { ProjectInfo } from '../../types'

type Props = {
  mode: 'create' | 'edit'
  project?: ProjectInfo
  values: { name: string; description: string }
}

export default function ProjectForm({ mode, project, values }: Props) {
  const page = usePage()
  const form = useForm({ name: values.name, description: values.description })
  function submit(e: FormEvent) {
    e.preventDefault()
    form.post(page.url)
  }
  return (
    <section>
      <h1>{mode === 'create' ? 'プロジェクトを作成' : 'プロジェクトを編集'}</h1>
      <FormError />
      <form onSubmit={submit} noValidate className="form">
        <label>
          プロジェクト名
          <input
            type="text"
            name="name"
            data-testid="project-name"
            value={form.data.name}
            onChange={(e) => form.setData('name', e.target.value)}
          />
        </label>
        <label>
          説明（任意）
          <textarea
            name="description"
            rows={4}
            data-testid="project-description"
            value={form.data.description}
            onChange={(e) => form.setData('description', e.target.value)}
          />
        </label>
        <div className="actions">
          <button type="submit" data-testid="project-save" disabled={form.processing}>
            保存
          </button>
          <Link href={project ? `/projects/${project.id}` : '/projects'}>キャンセル</Link>
        </div>
      </form>
      {mode === 'edit' && project && (
        <div className="danger-zone">
          <h2>プロジェクトの削除</h2>
          <ConfirmDelete
            testPrefix="project"
            label="プロジェクトを削除"
            message="このプロジェクトと、含まれるIssueなどすべてのデータが削除されます。よろしいですか？"
            onConfirm={() => router.delete(`/projects/${project.id}`)}
          />
        </div>
      )}
    </section>
  )
}
