import { Link, router, useForm } from '@inertiajs/react'
import type { FormEvent } from 'react'
import FormError from '../../components/FormError'
import type { LabelItem, PaletteColor, ProjectInfo } from '../../types'

type Props = {
  project: ProjectInfo
  labels: LabelItem[]
  palette: PaletteColor[]
  values: { name: string; color: string }
}

export default function Index({ project, labels, palette, values }: Props) {
  // The palette is fixed (8 colours); the first one is the default.
  const form = useForm({ name: values.name, color: values.color || palette[0]?.key || '' })
  const base = `/projects/${project.id}`

  function submit(e: FormEvent) {
    e.preventDefault()
    const submitted = { ...form.data }
    form.post(`${base}/labels`, {
      preserveState: true,
      onSuccess: () => form.setData((d) => (d.name === submitted.name ? { ...d, name: '' } : d)),
    })
  }

  return (
    <section>
      <p>
        <Link href={base}>← {project.name}</Link>
      </p>
      <h1>ラベル管理</h1>
      <ul data-testid="label-list" className="list">
        {labels.length === 0 && <li className="muted">ラベルはまだありません。下のフォームから作成できます。</li>}
        {labels.map((l) => (
          <li key={l.id} data-testid="label-item" data-id={l.id}>
            <span className="chip" style={l.color_hex ? { borderColor: l.color_hex, color: l.color_hex } : undefined}>
              {l.name}
            </span>
            <button
              type="button"
              className="danger"
              data-testid="label-delete"
              aria-label={`ラベル「${l.name}」を削除`}
              onClick={() => router.delete(`${base}/labels/${l.id}`)}
            >
              削除
            </button>
          </li>
        ))}
      </ul>

      <h2>ラベルを作成</h2>
      <FormError />
      <form onSubmit={submit} noValidate className="form">
        <label>
          ラベル名
          <input
            type="text"
            name="name"
            data-testid="label-name"
            value={form.data.name}
            onChange={(e) => form.setData('name', e.target.value)}
          />
        </label>
        <label>
          色
          <select
            name="color"
            data-testid="label-color"
            value={form.data.color}
            onChange={(e) => form.setData('color', e.target.value)}
          >
            {palette.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="actions">
          <button type="submit" data-testid="label-create" disabled={form.processing}>
            ラベルを作成
          </button>
        </div>
      </form>
    </section>
  )
}
