package app

import (
	"net/http"
	"time"
)

type notificationJSON struct {
	ID        string  `json:"id"`
	Kind      string  `json:"kind"`
	CreatedAt string  `json:"createdAt"`
	ReadAt    *string `json:"readAt"`
	// Accessible は受信者が現在も対象プロジェクトの参加者かどうか。
	// false の場合、プロジェクト名・Issue名・投稿者などの情報は返さない（漏えい防止）。
	Accessible     bool    `json:"accessible"`
	ProjectID      *string `json:"projectId"`
	ProjectName    *string `json:"projectName"`
	IssueID        *string `json:"issueId"`
	IssueTitle     *string `json:"issueTitle"`
	CommentBy      *string `json:"commentBy"`
	CommentExcerpt *string `json:"commentExcerpt"`
}

// handleListNotifications はログインユーザー本人宛ての通知のみを新しい順に返す。
func (s *Server) handleListNotifications(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `
		SELECT n.id, n.kind, n.created_at, n.read_at,
		       (m.user_id IS NOT NULL) AS accessible,
		       CASE WHEN m.user_id IS NOT NULL THEN p.id END,
		       CASE WHEN m.user_id IS NOT NULL THEN p.name END,
		       CASE WHEN m.user_id IS NOT NULL THEN i.id END,
		       CASE WHEN m.user_id IS NOT NULL THEN i.title END,
		       CASE WHEN m.user_id IS NOT NULL THEN au.name END,
		       CASE WHEN m.user_id IS NOT NULL THEN left(c.body, 80) END
		FROM notifications n
		JOIN issues i ON i.id = n.issue_id
		JOIN projects p ON p.id = i.project_id
		JOIN comments c ON c.id = n.comment_id
		JOIN users au ON au.id = c.author_id
		LEFT JOIN project_memberships m ON m.project_id = p.id AND m.user_id = n.recipient_id
		WHERE n.recipient_id = $1
		ORDER BY n.created_at DESC, n.id DESC`, userFrom(r).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []notificationJSON{}
	for rows.Next() {
		var n notificationJSON
		var created time.Time
		var read *time.Time
		if err := rows.Scan(&n.ID, &n.Kind, &created, &read, &n.Accessible, &n.ProjectID, &n.ProjectName, &n.IssueID, &n.IssueTitle, &n.CommentBy, &n.CommentExcerpt); err != nil {
			serverError(w, err)
			return
		}
		n.CreatedAt = ts(created)
		if read != nil {
			v := ts(*read)
			n.ReadAt = &v
		}
		out = append(out, n)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// handleReadNotification は本人宛ての通知を既読にする。他人の通知・不存在は同じ404。既読済みなら何もしない。
func (s *Server) handleReadNotification(w http.ResponseWriter, r *http.Request) {
	tag, err := s.db.Exec(r.Context(), `UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id=$1 AND recipient_id=$2`, r.PathValue("nid"), userFrom(r).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		notFound(w)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
