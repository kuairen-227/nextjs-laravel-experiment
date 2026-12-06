import { Link } from '@inertiajs/react';

import { EmptyState } from '../../components/ui';
import App from '../../layouts/App';

type Notification = {
    id: number;
    read: boolean;
    created_at: string;
    issue_title: string | null;
    project_name: string | null;
    commenter: { id: number; name: string } | null;
};

export default function Index({ notifications }: { notifications: Notification[] }) {
    return (
        <App>
            <h1 className="text-2xl font-semibold">通知</h1>
            <ul data-testid="notification-list" className="space-y-2">
                {notifications.length === 0 && (
                    <li>
                        <EmptyState>通知はありません。担当しているIssueにコメントが付くとここに表示されます。</EmptyState>
                    </li>
                )}
                {notifications.map((notification) => (
                    <li key={notification.id}>
                        <Link
                            href={`/notifications/${notification.id}`}
                            data-testid="notification-item"
                            data-id={notification.id}
                            data-read={notification.read ? 'true' : 'false'}
                            aria-label={`${notification.read ? '既読' : '未読'}: ${notification.issue_title ?? 'アクセスできないIssue'}`}
                            className={`block rounded border p-3 ${notification.read ? 'border-slate-200 bg-slate-100' : 'border-blue-300 bg-white font-medium'}`}
                        >
                            <span className="mr-2 text-xs">{notification.read ? '既読' : '未読'}</span>
                            {notification.issue_title
                                ? `${notification.project_name} / ${notification.issue_title} に ${notification.commenter?.name} さんがコメントしました`
                                : 'アクセスできないIssueへのコメント'}
                            <span className="ml-3 text-xs text-slate-500">{notification.created_at}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </App>
    );
}
