import { Link, useForm, usePage } from '@inertiajs/react'
import type { FormEvent } from 'react'
import FormError from '../../components/FormError'

export default function Register({ values }: { values: { name: string; email: string } }) {
  const page = usePage()
  const form = useForm({ name: values.name, email: values.email, password: '' })
  function submit(e: FormEvent) {
    e.preventDefault()
    form.post(page.url)
  }
  return (
    <section>
      <h1>アカウント登録</h1>
      <FormError />
      <form onSubmit={submit} noValidate className="form">
        <label>
          名前
          <input
            type="text"
            name="name"
            autoComplete="name"
            data-testid="register-name"
            value={form.data.name}
            onChange={(e) => form.setData('name', e.target.value)}
          />
        </label>
        <label>
          メールアドレス
          <input
            type="email"
            name="email"
            autoComplete="email"
            data-testid="register-email"
            value={form.data.email}
            onChange={(e) => form.setData('email', e.target.value)}
          />
        </label>
        <label>
          パスワード（8文字以上）
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            data-testid="register-password"
            value={form.data.password}
            onChange={(e) => form.setData('password', e.target.value)}
          />
        </label>
        <button type="submit" data-testid="register-submit" disabled={form.processing}>
          登録する
        </button>
      </form>
      <p>
        登録済みの方は <Link href="/login">ログイン</Link>
      </p>
    </section>
  )
}
