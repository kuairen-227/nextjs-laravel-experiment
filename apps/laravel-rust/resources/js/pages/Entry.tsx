import { Form, Link } from '@inertiajs/react';

import { Field, FormError, buttonClass, inputClass, linkClass } from '../components/ui';

export default function Entry({ mode }: { mode: 'login' | 'register' }) {
    return (
        <div className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
            <main className="mx-auto max-w-md space-y-6">
                <h1 className="text-2xl font-semibold">Issue Tracker</h1>
                <nav aria-label="認証" className="flex gap-4">
                    <Link href="/login" data-testid="login-open" className={linkClass}>
                        ログイン
                    </Link>
                    <Link href="/register" data-testid="register-open" className={linkClass}>
                        アカウント登録
                    </Link>
                </nav>
                {mode === 'login' ? <LoginForm /> : <RegisterForm />}
            </main>
        </div>
    );
}

function LoginForm() {
    return (
        <Form noValidate action="/login" method="post" className="space-y-4 rounded border border-slate-200 bg-white p-5">
            {({ errors, processing }) => (
                <>
                    <h2 className="text-lg font-semibold">ログイン</h2>
                    <FormError errors={errors} />
                    <Field id="login-email" label="メールアドレス">
                        <input id="login-email" data-testid="login-email" name="email" type="email" autoComplete="email" className={inputClass} />
                    </Field>
                    <Field id="login-password" label="パスワード">
                        <input
                            id="login-password"
                            data-testid="login-password"
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            className={inputClass}
                        />
                    </Field>
                    <button type="submit" data-testid="login-submit" disabled={processing} className={buttonClass}>
                        ログイン
                    </button>
                </>
            )}
        </Form>
    );
}

function RegisterForm() {
    return (
        <Form noValidate action="/register" method="post" className="space-y-4 rounded border border-slate-200 bg-white p-5">
            {({ errors, processing }) => (
                <>
                    <h2 className="text-lg font-semibold">アカウント登録</h2>
                    <FormError errors={errors} />
                    <Field id="register-name" label="名前">
                        <input id="register-name" data-testid="register-name" name="name" type="text" autoComplete="name" className={inputClass} />
                    </Field>
                    <Field id="register-email" label="メールアドレス">
                        <input id="register-email" data-testid="register-email" name="email" type="email" autoComplete="email" className={inputClass} />
                    </Field>
                    <Field id="register-password" label="パスワード">
                        <input
                            id="register-password"
                            data-testid="register-password"
                            name="password"
                            type="password"
                            autoComplete="new-password"
                            className={inputClass}
                        />
                    </Field>
                    <button type="submit" data-testid="register-submit" disabled={processing} className={buttonClass}>
                        登録する
                    </button>
                </>
            )}
        </Form>
    );
}
