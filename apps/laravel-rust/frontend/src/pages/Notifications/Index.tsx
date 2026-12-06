import { router } from '@inertiajs/react'

type Item = {
  id: string
  project_id: string
  issue_id: string
  accessible: boolean
  project_name: string | null
  issue_title: string | null
  actor_name: string | null
  created_at: string
  read: boolean
}

export default function Index({ notifications }: { notifications: Item[] }) {
  return (
    <section>
      <h1>通知</h1>
      {notifications.length === 0 ? (
        <div data-testid="empty-state" className="empty">
          <p>通知はまだありません。</p>
          <p>担当しているIssueにコメントが投稿されると、ここに表示されます。</p>
        </div>
      ) : (
        <ul data-testid="notification-list" className="list">
          {notifications.map((n) => (
            <li key={n.id} data-testid="notification-item" data-id={n.id} data-read={n.read ? 'true' : 'false'} className={n.read ? 'read' : 'unread'}>
              {n.accessible ? (
                <a
                  href={`/projects/${n.project_id}/issues/${n.issue_id}`}
                  className="item-title"
                  onClick={(e) => {
                    e.preventDefault()
                    router.post(`/notifications/${n.id}/open`)
                  }}
                >
                  {n.actor_name} さんが「{n.issue_title}」にコメントしました
                </a>
              ) : (
                <span className="item-title">担当していたIssueにコメントが投稿されました（このプロジェクトにはもう参加していないため、詳細は表示できません）</span>
              )}
              {n.accessible && <span className="muted">{n.project_name}</span>}
              <span className="muted">{n.created_at}</span>
              <span className={`badge ${n.read ? '' : 'status-open'}`}>{n.read ? '既読' : '未読'}</span>
              <button
                type="button"
                data-testid="notification-read"
                disabled={n.read}
                onClick={() => router.post(`/notifications/${n.id}/read`)}
              >
                {n.read ? '既読済み' : '既読にする'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
