import { Head, Link, useForm, usePage } from '@inertiajs/react'
import { FormErrors } from '../../Layout'

export default function Register() {
  const { errors } = usePage<{ errors: Record<string, string> }>().props
  const form = useForm({ name: '', email: '', password: '' })
  return (
    <div className="card auth">
      <Head title="アカウント登録" />
      <h1>アカウント登録</h1>
      <FormErrors errors={errors} form={form} />
      <form noValidate onSubmit={(e) => { e.preventDefault(); form.post('/register') }}>
        <label htmlFor="register-name">名前</label>
        <input id="register-name" type="text" data-testid="register-name" autoComplete="name" value={form.data.name} onChange={(e) => form.setData('name', e.target.value)} />
        <label htmlFor="register-email">メールアドレス</label>
        <input id="register-email" type="email" data-testid="register-email" autoComplete="username" value={form.data.email} onChange={(e) => form.setData('email', e.target.value)} />
        <label htmlFor="register-password">パスワード（8〜128文字）</label>
        <input id="register-password" type="password" data-testid="register-password" autoComplete="new-password" value={form.data.password} onChange={(e) => form.setData('password', e.target.value)} />
        <div className="row"><button type="submit" data-testid="register-submit" disabled={form.processing}>登録</button></div>
      </form>
      <p className="muted">登録済みの方は <Link href="/login">ログイン</Link></p>
    </div>
  )
}
