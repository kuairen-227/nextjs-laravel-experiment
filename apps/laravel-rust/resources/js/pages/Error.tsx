import { Link } from '@inertiajs/react';

interface Props {
    error: { status: number; message: string };
}

export default function Error({ error }: Props) {
    const missing = error.status === 404;

    return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
            <main className="space-y-3 text-center">
                <p className="text-sm text-slate-500">{error.status}</p>
                <h1 data-testid={missing ? 'not-found' : 'server-error'} className="text-xl font-semibold">
                    {missing ? '見つかりません' : 'エラーが発生しました'}
                </h1>
                <Link href="/" className="text-blue-700 underline">
                    プロジェクト一覧へ戻る
                </Link>
            </main>
        </div>
    );
}
