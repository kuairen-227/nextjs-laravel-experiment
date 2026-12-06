package app

import (
	"net/http"
	"time"
)

type Comment struct {
	ID        string    `json:"id"`
	IssueID   string    `json:"issueId"`
	Author    Person    `json:"author"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
}

const commentSelect = `
	SELECT cm.id, cm.issue_id, cm.author_id,
	       CASE WHEN m.user_id IS NULL THEN '` + formerMember + `' ELSE u.name END, m.user_id IS NULL,
	       cm.body, cm.created_at
	FROM comments cm
	JOIN issues i ON i.id = cm.issue_id
	JOIN users u ON u.id = cm.author_id
	LEFT JOIN project_members m ON m.project_id = i.project_id AND m.user_id = cm.author_id`

func (c *Ctx) loadComments(issueID string) ([]Comment, error) {
	rows, err := c.DB.Query(c.R.Context(), commentSelect+` WHERE cm.issue_id = $1 ORDER BY cm.created_at, cm.id`, issueID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Comment{}
	for rows.Next() {
		var cm Comment
		if err := rows.Scan(&cm.ID, &cm.IssueID, &cm.Author.ID, &cm.Author.Name, &cm.Author.Former, &cm.Body, &cm.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, cm)
	}
	return out, rows.Err()
}

func createComment(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	i, ok := c.loadIssue(p.ID)
	if !ok {
		return
	}
	var req struct {
		Body string `json:"body"`
	}
	if !readJSON(c.W, c.R, &req) {
		return
	}
	body := trimmed(req.Body)
	f := map[string]string{}
	checkRange(f, "body", "コメント", body, 1, 2000)
	if len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	id := NewID()
	if _, err := c.DB.Exec(c.R.Context(),
		`INSERT INTO comments (id, issue_id, author_id, body) VALUES ($1,$2,$3,$4)`, id, i.ID, c.User.ID, body); err != nil {
		serverError(c.W, err)
		return
	}
	cm, err := c.loadComments(i.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusCreated, map[string]any{"comments": cm})
}

var CommentCreate = Authed(createComment)
