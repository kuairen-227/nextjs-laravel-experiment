import { useState } from 'react'

type Props = {
  testPrefix: 'project' | 'issue'
  label: string
  message: string
  onConfirm: () => void
}

/** Delete button that first asks for confirmation (confirm / cancel). */
export default function ConfirmDelete({ testPrefix, label, message, onConfirm }: Props) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) {
    return (
      <button type="button" className="danger" data-testid={`${testPrefix}-delete`} onClick={() => setConfirming(true)}>
        {label}
      </button>
    )
  }
  return (
    <div role="alertdialog" aria-label="削除の確認" className="confirm">
      <p>{message}</p>
      <button type="button" className="danger" data-testid={`${testPrefix}-delete-confirm`} onClick={onConfirm}>
        削除する
      </button>
      <button type="button" data-testid={`${testPrefix}-delete-cancel`} onClick={() => setConfirming(false)}>
        キャンセル
      </button>
    </div>
  )
}
