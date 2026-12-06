package app

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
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
	Assignee    *Person   `json:"assignee"`
	Labels      []Label   `json:"labels"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

const issueSelect = `
	SELECT i.id, i.project_id, i.title, i.description, i.status,
	       i.created_by, CASE WHEN am.user_id IS NULL THEN '` + formerMember + `' ELSE au.name END, am.user_id IS NULL,
	       i.assignee_id, asg.name,
	       i.created_at, i.updated_at
	FROM issues i
	JOIN users au ON au.id = i.created_by
	LEFT JOIN project_members am ON am.project_id = i.project_id AND am.user_id = i.created_by
	LEFT JOIN users asg ON asg.id = i.assignee_id`

func scanIssue(row pgx.Row) (Issue, error) {
	var i Issue
	var aid, aname *string
	err := row.Scan(&i.ID, &i.ProjectID, &i.Title, &i.Description, &i.Status,
		&i.Author.ID, &i.Author.Name, &i.Author.Former, &aid, &aname, &i.CreatedAt, &i.UpdatedAt)
	if aid != nil && aname != nil {
		i.Assignee = &Person{ID: *aid, Name: *aname}
	}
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

const pageSize = 20

// escapeLike escapes LIKE metacharacters so that symbols are searched literally.
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func listIssues(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	qv := c.R.URL.Query()
	where := []string{"i.project_id = $1"}
	args := []any{p.ID}
	arg := func(v any) string {
		args = append(args, v)
		return "$" + strconv.Itoa(len(args))
	}
	// キーワード: 空白区切りの全語を含む（タイトルまたは説明、大文字小文字無視、AND）
	for _, term := range strings.Fields(qv.Get("q")) {
		ph := arg("%" + likeEscaper.Replace(term) + "%")
		where = append(where, "(i.title ILIKE "+ph+" ESCAPE '\\' OR i.description ILIKE "+ph+" ESCAPE '\\')")
	}
	// Phase 3 複合検索: 指定された条件はすべてAND結合
	if st := qv.Get("status"); st != "" {
		where = append(where, "i.status = "+arg(st))
	}
	if a := qv.Get("assignee"); a != "" {
		where = append(where, "i.assignee_id = "+arg(a))
	}
	if qv.Get("unassigned") == "1" {
		where = append(where, "i.assignee_id IS NULL")
	}
	if l := qv.Get("label"); l != "" {
		where = append(where, "EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id = i.id AND il.label_id = "+arg(l)+")")
	}
	cond := strings.Join(where, " AND ")

	var total int
	if err := c.DB.QueryRow(c.R.Context(), `SELECT count(*) FROM issues i WHERE `+cond, args...).Scan(&total); err != nil {
		serverError(c.W, err)
		return
	}
	page, _ := strconv.Atoi(qv.Get("page"))
	if page < 1 {
		page = 1
	}
	rows, err := c.DB.Query(c.R.Context(), issueSelect+` WHERE `+cond+`
		ORDER BY i.updated_at DESC, i.created_at DESC, i.id DESC
		LIMIT `+strconv.Itoa(pageSize)+` OFFSET `+strconv.Itoa((page-1)*pageSize), args...)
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
	if err := c.attachLabels(items); err != nil {
		serverError(c.W, err)
		return
	}
	totalPages := (total + pageSize - 1) / pageSize
	if totalPages < 1 {
		totalPages = 1
	}
	writeJSON(c.W, http.StatusOK, map[string]any{
		"project": p, "issues": items,
		"page": page, "pageSize": pageSize, "total": total, "totalPages": totalPages,
	})
}

// optString distinguishes an absent JSON field from an explicit null/empty value.
type optString struct {
	Set bool
	Val *string
}

func (o *optString) UnmarshalJSON(b []byte) error {
	o.Set = true
	if string(b) == "null" {
		return nil
	}
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return err
	}
	if s != "" {
		o.Val = &s
	}
	return nil
}

// isMember reports whether the user currently participates in the project.
func (c *Ctx) isMember(projectID, userID string) (bool, error) {
	var ok bool
	err := c.DB.QueryRow(c.R.Context(),
		`SELECT EXISTS (SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2)`, projectID, userID).Scan(&ok)
	return ok, err
}

type issueReq struct {
	Title       *string   `json:"title"`
	Description *string   `json:"description"`
	Status      *string   `json:"status"`
	AssigneeID  optString `json:"assigneeId"`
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
	if req.AssigneeID.Val != nil {
		if ok, err := c.isMember(p.ID, *req.AssigneeID.Val); err != nil {
			serverError(c.W, err)
			return
		} else if !ok {
			f["assigneeId"] = "担当者はプロジェクトのメンバーから選択してください"
		}
	}
	if len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	id := NewID()
	if _, err := c.DB.Exec(c.R.Context(),
		`INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		id, p.ID, title, desc, status, c.User.ID, req.AssigneeID.Val); err != nil {
		serverError(c.W, err)
		return
	}
	i, err := scanIssue(c.DB.QueryRow(c.R.Context(), issueSelect+` WHERE i.id = $1`, id))
	if err != nil {
		serverError(c.W, err)
		return
	}
	i.Labels = []Label{}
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
	one := []Issue{i}
	if err := c.attachLabels(one); err != nil {
		serverError(c.W, err)
		return
	}
	i = one[0]
	comments, err := c.loadComments(i.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	history, err := c.loadHistory(i.ID, p.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p, "issue": i, "comments": comments, "history": history})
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
	var assignee *string
	if cur.Assignee != nil {
		assignee = &cur.Assignee.ID
	}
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
	if req.AssigneeID.Set {
		assignee = req.AssigneeID.Val
	}
	checkRange(f, "title", "タイトル", title, 1, 200)
	checkRange(f, "description", "説明", desc, 0, 5000)
	if status != "Open" && status != "Closed" {
		f["status"] = "状態が正しくありません"
	}
	assigneeChanged := (assignee == nil) != (cur.Assignee == nil) || (assignee != nil && cur.Assignee != nil && *assignee != cur.Assignee.ID)
	if assigneeChanged && assignee != nil {
		if ok, err := c.isMember(p.ID, *assignee); err != nil {
			serverError(c.W, err)
			return
		} else if !ok {
			f["assigneeId"] = "担当者はプロジェクトのメンバーから選択してください"
		}
	}
	if len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	if title != cur.Title || desc != cur.Description || status != cur.Status || assigneeChanged {
		// Issue更新と状態履歴の記録は同一トランザクション（同一状態への更新は履歴を作らない）
		tx, err := c.DB.Begin(c.R.Context())
		if err != nil {
			serverError(c.W, err)
			return
		}
		defer tx.Rollback(c.R.Context())
		_, err = tx.Exec(c.R.Context(),
			`UPDATE issues SET title=$2, description=$3, status=$4, assignee_id=$5, updated_at=now() WHERE id=$1`,
			cur.ID, title, desc, status, assignee)
		if err == nil && status != cur.Status {
			_, err = tx.Exec(c.R.Context(),
				`INSERT INTO issue_status_history (id, issue_id, from_status, to_status, changed_by) VALUES ($1,$2,$3,$4,$5)`,
				NewID(), cur.ID, cur.Status, status, c.User.ID)
		}
		if err == nil {
			err = tx.Commit(c.R.Context())
		}
		if err != nil {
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
