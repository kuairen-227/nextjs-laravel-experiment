import { Head, Link, router, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'

type Project = { id: string; name: string }
type Label = { id: string; name: string; color: string; hex: string }
type Swatch = { key: string; name: string; hex: string }

export function LabelChip({ label }: { label: { name: string; hex: string } }) {
  return (
    <span className="chip" style={{ background: label.hex || '#e5e7eb', color: label.hex ? '#fff' : '#1f2937' }}>{label.name}</span>
  )
}

export default function Index({ project, labels, palette }: { project: Project; labels: Label[]; palette: Swatch[] }) {
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ name: '', color: '' })
  return (
    <div>
      <Head title="ラベル管理" />
      <p><Link href={`/projects/${project.id}`}>← {project.name}</Link></p>
      <h1>ラベル管理</h1>
      <FormErrors errors={errors} form={form} />
      {labels.length === 0 && (
        <div className="empty" data-testid="empty-state">
          <p>ラベルはまだありません。</p>
          <p>下のフォームから最初のラベルを作成しましょう。</p>
        </div>
      )}
      <ul className="items" data-testid="label-list">
        {labels.map((l) => (
          <li key={l.id} data-testid="label-item" data-id={l.id}>
            <LabelChip label={l} />
            <button type="button" className="danger" data-testid="label-delete" aria-label={`ラベル「${l.name}」を削除`}
              onClick={() => router.delete(`/projects/${project.id}/labels/${l.id}`)}>削除</button>
          </li>
        ))}
      </ul>
      <form noValidate className="card" onSubmit={(e) => { e.preventDefault(); form.post(`/projects/${project.id}/labels`, { onSuccess: () => form.reset() }) }}>
        <label htmlFor="label-name">ラベル名（50文字以内）</label>
        <input id="label-name" type="text" data-testid="label-name" value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} />
        <label htmlFor="label-color">色</label>
        <select id="label-color" data-testid="label-color" value={form.data.color} onChange={(e) => form.setData('color', e.target.value)}>
          <option value="">色なし</option>
          {palette.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
        </select>
        <div className="row"><button type="submit" data-testid="label-create" disabled={form.processing}>ラベルを作成</button></div>
      </form>
    </div>
  )
}
