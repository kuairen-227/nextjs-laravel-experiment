package app

import (
	"net/http"
	"time"
)

type Notification struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	Read        bool      `json:"read"`
	CreatedAt   time.Time `json:"createdAt"`
	ProjectID   string    `json:"projectId"`
	IssueID     string    `json:"issueId"`
	ProjectName *string   `json:"projectName"` // 退会済みプロジェクトの情報は返さない
	IssueTitle  *string   `json:"issueTitle"`
}

const notificationSelect = `
	SELECT n.id, n.kind, n.read_at IS NOT NULL, n.created_at, i.project_id, i.id,
	       CASE WHEN pm.user_id IS NULL THEN NULL ELSE p.name END,
	       CASE WHEN pm.user_id IS NULL THEN NULL ELSE i.title END
	FROM notifications n
	JOIN issues i ON i.id = n.issue_id
	JOIN projects p ON p.id = i.project_id
	LEFT JOIN project_members pm ON pm.project_id = i.project_id AND pm.user_id = n.recipient_id`

func listNotifications(c *Ctx) {
	rows, err := c.DB.Query(c.R.Context(), notificationSelect+` WHERE n.recipient_id = $1 ORDER BY n.created_at DESC, n.id DESC`, c.User.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	defer rows.Close()
	out := []Notification{}
	for rows.Next() {
		var n Notification
		if err := rows.Scan(&n.ID, &n.Kind, &n.Read, &n.CreatedAt, &n.ProjectID, &n.IssueID, &n.ProjectName, &n.IssueTitle); err != nil {
			serverError(c.W, err)
			return
		}
		out = append(out, n)
	}
	if rows.Err() != nil {
		serverError(c.W, rows.Err())
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"notifications": out})
}

// readNotification marks the notification as read (recipient only) and returns its target.
func readNotification(c *Ctx) {
	tag, err := c.DB.Exec(c.R.Context(),
		`UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND recipient_id = $2`,
		c.PathValue("notificationId"), c.User.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	if tag.RowsAffected() == 0 {
		notFound(c.W)
		return
	}
	var n Notification
	err = c.DB.QueryRow(c.R.Context(), notificationSelect+` WHERE n.id = $1 AND n.recipient_id = $2`, c.PathValue("notificationId"), c.User.ID).
		Scan(&n.ID, &n.Kind, &n.Read, &n.CreatedAt, &n.ProjectID, &n.IssueID, &n.ProjectName, &n.IssueTitle)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"notification": n})
}

var (
	NotificationList = Authed(listNotifications)
	NotificationRead = Authed(readNotification)
)
