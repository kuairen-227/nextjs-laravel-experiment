package app

import (
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

const formerMember = "元メンバー"

type Person struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Former bool   `json:"former"`
}

type Issue struct {
	ID          string    `json:"id"`
	ProjectID   string    `json:"projectId"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	Author      Person    `json:"author"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

const issueSelect = `
	SELECT i.id, i.project_id, i.title, i.description, i.status,
	       i.created_by, CASE WHEN am.user_id IS NULL THEN '` + formerMember + `' ELSE au.name END, am.user_id IS NULL,
	       i.created_at, i.updated_at
	FROM issues i
	JOIN users au ON au.id = i.created_by
	LEFT JOIN project_members am ON am.project_id = i.project_id AND am.user_id = i.created_by`

func scanIssue(row pgx.Row) (Issue, error) {
	var i Issue
	err := row.Scan(&i.ID, &i.ProjectID, &i.Title, &i.Description, &i.Status,
		&i.Author.ID, &i.Author.Name, &i.Author.Former, &i.CreatedAt, &i.UpdatedAt)
	return i, err
}

// loadIssue loads an issue in the (already authorised) project of the request.
func (c *Ctx) loadIssue(projectID string) (Issue, bool) {
	i, err := scanIssue(c.DB.QueryRow(c.R.Context(), issueSelect+` WHERE i.id = $1 AND i.project_id = $2`,
		c.PathValue("issueId"), projectID))
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(c.W)
		return i, false
	}
	if err != nil {
		serverError(c.W, err)
		return i, false
	}
	return i, true
}

func listIssues(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	rows, err := c.DB.Query(c.R.Context(), issueSelect+` WHERE i.project_id = $1
		ORDER BY i.updated_at DESC, i.created_at DESC, i.id DESC`, p.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	defer rows.Close()
	items := []Issue{}
	for rows.Next() {
		i, err := scanIssue(rows)
		if err != nil {
			serverError(c.W, err)
			return
		}
		items = append(items, i)
	}
	if rows.Err() != nil {
		serverError(c.W, rows.Err())
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p, "issues": items})
}

type issueReq struct {
	Title       *string `json:"title"`
	Description *string `json:"description"`
	Status      *string `json:"status"`
}

func createIssue(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	var req issueReq
	if !readJSON(c.W, c.R, &req) {
		return
	}
	title, desc, status := deref(req.Title), deref(req.Description), "Open"
	if req.Status != nil {
		status = *req.Status
	}
	title, desc = trimmed(title), trimmed(desc)
	f := map[string]string{}
	checkRange(f, "title", "タイトル", title, 1, 200)
	checkRange(f, "description", "説明", desc, 0, 5000)
	if status != "Open" && status != "Closed" {
		f["status"] = "状態が正しくありません"
	}
	if len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	id := NewID()
	if _, err := c.DB.Exec(c.R.Context(),
		`INSERT INTO issues (id, project_id, title, description, status, created_by) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, p.ID, title, desc, status, c.User.ID); err != nil {
		serverError(c.W, err)
		return
	}
	i, err := scanIssue(c.DB.QueryRow(c.R.Context(), issueSelect+` WHERE i.id = $1`, id))
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusCreated, map[string]any{"issue": i})
}

func getIssue(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	i, ok := c.loadIssue(p.ID)
	if !ok {
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p, "issue": i})
}

func updateIssue(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	cur, ok := c.loadIssue(p.ID)
	if !ok {
		return
	}
	var req issueReq
	if !readJSON(c.W, c.R, &req) {
		return
	}
	title, desc, status := cur.Title, cur.Description, cur.Status
	f := map[string]string{}
	if req.Title != nil {
		title = trimmed(*req.Title)
	}
	if req.Description != nil {
		desc = trimmed(*req.Description)
	}
	if req.Status != nil {
		status = *req.Status
	}
	checkRange(f, "title", "タイトル", title, 1, 200)
	checkRange(f, "description", "説明", desc, 0, 5000)
	if status != "Open" && status != "Closed" {
		f["status"] = "状態が正しくありません"
	}
	if len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	if title != cur.Title || desc != cur.Description || status != cur.Status {
		if _, err := c.DB.Exec(c.R.Context(),
			`UPDATE issues SET title=$2, description=$3, status=$4, updated_at=now() WHERE id=$1`,
			cur.ID, title, desc, status); err != nil {
			serverError(c.W, err)
			return
		}
	}
	i, _ := c.loadIssue(p.ID)
	writeJSON(c.W, http.StatusOK, map[string]any{"issue": i})
}

func deleteIssue(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	i, ok := c.loadIssue(p.ID)
	if !ok {
		return
	}
	if _, err := c.DB.Exec(c.R.Context(), `DELETE FROM issues WHERE id = $1`, i.ID); err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"ok": true})
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

var (
	IssueList   = Authed(listIssues)
	IssueCreate = Authed(createIssue)
	IssueGet    = Authed(getIssue)
	IssueUpdate = Authed(updateIssue)
	IssueDelete = Authed(deleteIssue)
)
