import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { buttonClass, FormError, inputClass, Layout } from '../../components/Layout';

export default function Login() {
    const form = useForm({ email: '', password: '' });

    function submit(e: FormEvent) {
        e.preventDefault();
        form.post('/login');
    }

    return (
        <Layout>
            <h1 className="mb-4 text-2xl font-bold">ログイン</h1>
            <FormError errors={form.errors} />
            <form noValidate onSubmit={submit} className="flex max-w-sm flex-col gap-3">
                <label>
                    メールアドレス
                    <input
                        data-testid="login-email"
                        type="email"
                        className={inputClass}
                        value={form.data.email}
                        onChange={(e) => form.setData('email', e.target.value)}
                    />
                </label>
                <label>
                    パスワード
                    <input
                        data-testid="login-password"
                        type="password"
                        className={inputClass}
                        value={form.data.password}
                        onChange={(e) => form.setData('password', e.target.value)}
                    />
                </label>
                <button type="submit" data-testid="login-submit" className={buttonClass} disabled={form.processing}>
                    ログイン
                </button>
            </form>
        </Layout>
    );
}
