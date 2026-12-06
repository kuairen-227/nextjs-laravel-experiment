import { Head, Link, router } from '@inertiajs/react'

type Notification = { id: string; projectId: string; issueId: string; issueTitle: string; canOpen: boolean; commenter: string; read: boolean; createdAt: string }

export default function Index({ notifications }: { notifications: Notification[] }) {
  return (
    <div>
      <Head title="通知" />
      <h1>通知</h1>
      {notifications.length === 0 ? (
        <div className="empty" data-testid="empty-state">
          <p>通知はまだありません。</p>
          <p>担当しているIssueにコメントが付くと、ここに表示されます。</p>
        </div>
      ) : (
        <ul className="items" data-testid="notification-list">
          {notifications.map((n) => (
            <li key={n.id} data-testid="notification-item" data-id={n.id} data-read={n.read ? 'true' : 'false'}>
              <div>
                {n.canOpen ? (
                  <Link href={`/notifications/${n.id}/open`}><strong>{n.issueTitle}</strong></Link>
                ) : (
                  <strong>{n.issueTitle}</strong>
                )}
                <div className="muted">{n.commenter}さんがコメントしました ／ {n.createdAt}</div>
              </div>
              <div className="row" style={{ margin: 0 }}>
                <span className={`badge ${n.read ? 'Closed' : 'Open'}`}>{n.read ? '既読' : '未読'}</span>
                {!n.read && (
                  <button type="button" className="secondary" data-testid="notification-read" aria-label={`「${n.issueTitle}」の通知を既読にする`}
                    onClick={() => router.put(`/notifications/${n.id}/read`)}>既読にする</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
