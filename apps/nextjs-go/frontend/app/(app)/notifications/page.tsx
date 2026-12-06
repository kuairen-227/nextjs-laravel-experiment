"use client";

import { useRouter } from "next/navigation";
import { FormError } from "@/components/FormError";
import { Loading } from "@/components/Loading";
import { api, useApi } from "@/lib/api";
import { formatJst } from "@/lib/format";
import type { Notification } from "@/lib/types";

export default function NotificationsPage() {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<Notification[]>("/api/notifications");

  async function markRead(id: string) {
    await api(`/api/notifications/${id}/read`, { method: "POST" });
    await reload();
  }

  async function open(n: Notification) {
    // 通知を開くと既読になる
    await api(`/api/notifications/${n.id}/read`, { method: "POST" });
    router.push(`/projects/${n.projectId}/issues/${n.issueId}`);
  }

  return (
    <>
      <h1>通知</h1>
      {loading && <Loading />}
      {error && <FormError message={error.message} />}
      {data && data.length === 0 && (
        <div className="empty" data-testid="empty-state">
          <p>通知はありません。</p>
          <p>自分が担当のIssueに他のメンバーがコメントすると、ここに通知が届きます。</p>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className="plain" data-testid="notification-list">
          {data.map((n) => (
            <li key={n.id} data-testid="notification-item" data-id={n.id} data-read={n.readAt ? "true" : "false"} className={n.readAt ? "" : "unread"}>
              <div className="row">
                <span className="badge" data-testid="notification-status">{n.readAt ? "既読" : "未読"}</span>
                {n.accessible ? (
                  <button type="button" className="secondary" data-testid="notification-open" onClick={() => open(n)} aria-label={`通知を開く: ${n.issueTitle}`}>
                    {n.issueTitle}
                  </button>
                ) : (
                  <span className="muted">アクセスできなくなったプロジェクトのIssueへの通知です</span>
                )}
                <span style={{ flex: 1 }} />
                {!n.readAt && (
                  <button type="button" className="secondary" data-testid="notification-read" onClick={() => markRead(n.id)}>
                    既読にする
                  </button>
                )}
              </div>
              {n.accessible && (
                <div className="muted">
                  {n.projectName} ／ {n.commentBy} さんがコメントしました: 「{n.commentExcerpt}」
                </div>
              )}
              <div className="muted">{formatJst(n.createdAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
