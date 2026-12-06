import { Head, Link, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'

export default function Login() {
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ email: '', password: '' })
  return (
    <div className="card auth">
      <Head title="ログイン" />
      <h1>ログイン</h1>
      <FormErrors errors={errors} form={form} />
      <form noValidate onSubmit={(e) => { e.preventDefault(); form.post('/login') }}>
        <label htmlFor="login-email">メールアドレス</label>
        <input id="login-email" type="email" data-testid="login-email" autoComplete="username" value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} />
        <label htmlFor="login-password">パスワード</label>
        <input id="login-password" type="password" data-testid="login-password" autoComplete="current-password" value={form.data.password} onChange={(e) => form.setData('password', e.target.value)} />
        <div className="row"><button type="submit" data-testid="login-submit" disabled={form.processing}>ログイン</button></div>
      </form>
      <p className="muted">アカウントをお持ちでない方は <Link href="/register">新規登録</Link></p>
    </div>
  )
}
