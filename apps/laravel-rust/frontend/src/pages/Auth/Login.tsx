import { Link, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import FormError from '../../components/FormError'

export default function Login({ next, values }: { next: string | null; values: { email: string } }) {
  const page = usePage()
  const form = useForm({ email: values.email, password: '', next: next ?? '' })
  function submit(e: FormEvent) {
    e.preventDefault()
    form.post(page.url)
  }
  return (
    <section>
      <h1>ログイン</h1>
      <FormError />
      <form onSubmit={submit} noValidate className="form">
        <label>
          メールアドレス
          <input
            type="email"
            name="email"
            autoComplete="username"
            data-testid="login-email"
            value={form.data.email}
            onChange={(e) => form.setData('email', e.target.value)}
          />
        </label>
        <label>
          パスワード
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            data-testid="login-password"
            value={form.data.password}
            onChange={(e) => form.setData('password', e.target.value)}
          />
        </label>
        <button type="submit" data-testid="login-submit" disabled={form.processing}>
          ログイン
        </button>
      </form>
      <p>
        アカウントをお持ちでない方は <Link href="/register">アカウント登録</Link>
      </p>
    </section>
  )
}
