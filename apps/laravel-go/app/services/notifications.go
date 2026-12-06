package services

import (
	"goravel/app/models"
	"goravel/app/store"
)

const notificationSelect = `SELECT n.id, n.issue_id, i.project_id, i.title AS issue_title, cu.name AS commenter_name,
  (cm.user_id IS NULL) AS commenter_former,
  EXISTS (SELECT 1 FROM project_memberships pm WHERE pm.project_id = i.project_id AND pm.user_id = n.recipient_id) AS can_open,
  n.created_at, n.read_at
FROM notifications n
JOIN issues i ON i.id = n.issue_id
LEFT JOIN comments c ON c.id = n.comment_id
LEFT JOIN users cu ON cu.id = c.author_id
LEFT JOIN project_memberships cm ON cm.project_id = i.project_id AND cm.user_id = c.author_id`

// ListNotifications returns the user's own notifications, newest first.
func ListNotifications(userID string) ([]models.Notification, error) {
	var ns []models.Notification
	err := store.DB.Select(&ns, notificationSelect+` WHERE n.recipient_id = ? ORDER BY n.seq DESC`, userID)
	return ns, err
}

// GetNotification returns the notification only for its recipient (nil otherwise).
func GetNotification(userID, id string) *models.Notification {
	var ns []models.Notification
	if err := store.DB.Select(&ns, notificationSelect+` WHERE n.id = ? AND n.recipient_id = ?`, id, userID); err != nil || len(ns) == 0 {
		return nil
	}
	return &ns[0]
}

// MarkRead marks the recipient's notification as read (idempotent). Returns false if not theirs.
func MarkRead(userID, id string) bool {
	n, err := store.DB.Update(`UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = ? AND recipient_id = ?`, id, userID)
	return err == nil && n > 0
}
