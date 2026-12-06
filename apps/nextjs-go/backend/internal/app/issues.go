package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const pageSize = 20

type personJSON struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Former bool   `json:"former"` // 現在プロジェクト参加者でない（元メンバー）
}

type assigneeJSON struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type issueJSON struct {
	ID          string        `json:"id"`
	ProjectID   string        `json:"projectId"`
	Title       string        `json:"title"`
	Description string        `json:"description"`
	Status      string        `json:"status"`
	CreatedBy   personJSON    `json:"createdBy"`
	Assignee    *assigneeJSON `json:"assignee"`
	Labels      []labelJSON   `json:"labels"`
	CreatedAt   string        `json:"createdAt"`
	UpdatedAt   string        `json:"updatedAt"`
}

// issueSelect は Issue を取得する共通SELECT句。
const issueSelect = `
	SELECT i.id, i.project_id, i.title, i.description, i.status,
	       i.created_by, cu.name, (cm.user_id IS NULL),
	       i.assignee_id, au.name,
	       COALESCE((SELECT json_agg(json_build_object('id', l.id, 'name', l.name, 'color', l.color) ORDER BY lower(l.name), l.id)
	                 FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE il.issue_id = i.id), '[]'::json),
	       i.created_at, i.updated_at
	FROM issues i
	JOIN users cu ON cu.id = i.created_by
	LEFT JOIN project_memberships cm ON cm.project_id = i.project_id AND cm.user_id = i.created_by
	LEFT JOIN users au ON au.id = i.assignee_id
`

func scanIssue(row pgx.Row) (issueJSON, error) {
	var it issueJSON
	var c, u time.Time
	var aid, aname *string
	var labelsRaw []byte
	err := row.Scan(&it.ID, &it.ProjectID, &it.Title, &it.Description, &it.Status,
		&it.CreatedBy.ID, &it.CreatedBy.Name, &it.CreatedBy.Former, &aid, &aname, &labelsRaw, &c, &u)
	if err == nil {
		if jerr := json.Unmarshal(labelsRaw, &it.Labels); jerr != nil {
			err = jerr
		}
	}
	if it.Labels == nil {
		it.Labels = []labelJSON{}
	}
	if aid != nil && aname != nil {
		it.Assignee = &assigneeJSON{ID: *aid, Name: *aname}
	}
	it.CreatedAt, it.UpdatedAt = ts(c), ts(u)
	return it, err
}

func (s *Server) loadIssue(r *http.Request, pid, iid string) (issueJSON, error) {
	return scanIssue(s.db.QueryRow(r.Context(), issueSelect+` WHERE i.project_id=$1 AND i.id=$2`, pid, iid))
}

type issuePage struct {
	Items      []issueJSON `json:"items"`
	Total      int         `json:"total"`
	Page       int         `json:"page"`
	PageSize   int         `json:"pageSize"`
	TotalPages int         `json:"totalPages"`
	Query      string      `json:"q"`
}

// likeEscape は LIKE のメタ文字（% _ \）を通常の文字として扱うためにエスケープする。
func likeEscape(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

func (s *Server) handleListIssues(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	if page < 1 {
		page = 1
	}

	// 条件は常に当該プロジェクトに限定する。検索語は空白区切りのAND、タイトル・説明の部分一致（大小無視）。
	where := []string{"i.project_id = $1"}
	args := []any{pid}
	kw := strings.TrimSpace(q.Get("q"))
	for _, term := range strings.Fields(kw) {
		args = append(args, "%"+likeEscape(term)+"%")
		n := len(args)
		where = append(where, fmt.Sprintf("(i.title ILIKE $%d OR i.description ILIKE $%d)", n, n))
	}
	// Phase 3 の複合検索: 指定された条件は AND で結合する。
	if st := q.Get("status"); st != "" {
		if st != "Open" && st != "Closed" {
			writeValidation(w, FieldErrors{"status": "状態が正しくありません。"})
			return
		}
		args = append(args, st)
		where = append(where, fmt.Sprintf("i.status = $%d", len(args)))
	}
	if a := strings.TrimSpace(q.Get("assignee")); a != "" {
		args = append(args, a)
		where = append(where, fmt.Sprintf("i.assignee_id = $%d", len(args)))
	}
	if q.Get("unassigned") == "1" || q.Get("unassigned") == "true" {
		where = append(where, "i.assignee_id IS NULL")
	}
	for _, lid := range q["label"] {
		if lid = strings.TrimSpace(lid); lid != "" {
			args = append(args, lid)
			where = append(where, fmt.Sprintf("EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id = i.id AND il.label_id = $%d)", len(args)))
		}
	}
	whereSQL := strings.Join(where, " AND ")

	var total int
	if err := s.db.QueryRow(r.Context(), `SELECT count(*) FROM issues i WHERE `+whereSQL, args...).Scan(&total); err != nil {
		serverError(w, err)
		return
	}
	totalPages := (total + pageSize - 1) / pageSize
	if totalPages < 1 {
		totalPages = 1
	}
	if page > totalPages {
		page = totalPages
	}

	// 更新日時の降順。同一日時は id の降順で固定し、ページ間の重複・欠落を防ぐ。
	listArgs := append(append([]any{}, args...), pageSize, (page-1)*pageSize)
	sql := issueSelect + ` WHERE ` + whereSQL +
		fmt.Sprintf(` ORDER BY i.updated_at DESC, i.id DESC LIMIT $%d OFFSET $%d`, len(args)+1, len(args)+2)
	rows, err := s.db.Query(r.Context(), sql, listArgs...)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	items := []issueJSON{}
	for rows.Next() {
		it, err := scanIssue(rows)
		if err != nil {
			serverError(w, err)
			return
		}
		items = append(items, it)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, issuePage{Items: items, Total: total, Page: page, PageSize: pageSize, TotalPages: totalPages, Query: kw})
}

type issueReq struct {
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Status      string  `json:"status"`
	AssigneeID  *string `json:"assigneeId"`
}

// issueInput は検証済みの入力。
type issueInput struct {
	Title, Description, Status string
	AssigneeID                 *string
}

func (s *Server) validateIssue(ctx context.Context, pid string, in issueReq, statusRequired bool) (issueInput, FieldErrors, error) {
	fe := FieldErrors{}
	out := issueInput{}
	out.Title = checkRequired(fe, "title", "タイトル", in.Title, 1, 200)
	out.Description = checkOptional(fe, "description", "説明", in.Description, 5000)
	switch in.Status {
	case "Open", "Closed":
		out.Status = in.Status
	case "":
		if statusRequired {
			fe["status"] = "状態を選択してください。"
		} else {
			out.Status = "Open"
		}
	default:
		fe["status"] = "状態が正しくありません。"
	}
	// 担当者は当該プロジェクトの現参加者に限る。
	if in.AssigneeID != nil && strings.TrimSpace(*in.AssigneeID) != "" {
		aid := strings.TrimSpace(*in.AssigneeID)
		_, isMember, err := s.memberRole(ctx, pid, aid)
		if err != nil {
			return out, fe, err
		}
		if !isMember {
			fe["assigneeId"] = "担当者にはプロジェクトのメンバーを選択してください。"
		} else {
			out.AssigneeID = &aid
		}
	}
	return out, fe, nil
}

func (s *Server) handleCreateIssue(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	var in issueReq
	if !decodeJSON(w, r, &in) {
		return
	}
	v, fe, err := s.validateIssue(r.Context(), pid, in, false)
	if err != nil {
		serverError(w, err)
		return
	}
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	id := newID("iss")
	if _, err := s.db.Exec(r.Context(), `INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		id, pid, v.Title, v.Description, v.Status, userFrom(r).ID, v.AssigneeID); err != nil {
		serverError(w, err)
		return
	}
	it, err := s.loadIssue(r, pid, id)
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, it)
}

func (s *Server) handleGetIssue(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	it, err := s.loadIssue(r, pid, r.PathValue("iid"))
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, it)
}

func (s *Server) handleUpdateIssue(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	iid := r.PathValue("iid")
	var in issueReq
	if !decodeJSON(w, r, &in) {
		return
	}
	// 対象が存在しない場合は検証より先に404とする。
	if ex, err := s.issueExists(r, pid, iid); err != nil {
		serverError(w, err)
		return
	} else if !ex {
		notFound(w)
		return
	}
	v, fe, err := s.validateIssue(r.Context(), pid, in, true)
	if err != nil {
		serverError(w, err)
		return
	}
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	// 更新と状態変更履歴の記録は同一トランザクションで行う。
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		serverError(w, err)
		return
	}
	defer tx.Rollback(r.Context())
	var oldStatus string
	if err := tx.QueryRow(r.Context(), `SELECT status FROM issues WHERE project_id=$1 AND id=$2 FOR UPDATE`, pid, iid).Scan(&oldStatus); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			notFound(w)
			return
		}
		serverError(w, err)
		return
	}
	// 値が変わった場合のみ updated_at を更新する（タイトル・説明・状態・担当者）。
	if _, err := tx.Exec(r.Context(), `
		UPDATE issues SET
		  title=$3, description=$4, status=$5, assignee_id=$6,
		  updated_at = CASE WHEN (title, description, status, assignee_id) IS DISTINCT FROM ($3::text, $4::text, $5::text, $6::text) THEN now() ELSE updated_at END
		WHERE project_id=$1 AND id=$2`, pid, iid, v.Title, v.Description, v.Status, v.AssigneeID); err != nil {
		serverError(w, err)
		return
	}
	// 状態が実際に変わった場合のみ履歴を残す（同一状態への更新では作らない）。
	if oldStatus != v.Status {
		if _, err := tx.Exec(r.Context(), `INSERT INTO issue_status_history (id, issue_id, from_status, to_status, changed_by) VALUES ($1,$2,$3,$4,$5)`,
			newID("hst"), iid, oldStatus, v.Status, userFrom(r).ID); err != nil {
			serverError(w, err)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		serverError(w, err)
		return
	}
	it, err := s.loadIssue(r, pid, iid)
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, it)
}

func (s *Server) handleDeleteIssue(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	tag, err := s.db.Exec(r.Context(), `DELETE FROM issues WHERE project_id=$1 AND id=$2`, pid, r.PathValue("iid"))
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
