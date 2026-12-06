import type { Participant } from '../types'

type Props = {
  participants: Participant[]
  value: string
  onChange: (v: string) => void
}

export default function AssigneeSelect({ participants, value, onChange }: Props) {
  return (
    <label>
      担当者
      <select name="assignee_id" data-testid="issue-assignee" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">未割当</option>
        {participants.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}
