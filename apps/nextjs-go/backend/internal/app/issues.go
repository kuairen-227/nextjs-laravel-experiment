package app

import (
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type personJSON struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Former bool   `json:"former"` // 現在プロジェクト参加者でない（元メンバー）
}

type issueJSON struct {
	ID          string     `json:"id"`
	ProjectID   string     `json:"projectId"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Status      string     `json:"status"`
	CreatedBy   personJSON `json:"createdBy"`
	CreatedAt   string     `json:"createdAt"`
	UpdatedAt   string     `json:"updatedAt"`
}

// issueSelect は Issue を取得する共通SELECT句。 $1 = project_id。
const issueSelect = `
	SELECT i.id, i.project_id, i.title, i.description, i.status,
	       i.created_by, cu.name, (cm.user_id IS NULL),
	       i.created_at, i.updated_at
	FROM issues i
	JOIN users cu ON cu.id = i.created_by
	LEFT JOIN project_memberships cm ON cm.project_id = i.project_id AND cm.user_id = i.created_by
`

func scanIssue(row pgx.Row) (issueJSON, error) {
	var it issueJSON
	var c, u time.Time
	err := row.Scan(&it.ID, &it.ProjectID, &it.Title, &it.Description, &it.Status,
		&it.CreatedBy.ID, &it.CreatedBy.Name, &it.CreatedBy.Former, &c, &u)
	it.CreatedAt, it.UpdatedAt = ts(c), ts(u)
	return it, err
}

func (s *Server) loadIssue(r *http.Request, pid, iid string) (issueJSON, error) {
	return scanIssue(s.db.QueryRow(r.Context(), issueSelect+` WHERE i.project_id=$1 AND i.id=$2`, pid, iid))
}

func (s *Server) handleListIssues(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	rows, err := s.db.Query(r.Context(), issueSelect+` WHERE i.project_id=$1 ORDER BY i.updated_at DESC, i.id DESC`, pid)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []issueJSON{}
	for rows.Next() {
		it, err := scanIssue(rows)
		if err != nil {
			serverError(w, err)
			return
		}
		out = append(out, it)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}

type issueReq struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Status      string `json:"status"`
}

func validateIssue(in issueReq, statusRequired bool) (issueReq, FieldErrors) {
	fe := FieldErrors{}
	out := issueReq{}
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
	return out, fe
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
	v, fe := validateIssue(in, false)
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	id := newID("iss")
	if _, err := s.db.Exec(r.Context(), `INSERT INTO issues (id, project_id, title, description, status, created_by) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, pid, v.Title, v.Description, v.Status, userFrom(r).ID); err != nil {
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
	v, fe := validateIssue(in, true)
	if len(fe) > 0 {
		// 対象が存在しない場合は検証より先に404としたいので存在確認する。
		if _, err := s.loadIssue(r, pid, iid); errors.Is(err, pgx.ErrNoRows) {
			notFound(w)
			return
		}
		writeValidation(w, fe)
		return
	}
	// 値が変わった場合のみ updated_at を更新する。
	tag, err := s.db.Exec(r.Context(), `
		UPDATE issues SET
		  title=$3, description=$4, status=$5,
		  updated_at = CASE WHEN (title, description, status) IS DISTINCT FROM ($3::text, $4::text, $5::text) THEN now() ELSE updated_at END
		WHERE project_id=$1 AND id=$2`, pid, iid, v.Title, v.Description, v.Status)
	if err != nil {
		serverError(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		notFound(w)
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
