package app

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

type Label struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Color     string    `json:"color"`
	CreatedAt time.Time `json:"createdAt"`
}

// 合意済み固定パレット（この順序・この値）
var palette = map[string]bool{
	"#d73a4a": true, "#e99695": true, "#fbca04": true, "#0e8a16": true,
	"#1d76db": true, "#5319e7": true, "#6a737d": true, "#c5def5": true,
}

func (c *Ctx) loadLabels(projectID string) ([]Label, error) {
	rows, err := c.DB.Query(c.R.Context(),
		`SELECT id, name, color, created_at FROM labels WHERE project_id = $1 ORDER BY lower(name), id`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Label{}
	for rows.Next() {
		var l Label
		if err := rows.Scan(&l.ID, &l.Name, &l.Color, &l.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// labelsByIssue loads the labels of several issues at once.
func labelsByIssue(ctx context.Context, c *Ctx, issueIDs []string) (map[string][]Label, error) {
	out := map[string][]Label{}
	if len(issueIDs) == 0 {
		return out, nil
	}
	rows, err := c.DB.Query(ctx, `
		SELECT il.issue_id, l.id, l.name, l.color, l.created_at
		FROM issue_labels il JOIN labels l ON l.id = il.label_id
		WHERE il.issue_id = ANY($1) ORDER BY lower(l.name), l.id`, issueIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var iid string
		var l Label
		if err := rows.Scan(&iid, &l.ID, &l.Name, &l.Color, &l.CreatedAt); err != nil {
			return nil, err
		}
		out[iid] = append(out[iid], l)
	}
	return out, rows.Err()
}

func (c *Ctx) attachLabels(issues []Issue) error {
	ids := make([]string, len(issues))
	for n := range issues {
		ids[n] = issues[n].ID
		issues[n].Labels = []Label{}
	}
	m, err := labelsByIssue(c.R.Context(), c, ids)
	if err != nil {
		return err
	}
	for n := range issues {
		if ls, ok := m[issues[n].ID]; ok {
			issues[n].Labels = ls
		}
	}
	return nil
}

func listLabels(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	ls, err := c.loadLabels(p.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p, "labels": ls})
}

func createLabel(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	var req struct {
		Name  string `json:"name"`
		Color string `json:"color"`
	}
	if !readJSON(c.W, c.R, &req) {
		return
	}
	name := trimmed(req.Name)
	f := map[string]string{}
	checkRange(f, "name", "ラベル名", name, 1, 50)
	if !palette[req.Color] {
		f["color"] = "色を選択してください"
	}
	if len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	_, err := c.DB.Exec(c.R.Context(), `INSERT INTO labels (id, project_id, name, color) VALUES ($1,$2,$3,$4)`,
		NewID(), p.ID, name, req.Color)
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			fail(c.W, http.StatusUnprocessableEntity, "同じ名前のラベルが既に存在します", map[string]string{"name": "同じ名前のラベルが既に存在します"})
			return
		}
		serverError(c.W, err)
		return
	}
	ls, err := c.loadLabels(p.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusCreated, map[string]any{"labels": ls})
}

// deleteLabel removes the label; its assignments go with it (ON DELETE CASCADE).
func deleteLabel(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	tag, err := c.DB.Exec(c.R.Context(), `DELETE FROM labels WHERE id = $1 AND project_id = $2`, c.PathValue("labelId"), p.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	if tag.RowsAffected() == 0 {
		notFound(c.W)
		return
	}
	ls, err := c.loadLabels(p.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"labels": ls})
}

// setIssueLabels replaces the label set of an issue. All labels must belong to the issue's project.
func setIssueLabels(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	i, ok := c.loadIssue(p.ID)
	if !ok {
		return
	}
	var req struct {
		LabelIDs []string `json:"labelIds"`
	}
	if !readJSON(c.W, c.R, &req) {
		return
	}
	uniq := map[string]bool{}
	ids := []string{}
	for _, id := range req.LabelIDs {
		if !uniq[id] {
			uniq[id] = true
			ids = append(ids, id)
		}
	}
	var found int
	if err := c.DB.QueryRow(c.R.Context(), `SELECT count(*) FROM labels WHERE project_id = $1 AND id = ANY($2)`, p.ID, ids).Scan(&found); err != nil {
		serverError(c.W, err)
		return
	}
	if found != len(ids) {
		fail(c.W, http.StatusUnprocessableEntity, "このプロジェクトのラベルのみ付与できます", nil)
		return
	}
	tx, err := c.DB.Begin(c.R.Context())
	if err != nil {
		serverError(c.W, err)
		return
	}
	defer tx.Rollback(c.R.Context())
	if _, err = tx.Exec(c.R.Context(), `DELETE FROM issue_labels WHERE issue_id = $1 AND NOT (label_id = ANY($2))`, i.ID, ids); err == nil {
		_, err = tx.Exec(c.R.Context(),
			`INSERT INTO issue_labels (issue_id, label_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`, i.ID, ids)
	}
	if err == nil {
		err = tx.Commit(c.R.Context())
	}
	if err != nil {
		serverError(c.W, err)
		return
	}
	m, err := labelsByIssue(c.R.Context(), c, []string{i.ID})
	if err != nil {
		serverError(c.W, err)
		return
	}
	ls := m[i.ID]
	if ls == nil {
		ls = []Label{}
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"labels": ls})
}

var (
	LabelList     = Authed(listLabels)
	LabelCreate   = Authed(createLabel)
	LabelDelete   = Authed(deleteLabel)
	IssueLabelSet = Authed(setIssueLabels)
)
