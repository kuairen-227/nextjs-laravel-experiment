import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { buttonClass, FormError, inputClass, Layout } from '../../components/Layout';

export default function Register() {
    const form = useForm({ name: '', email: '', password: '' });

    function submit(e: FormEvent) {
        e.preventDefault();
        form.post('/register');
    }

    return (
        <Layout>
            <h1 className="mb-4 text-2xl font-bold">新規登録</h1>
            <FormError errors={form.errors} />
            <form noValidate onSubmit={submit} className="flex max-w-sm flex-col gap-3">
                <label>
                    名前
                    <input
                        data-testid="register-name"
                        className={inputClass}
                        value={form.data.name}
                        onChange={(e) => form.setData('name', e.target.value)}
                    />
                </label>
                <label>
                    メールアドレス
                    <input
                        data-testid="register-email"
                        type="email"
                        className={inputClass}
                        value={form.data.email}
                        onChange={(e) => form.setData('email', e.target.value)}
                    />
                </label>
                <label>
                    パスワード
                    <input
                        data-testid="register-password"
                        type="password"
                        className={inputClass}
                        value={form.data.password}
                        onChange={(e) => form.setData('password', e.target.value)}
                    />
                </label>
                <button type="submit" data-testid="register-submit" className={buttonClass} disabled={form.processing}>
                    登録する
                </button>
            </form>
        </Layout>
    );
}
