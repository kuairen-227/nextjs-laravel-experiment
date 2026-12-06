package app

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	RoleOwner  = "Owner"
	RoleMember = "Member"
)

type projectJSON struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Role        string `json:"role"`
	OwnerName   string `json:"ownerName"`
	CreatedAt   string `json:"createdAt"`
	UpdatedAt   string `json:"updatedAt"`
}

// memberRole はユーザーのプロジェクト内役割を返す。参加者でなければ ok=false。
func (s *Server) memberRole(ctx context.Context, projectID, userID string) (string, bool, error) {
	var role string
	err := s.db.QueryRow(ctx, `SELECT role FROM project_memberships WHERE project_id=$1 AND user_id=$2`, projectID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	return role, err == nil, err
}

// requireMember は参加者のみ通す。非参加者・不存在は同じ404。
func (s *Server) requireMember(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	pid := r.PathValue("pid")
	role, ok, err := s.memberRole(r.Context(), pid, userFrom(r).ID)
	if err != nil {
		serverError(w, err)
		return "", "", false
	}
	if !ok {
		notFound(w)
		return "", "", false
	}
	return pid, role, true
}

func (s *Server) loadProject(ctx context.Context, pid, userID string) (projectJSON, error) {
	var p projectJSON
	var c, u time.Time
	err := s.db.QueryRow(ctx, `
		SELECT p.id, p.name, p.description, m.role, ow.name, p.created_at, p.updated_at
		FROM projects p
		JOIN project_memberships m ON m.project_id = p.id AND m.user_id = $2
		JOIN users ow ON ow.id = p.owner_id
		WHERE p.id = $1`, pid, userID).Scan(&p.ID, &p.Name, &p.Description, &p.Role, &p.OwnerName, &c, &u)
	p.CreatedAt, p.UpdatedAt = ts(c), ts(u)
	return p, err
}

func (s *Server) handleListProjects(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `
		SELECT p.id, p.name, p.description, m.role, ow.name, p.created_at, p.updated_at
		FROM project_memberships m
		JOIN projects p ON p.id = m.project_id
		JOIN users ow ON ow.id = p.owner_id
		WHERE m.user_id = $1
		ORDER BY p.created_at DESC, p.id DESC`, userFrom(r).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []projectJSON{}
	for rows.Next() {
		var p projectJSON
		var c, u time.Time
		if err := rows.Scan(&p.ID, &p.Name, &p.Description, &p.Role, &p.OwnerName, &c, &u); err != nil {
			serverError(w, err)
			return
		}
		p.CreatedAt, p.UpdatedAt = ts(c), ts(u)
		out = append(out, p)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}

type projectReq struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

func validateProject(in projectReq) (string, string, FieldErrors) {
	fe := FieldErrors{}
	name := checkRequired(fe, "name", "プロジェクト名", in.Name, 1, 100)
	desc := checkOptional(fe, "description", "説明", in.Description, 1000)
	return name, desc, fe
}

func (s *Server) handleCreateProject(w http.ResponseWriter, r *http.Request) {
	var in projectReq
	if !decodeJSON(w, r, &in) {
		return
	}
	name, desc, fe := validateProject(in)
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	u := userFrom(r)
	id := newID("prj")
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		serverError(w, err)
		return
	}
	defer tx.Rollback(r.Context())
	if _, err := tx.Exec(r.Context(), `INSERT INTO projects (id, name, description, owner_id) VALUES ($1,$2,$3,$4)`, id, name, desc, u.ID); err != nil {
		serverError(w, err)
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO project_memberships (project_id, user_id, role) VALUES ($1,$2,'Owner')`, id, u.ID); err != nil {
		serverError(w, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		serverError(w, err)
		return
	}
	p, err := s.loadProject(r.Context(), id, u.ID)
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, p)
}

func (s *Server) handleGetProject(w http.ResponseWriter, r *http.Request) {
	pid, _, ok := s.requireMember(w, r)
	if !ok {
		return
	}
	p, err := s.loadProject(r.Context(), pid, userFrom(r).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// requireOwner はオーナーのみ通す。非参加者は404、一般メンバーは403。
func (s *Server) requireOwner(w http.ResponseWriter, r *http.Request) (string, bool) {
	pid, role, ok := s.requireMember(w, r)
	if !ok {
		return "", false
	}
	if role != RoleOwner {
		forbidden(w)
		return "", false
	}
	return pid, true
}

func (s *Server) handleUpdateProject(w http.ResponseWriter, r *http.Request) {
	pid, ok := s.requireOwner(w, r)
	if !ok {
		return
	}
	var in projectReq
	if !decodeJSON(w, r, &in) {
		return
	}
	name, desc, fe := validateProject(in)
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	if _, err := s.db.Exec(r.Context(), `UPDATE projects SET name=$2, description=$3, updated_at=now() WHERE id=$1`, pid, name, desc); err != nil {
		serverError(w, err)
		return
	}
	p, err := s.loadProject(r.Context(), pid, userFrom(r).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

// handleDeleteProject はプロジェクトと全ての子データを削除する（外部キーの ON DELETE CASCADE）。
func (s *Server) handleDeleteProject(w http.ResponseWriter, r *http.Request) {
	pid, ok := s.requireOwner(w, r)
	if !ok {
		return
	}
	if _, err := s.db.Exec(r.Context(), `DELETE FROM projects WHERE id=$1`, pid); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
