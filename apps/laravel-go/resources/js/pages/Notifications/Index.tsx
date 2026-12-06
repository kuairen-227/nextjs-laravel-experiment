import { Link } from '@inertiajs/react';
import { EmptyState, Layout } from '../../components/Layout';

type Item = { id: number; read: boolean; createdAt: string; title: string | null };

export default function Index({ notifications }: { notifications: Item[] }) {
    return (
        <Layout>
            <h1 className="mb-4 text-2xl font-bold">通知</h1>
            <div data-testid="notification-list">
                {notifications.length === 0 && <EmptyState>通知はありません。</EmptyState>}
                <ul className="flex flex-col gap-2">
                    {notifications.map((n) => (
                        <li key={n.id}>
                            <Link
                                href={`/notifications/${n.id}`}
                                data-testid="notification-item"
                                data-id={n.id}
                                data-read={n.read ? 'true' : 'false'}
                                aria-label={`${n.read ? '既読' : '未読'}: ${n.title ?? 'Issue'}へのコメント`}
                                className="block rounded border p-3"
                            >
                                <span className="mr-3 rounded bg-slate-200 px-2 text-sm">
                                    {n.read ? '既読' : '未読'}
                                </span>
                                {n.title ?? 'Issue'} にコメントがありました
                                <span className="ml-3 text-sm text-slate-600">{n.createdAt}</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            </div>
        </Layout>
    );
}
