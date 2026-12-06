package services

import (
	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

// ListComments returns an issue's comments oldest first.
func ListComments(issueID string) ([]models.Comment, error) {
	var cs []models.Comment
	err := store.DB.Select(&cs, `SELECT c.id, c.issue_id, c.author_id, u.name AS author_name,
  (m.user_id IS NULL) AS author_former, c.body, c.created_at
FROM comments c
JOIN issues i ON i.id = c.issue_id
JOIN users u ON u.id = c.author_id
LEFT JOIN project_memberships m ON m.project_id = i.project_id AND m.user_id = c.author_id
WHERE c.issue_id = ?
ORDER BY c.created_at ASC, c.id ASC`, issueID)
	return cs, err
}

// AddComment posts a comment by a participant. It does not touch the issue's updated_at.
func AddComment(issue *models.Issue, userID, body string) (*models.Comment, support.Errors) {
	errs := support.Errors{}
	body = errs.Text("body", "コメント", body, 1, 2000)
	if errs.Any() {
		return nil, errs
	}
	if !IsParticipant(issue.ProjectID, userID) {
		errs.Add("form", "コメントを投稿できません。")
		return nil, errs
	}
	c := &models.Comment{ID: support.NewID(), IssueID: issue.ID, AuthorID: userID, Body: body}
	err := store.Transaction(func(tx store.Executor) error {
		if err := tx.Insert(`INSERT INTO comments (id, issue_id, author_id, body) VALUES (?, ?, ?, ?)`, c.ID, issue.ID, userID, body); err != nil {
			return err
		}
		// Notify the current assignee (not the author, not when unassigned): one notification per comment.
		return tx.Insert(`INSERT INTO notifications (id, recipient_id, kind, issue_id, comment_id)
SELECT ?, i.assignee_id, 'comment', i.id, ? FROM issues i
WHERE i.id = ? AND i.assignee_id IS NOT NULL AND i.assignee_id <> ?`, support.NewID(), c.ID, issue.ID, userID)
	})
	if err != nil {
		errs.Add("form", "コメントを投稿できませんでした。")
		return nil, errs
	}
	return c, nil
}
