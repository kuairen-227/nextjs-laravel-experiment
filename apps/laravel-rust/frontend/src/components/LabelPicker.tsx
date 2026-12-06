import { Link } from '@inertiajs/react'
import type { LabelItem } from '../types'

type Props = {
  projectId: string
  labels: LabelItem[]
  value: string[]
  onChange: (ids: string[]) => void
}

/** Checkbox group used in the issue forms to attach / detach labels. */
export default function LabelPicker({ projectId, labels, value, onChange }: Props) {
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...value, id] : value.filter((v) => v !== id))
  return (
    <fieldset data-testid="issue-labels" className="label-picker">
      <legend>ラベル</legend>
      {labels.length === 0 ? (
        <p className="muted">
          このプロジェクトにはラベルがありません。<Link href={`/projects/${projectId}/labels`}>ラベル管理</Link>で作成できます。
        </p>
      ) : (
        labels.map((l) => (
          <label key={l.id} className="check">
            <input
              type="checkbox"
              name="label_ids"
              value={l.id}
              checked={value.includes(l.id)}
              onChange={(e) => toggle(l.id, e.target.checked)}
            />
            <span className="chip" style={l.color_hex ? { borderColor: l.color_hex, color: l.color_hex } : undefined}>
              {l.name}
            </span>
          </label>
        ))
      )}
    </fieldset>
  )
}
