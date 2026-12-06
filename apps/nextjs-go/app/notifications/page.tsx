"use client";

import { useRouter } from "next/navigation";
import { api } from "../lib/api";
import { fmtJst } from "../lib/format";
import type { Notification } from "../lib/types";
import { useResource } from "../lib/useResource";
import { Protected } from "../components/Session";
import { FormError, Loading } from "../components/ui";

export default function NotificationsPage() {
  return (
    <Protected>
      <NotificationsView />
    </Protected>
  );
}

function NotificationsView() {
  const router = useRouter();
  const { data, loading, error } = useResource<{ notifications: Notification[] }>("/api/notifications");
  if (loading && !data) return <Loading />;
  if (!data) return <FormError message={error} />;

  // 通知を開く操作で既読にしてから対象Issueへ移動する
  async function open(n: Notification) {
    try {
      await api(`/api/notifications/${n.id}/read`, { method: "POST" });
    } finally {
      router.push(`/projects/${n.projectId}/issues/${n.issueId}`);
    }
  }

  return (
    <div>
      <h1>通知</h1>
      <div data-testid="notification-list">
        {data.notifications.length === 0 ? (
          <div data-testid="empty-state" className="card">
            <p>通知はありません。</p>
            <p>担当しているIssueにコメントが付くと、ここに通知が表示されます。</p>
          </div>
        ) : (
          <ul className="list">
            {data.notifications.map((n) => (
              <li key={n.id} data-testid="notification-item" data-id={n.id} data-read={n.read ? "true" : "false"}>
                <a
                  className="item"
                  href={`/projects/${n.projectId}/issues/${n.issueId}`}
                  aria-label={`${n.read ? "既読" : "未読"}: ${n.issueTitle ? `「${n.issueTitle}」にコメントがあります` : "Issueへのコメント通知"}`}
                  onClick={(e) => {
                    e.preventDefault();
                    void open(n);
                  }}
                >
                  <span className={`badge ${n.read ? "closed" : "open"}`}>{n.read ? "既読" : "未読"}</span>{" "}
                  <span className={n.read ? "read" : "unread"}>
                    {n.issueTitle ? `「${n.issueTitle}」にコメントがありました` : "担当Issueにコメントがありました"}
                  </span>
                  <div className="muted">
                    {n.projectName ? `${n.projectName} ／ ` : ""}
                    {fmtJst(n.createdAt)}
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
