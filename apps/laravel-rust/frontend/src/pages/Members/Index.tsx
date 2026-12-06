import { Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import FormError from '../../components/FormError'
import { type Participant, type ProjectInfo, roleLabel } from '../../types'

type Props = {
  project: ProjectInfo
  can_manage: boolean
  me: string
  members: Participant[]
  email_value: string
}

export default function Index({ project, can_manage, members, email_value }: Props) {
  const form = useForm({ email: email_value })
  const base = `/projects/${project.id}`

  function submit(e: FormEvent) {
    e.preventDefault()
    const submitted = form.data.email
    // keep the form mounted, and only clear what was submitted (not newer input)
    form.post(`${base}/members`, {
      preserveState: true,
      onSuccess: () => form.setData((d) => (d.email === submitted ? { ...d, email: '' } : d)),
    })
  }

  return (
    <section>
      <p>
        <Link href={base}>← {project.name}</Link>
      </p>
      <h1>メンバー{can_manage ? '管理' : '一覧'}</h1>
      <ul data-testid="member-list" className="list">
        {members.map((m) => (
          <li key={m.id} data-testid="member-item" data-id={m.id}>
            <span className="item-title">{m.name}</span>
            <span className="badge">{roleLabel(m.role)}</span>
            {can_manage && m.role !== 'owner' && (
              <button
                type="button"
                className="danger"
                data-testid="member-remove"
                aria-label={`${m.name}をメンバーから削除`}
                onClick={() => router.delete(`${base}/members/${m.id}`)}
              >
                削除
              </button>
            )}
          </li>
        ))}
      </ul>
      {can_manage ? (
        <>
          <h2>メンバーを追加</h2>
          <FormError />
          <form onSubmit={submit} noValidate className="form">
            <label>
              登録済みユーザーのメールアドレス
              <input
                type="email"
                name="email"
                data-testid="member-email"
                value={form.data.email}
                onChange={(e) => form.setData('email', e.target.value)}
              />
            </label>
            <div className="actions">
              <button type="submit" data-testid="member-add" disabled={form.processing}>
                メンバーに追加
              </button>
            </div>
          </form>
        </>
      ) : (
        <p className="muted">メンバーの追加・削除はプロジェクトのオーナーのみ行えます。</p>
      )}
    </section>
  )
}
