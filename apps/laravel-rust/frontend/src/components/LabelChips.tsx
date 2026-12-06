import type { LabelItem } from '../types'

/** Read-only coloured label chips. */
export default function LabelChips({ labels }: { labels: LabelItem[] }) {
  return (
    <>
      {labels.map((l) => (
        <span key={l.id} className="chip" style={l.color_hex ? { borderColor: l.color_hex, color: l.color_hex } : undefined}>
          {l.name}
        </span>
      ))}
    </>
  )
}
