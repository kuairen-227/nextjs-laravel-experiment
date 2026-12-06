import { Head, Link, router, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'

type Project = { id: string; name: string; isOwner: boolean }
type Member = { id: string; name: string; email: string; role: string; roleLabel: string; isOwner: boolean; joinedAt: string }

export default function Index({ project, members }: { project: Project; members: Member[] }) {
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ email: '' })
  return (
    <div>
      <Head title="メンバー管理" />
      <p><Link href={`/projects/${project.id}`}>← {project.name}</Link></p>
      <h1>メンバー管理</h1>
      <FormErrors errors={errors} form={form} />
      <ul className="items" data-testid="member-list">
        {members.map((m) => (
          <li key={m.id} data-testid="member-item" data-id={m.id}>
            <div>
              <strong>{m.name}</strong> <span className="badge">{m.roleLabel}</span>
              <div className="muted">{m.email} ／ 参加: {m.joinedAt}</div>
            </div>
            {project.isOwner && !m.isOwner && (
              <button type="button" className="danger" data-testid="member-remove" aria-label={`${m.name}をメンバーから削除`}
                onClick={() => router.delete(`/projects/${project.id}/members/${m.id}`)}>
                削除
              </button>
            )}
          </li>
        ))}
      </ul>
      {project.isOwner ? (
        <form noValidate className="card" onSubmit={(e) => { e.preventDefault(); form.post(`/projects/${project.id}/members`, { onSuccess: () => form.reset() }) }}>
          <label htmlFor="member-email">追加するユーザーのメールアドレス</label>
          <input id="member-email" type="email" data-testid="member-email" value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} />
          <div className="row"><button type="submit" data-testid="member-add" disabled={form.processing}>メンバーを追加</button></div>
        </form>
      ) : (
        <p className="muted">メンバーの追加・削除はオーナーのみ行えます。</p>
      )}
    </div>
  )
}
