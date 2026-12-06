package app

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// LabelPalette は全構成共通の固定パレット（色の16進コード）。
var LabelPalette = []string{"#d73a4a", "#e99695", "#fbca04", "#0e8a16", "#1d76db", "#5319e7", "#6a737d", "#c5def5"}

func validColor(c string) bool {
	if c == "" {
		return true
	}
	for _, p := range LabelPalette {
		if p == c {
			return true
		}
	}
	return false
}

type labelJSON struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Color string `json:"color"`
}

func (s *Server) handleLabelPalette(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, LabelPalette)
}

func (s *Server) handleListLabels(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	rows, err := s.db.Query(r.Context(), `SELECT id, name, color FROM labels WHERE project_id=$1 ORDER BY lower(name), id`, pid)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []labelJSON{}
	for rows.Next() {
		var l labelJSON
		if err := rows.Scan(&l.ID, &l.Name, &l.Color); err != nil {
			serverError(w, err)
			return
		}
		out = append(out, l)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// handleCreateLabel: 参加者ならラベルを作成できる。名前は前後空白除去・1〜50文字・プロジェクト内で大文字小文字を区別せず一意。
func (s *Server) handleCreateLabel(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	var in struct {
		Name  string `json:"name"`
		Color string `json:"color"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	fe := FieldErrors{}
	name := checkRequired(fe, "name", "ラベル名", in.Name, 1, 50)
	color := strings.TrimSpace(in.Color)
	if !validColor(color) {
		fe["color"] = "色はパレットから選択してください。"
	}
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	id := newID("lbl")
	_, err := s.db.Exec(r.Context(), `INSERT INTO labels (id, project_id, name, color) VALUES ($1,$2,$3,$4)`, id, pid, name, color)
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			writeValidation(w, FieldErrors{"name": "同じ名前のラベルが既に存在します。"})
			return
		}
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, labelJSON{ID: id, Name: name, Color: color})
}

// handleDeleteLabel: ラベルを削除する。Issueとの付与関係も外部キーのカスケードで削除される。
func (s *Server) handleDeleteLabel(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	tag, err := s.db.Exec(r.Context(), `DELETE FROM labels WHERE project_id=$1 AND id=$2`, pid, r.PathValue("lid"))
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

// handleAttachLabel: IssueにラベルJを付与する。ラベルは同一プロジェクトのものに限る。
func (s *Server) handleAttachLabel(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	iid := r.PathValue("iid")
	if ex, err := s.issueExists(r, pid, iid); err != nil {
		serverError(w, err)
		return
	} else if !ex {
		notFound(w)
		return
	}
	var in struct {
		LabelID string `json:"labelId"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	var one int
	err := s.db.QueryRow(r.Context(), `SELECT 1 FROM labels WHERE id=$1 AND project_id=$2`, in.LabelID, pid).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		writeValidation(w, FieldErrors{"labelId": "このプロジェクトのラベルを選択してください。"})
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	if _, err := s.db.Exec(r.Context(), `INSERT INTO issue_labels (issue_id, label_id, project_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, iid, in.LabelID, pid); err != nil {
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

func (s *Server) handleDetachLabel(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	iid := r.PathValue("iid")
	if ex, err := s.issueExists(r, pid, iid); err != nil {
		serverError(w, err)
		return
	} else if !ex {
		notFound(w)
		return
	}
	if _, err := s.db.Exec(r.Context(), `DELETE FROM issue_labels WHERE project_id=$1 AND issue_id=$2 AND label_id=$3`, pid, iid, r.PathValue("lid")); err != nil {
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

type historyJSON struct {
	ID        string     `json:"id"`
	From      string     `json:"from"`
	To        string     `json:"to"`
	ChangedBy personJSON `json:"changedBy"`
	ChangedAt string     `json:"changedAt"`
}

// handleStatusHistory: 状態変更履歴を新しい順に返す。
func (s *Server) handleStatusHistory(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	iid := r.PathValue("iid")
	if ex, err := s.issueExists(r, pid, iid); err != nil {
		serverError(w, err)
		return
	} else if !ex {
		notFound(w)
		return
	}
	rows, err := s.db.Query(r.Context(), `
		SELECT h.id, h.from_status, h.to_status, h.changed_by, u.name, (m.user_id IS NULL), h.changed_at
		FROM issue_status_history h
		JOIN users u ON u.id = h.changed_by
		LEFT JOIN project_memberships m ON m.project_id = $2 AND m.user_id = h.changed_by
		WHERE h.issue_id = $1
		ORDER BY h.changed_at DESC, h.id DESC`, iid, pid)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []historyJSON{}
	for rows.Next() {
		var h historyJSON
		var t time.Time
		if err := rows.Scan(&h.ID, &h.From, &h.To, &h.ChangedBy.ID, &h.ChangedBy.Name, &h.ChangedBy.Former, &t); err != nil {
			serverError(w, err)
			return
		}
		h.ChangedAt = ts(t)
		out = append(out, h)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}
