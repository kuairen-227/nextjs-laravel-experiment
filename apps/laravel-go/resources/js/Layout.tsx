import { Link, router, usePage } from '@inertiajs/react'
import type { ReactNode } from 'react'

export const csrf = { token: '' }

type SharedProps = {
  auth?: { user: { id: string; name: string; email: string } | null }
  csrfToken?: string
  flash?: { success?: string; error?: string }
}

export default function Layout({ children }: { children: ReactNode }) {
  const { props } = usePage<SharedProps>()
  if (props.csrfToken) csrf.token = props.csrfToken
  const user = props.auth?.user
  const flash = props.flash

  return (
    <div className="app">
      <header className="nav">
        <Link href={user ? '/projects' : '/login'} className="brand">Issue Tracker</Link>
        <nav>
          {user ? (
            <>
              <Link href="/projects">プロジェクト一覧</Link>
              <Link href="/notifications" data-testid="nav-notifications">通知</Link>
              <span className="who" data-testid="current-user">{user.name}</span>
              <button type="button" className="link" data-testid="logout-button" onClick={() => router.post('/logout')}>
                ログアウト
              </button>
            </>
          ) : (
            <>
              <Link href="/login">ログイン</Link>
              <Link href="/register">登録</Link>
            </>
          )}
        </nav>
      </header>
      <main>
        {flash?.success && <p className="flash success" role="status">{flash.success}</p>}
        {children}
      </main>
    </div>
  )
}

// FormErrors renders all validation messages inside a single form-error element.
export function FormErrors({ errors, form }: { errors?: Record<string, string>; form?: { errors: Record<string, string> } }) {
  const merged = { ...(errors ?? {}), ...(form?.errors ?? {}) }
  const messages = Object.values(merged).filter(Boolean)
  if (messages.length === 0) return null
  return (
    <div className="form-error" role="alert" data-testid="form-error">
      <ul>{messages.map((m, i) => <li key={i}>{m}</li>)}</ul>
    </div>
  )
}
