import { Layout } from '../components/Layout';

export default function Error({ error }: { error: { status: number; message: string } }) {
    const missing = error.status === 404;

    return (
        <Layout>
            <div data-testid={missing ? 'not-found' : 'error'} className="rounded border p-6">
                <h1 className="text-xl font-bold">
                    {missing ? '見つかりません' : error.status === 403 ? 'アクセスできません' : 'エラーが発生しました'}
                </h1>
                <p className="mt-2 text-slate-600">
                    {error.status === 403
                        ? error.message
                        : missing
                          ? '指定されたページは存在しないか、アクセスできません。'
                          : ''}
                </p>
            </div>
        </Layout>
    );
}
