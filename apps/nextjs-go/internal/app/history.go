package app

import "time"

type StatusChange struct {
	ID        string    `json:"id"`
	From      string    `json:"from"`
	To        string    `json:"to"`
	ChangedBy Person    `json:"changedBy"`
	ChangedAt time.Time `json:"changedAt"`
}

// loadHistory returns the status history of an issue, newest first.
func (c *Ctx) loadHistory(issueID, projectID string) ([]StatusChange, error) {
	rows, err := c.DB.Query(c.R.Context(), `
		SELECT h.id, h.from_status, h.to_status, h.changed_by,
		       CASE WHEN m.user_id IS NULL THEN '`+formerMember+`' ELSE u.name END, m.user_id IS NULL, h.changed_at
		FROM issue_status_history h
		JOIN users u ON u.id = h.changed_by
		LEFT JOIN project_members m ON m.project_id = $2 AND m.user_id = h.changed_by
		WHERE h.issue_id = $1
		ORDER BY h.changed_at DESC, h.id DESC`, issueID, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []StatusChange{}
	for rows.Next() {
		var h StatusChange
		if err := rows.Scan(&h.ID, &h.From, &h.To, &h.ChangedBy.ID, &h.ChangedBy.Name, &h.ChangedBy.Former, &h.ChangedAt); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}
