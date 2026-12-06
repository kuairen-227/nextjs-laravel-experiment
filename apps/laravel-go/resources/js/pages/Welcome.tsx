import { Link } from '@inertiajs/react';
import { Layout } from '../components/Layout';

export default function Welcome() {
    return (
        <Layout>
            <h1 className="mb-4 text-2xl font-bold">Issue Tracker</h1>
            <p className="mb-4">ログインまたは新規登録してください。</p>
            <div className="flex gap-3">
                <Link href="/login" data-testid="login-open" className="rounded border px-3 py-1">
                    ログイン
                </Link>
                <Link href="/register" data-testid="register-open" className="rounded border px-3 py-1">
                    新規登録
                </Link>
            </div>
        </Layout>
    );
}
