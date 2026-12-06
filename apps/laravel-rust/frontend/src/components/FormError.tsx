import { usePage } from '@inertiajs/react'
import type { SharedProps } from '../types'

/** One summary element (`form-error`) listing every validation message. */
export default function FormError() {
  const { errors } = usePage<SharedProps>().props
  const messages = Object.values(errors ?? {})
  if (messages.length === 0) return null
  return (
    <div data-testid="form-error" role="alert" className="form-error">
      <ul>
        {messages.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </div>
  )
}
