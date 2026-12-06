import { Link, usePage } from '@inertiajs/react'
import type { ReactNode } from 'react'
import type { SharedProps } from '../types'

function readCookie(name: string): string {
  const m = document.cookie.split('; ').find((c) => c.startsWith(name + '='))
  return m ? decodeURIComponent(m.slice(name.length + 1)) : ''
}

export default function Layout({ children }: { children: ReactNode }) {
  const page = usePage<SharedProps & { project?: { id: string; name: string } }>()
  const { auth, project } = page.props

  // Logout ends the session and then performs a full page load so that no
  // protected page state stays in the history of the SPA.
  async function logout() {
    await fetch('/logout', {
      method: 'POST',
      headers: { 'X-XSRF-TOKEN': readCookie('XSRF-TOKEN') },
      credentials: 'same-origin',
    })
    window.location.assign('/login')
  }

  return (
    <div className="app">
      <header className="nav">
        <Link href={auth.user ? '/projects' : '/login'} className="brand">
          Issue Tracker
        </Link>
        {auth.user && (
          <nav aria-label="メインナビゲーション" className="nav-links">
            <Link href="/projects">プロジェクト一覧</Link>
            <Link href="/notifications">通知</Link>
            {project && (
              <span className="current-project">
                現在のプロジェクト: <Link href={`/projects/${project.id}`}>{project.name}</Link>
              </span>
            )}
          </nav>
        )}
        <div className="nav-user">
          {auth.user ? (
            <>
              <span data-testid="current-user">{auth.user.name}</span>
              <button type="button" data-testid="logout-button" onClick={logout}>
                ログアウト
              </button>
            </>
          ) : (
            <>
              <Link href="/login">ログイン</Link>
              <Link href="/register">アカウント登録</Link>
            </>
          )}
        </div>
      </header>
      <main>{children}</main>
    </div>
  )
}
