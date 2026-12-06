package app

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type memberJSON struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
	JoinedAt string `json:"joinedAt"`
}

// handleListMembers は参加者（オーナー → メンバーの順）を返す。参加者なら誰でも閲覧できる。
func (s *Server) handleListMembers(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	rows, err := s.db.Query(r.Context(), `
		SELECT u.id, u.name, u.email, m.role, m.joined_at
		FROM project_memberships m JOIN users u ON u.id = m.user_id
		WHERE m.project_id = $1
		ORDER BY (m.role = 'Owner') DESC, m.joined_at, u.id`, pid)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []memberJSON{}
	for rows.Next() {
		var m memberJSON
		var j time.Time
		if err := rows.Scan(&m.ID, &m.Name, &m.Email, &m.Role, &j); err != nil {
			serverError(w, err)
			return
		}
		m.JoinedAt = ts(j)
		out = append(out, m)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// handleAddMember は登録済みユーザーをメールアドレス指定でメンバーに追加する（オーナーのみ）。
func (s *Server) handleAddMember(w http.ResponseWriter, r *http.Request) {
	pid, ok := s.requireOwner(w, r)
	if !ok {
		return
	}
	var in struct {
		Email string `json:"email"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	email := strings.TrimSpace(in.Email)
	if email == "" {
		writeValidation(w, FieldErrors{"email": "メールアドレスを入力してください。"})
		return
	}
	var uid string
	err := s.db.QueryRow(r.Context(), `SELECT id FROM users WHERE lower(email)=lower($1)`, email).Scan(&uid)
	if errors.Is(err, pgx.ErrNoRows) {
		writeValidation(w, FieldErrors{"email": "このメールアドレスのユーザーは登録されていません。"})
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	tag, err := s.db.Exec(r.Context(), `INSERT INTO project_memberships (project_id, user_id, role) VALUES ($1,$2,'Member') ON CONFLICT DO NOTHING`, pid, uid)
	if err != nil {
		serverError(w, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeValidation(w, FieldErrors{"email": "このユーザーは既にプロジェクトに参加しています。"})
		return
	}
	var m memberJSON
	var j time.Time
	if err := s.db.QueryRow(r.Context(), `
		SELECT u.id, u.name, u.email, m.role, m.joined_at
		FROM project_memberships m JOIN users u ON u.id = m.user_id
		WHERE m.project_id=$1 AND m.user_id=$2`, pid, uid).Scan(&m.ID, &m.Name, &m.Email, &m.Role, &j); err != nil {
		serverError(w, err)
		return
	}
	m.JoinedAt = ts(j)
	writeJSON(w, http.StatusCreated, m)
}

// handleRemoveMember はメンバーを外す（オーナーのみ）。オーナー自身は外せない。
// 作成Issue・コメントは保持し、担当中のIssueは未割当に戻す。同一トランザクションで行う。
func (s *Server) handleRemoveMember(w http.ResponseWriter, r *http.Request) {
	pid, ok := s.requireOwner(w, r)
	if !ok {
		return
	}
	uid := r.PathValue("uid")
	role, found, err := s.memberRole(r.Context(), pid, uid)
	if err != nil {
		serverError(w, err)
		return
	}
	if !found {
		notFound(w)
		return
	}
	if role == RoleOwner {
		writeError(w, http.StatusUnprocessableEntity, "owner_not_removable", "オーナーをメンバーから外すことはできません。")
		return
	}
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		serverError(w, err)
		return
	}
	defer tx.Rollback(r.Context())
	if _, err := tx.Exec(r.Context(), `DELETE FROM project_memberships WHERE project_id=$1 AND user_id=$2`, pid, uid); err != nil {
		serverError(w, err)
		return
	}
	// 担当者の変更として更新日時も更新する
	if _, err := tx.Exec(r.Context(), `UPDATE issues SET assignee_id=NULL, updated_at=now() WHERE project_id=$1 AND assignee_id=$2`, pid, uid); err != nil {
		serverError(w, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
