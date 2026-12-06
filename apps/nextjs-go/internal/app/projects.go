package app

import (
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type Project struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Role        string    `json:"role"` // owner | member（閲覧者自身の役割）
	OwnerName   string    `json:"ownerName"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

const projectSelect = `
	SELECT p.id, p.name, p.description, pm.role, ou.name, p.created_at, p.updated_at
	FROM projects p
	JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $1
	JOIN users ou ON ou.id = p.owner_id`

func scanProject(row pgx.Row) (Project, error) {
	var p Project
	err := row.Scan(&p.ID, &p.Name, &p.Description, &p.Role, &p.OwnerName, &p.CreatedAt, &p.UpdatedAt)
	return p, err
}

// memberProject loads a project the current user participates in. Missing and
// forbidden projects are indistinguishable (404).
func (c *Ctx) memberProject() (Project, bool) {
	p, err := scanProject(c.DB.QueryRow(c.R.Context(), projectSelect+` WHERE p.id = $2`, c.User.ID, c.PathValue("projectId")))
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(c.W)
		return p, false
	}
	if err != nil {
		serverError(c.W, err)
		return p, false
	}
	return p, true
}

// ownerProject is memberProject plus an ownership check (403 for plain members).
func (c *Ctx) ownerProject() (Project, bool) {
	p, ok := c.memberProject()
	if !ok {
		return p, false
	}
	if p.Role != "owner" {
		forbidden(c.W)
		return p, false
	}
	return p, true
}

func listProjects(c *Ctx) {
	rows, err := c.DB.Query(c.R.Context(), projectSelect+` ORDER BY p.created_at DESC, p.id DESC`, c.User.ID)
	if err != nil {
		serverError(c.W, err)
		return
	}
	defer rows.Close()
	out := []Project{}
	for rows.Next() {
		p, err := scanProject(rows)
		if err != nil {
			serverError(c.W, err)
			return
		}
		out = append(out, p)
	}
	if rows.Err() != nil {
		serverError(c.W, rows.Err())
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"projects": out})
}

type projectReq struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

func (req *projectReq) validate() map[string]string {
	req.Name, req.Description = trimmed(req.Name), trimmed(req.Description)
	f := map[string]string{}
	checkRange(f, "name", "プロジェクト名", req.Name, 1, 100)
	checkRange(f, "description", "説明", req.Description, 0, 1000)
	return f
}

func createProject(c *Ctx) {
	var req projectReq
	if !readJSON(c.W, c.R, &req) {
		return
	}
	if f := req.validate(); len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	id := NewID()
	tx, err := c.DB.Begin(c.R.Context())
	if err != nil {
		serverError(c.W, err)
		return
	}
	defer tx.Rollback(c.R.Context())
	if _, err = tx.Exec(c.R.Context(), `INSERT INTO projects (id, name, description, owner_id) VALUES ($1,$2,$3,$4)`,
		id, req.Name, req.Description, c.User.ID); err == nil {
		_, err = tx.Exec(c.R.Context(), `INSERT INTO project_members (project_id, user_id, role) VALUES ($1,$2,'owner')`, id, c.User.ID)
	}
	if err == nil {
		err = tx.Commit(c.R.Context())
	}
	if err != nil {
		serverError(c.W, err)
		return
	}
	p, err := scanProject(c.DB.QueryRow(c.R.Context(), projectSelect+` WHERE p.id = $2`, c.User.ID, id))
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusCreated, map[string]any{"project": p})
}

func getProject(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p})
}

func updateProject(c *Ctx) {
	p, ok := c.ownerProject()
	if !ok {
		return
	}
	var req projectReq
	if !readJSON(c.W, c.R, &req) {
		return
	}
	if f := req.validate(); len(f) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", f)
		return
	}
	if _, err := c.DB.Exec(c.R.Context(), `UPDATE projects SET name=$2, description=$3, updated_at=now() WHERE id=$1`,
		p.ID, req.Name, req.Description); err != nil {
		serverError(c.W, err)
		return
	}
	p, _ = scanProject(c.DB.QueryRow(c.R.Context(), projectSelect+` WHERE p.id = $2`, c.User.ID, p.ID))
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p})
}

// deleteProject removes the project; issues, comments, labels, memberships, history and
// notifications are removed by ON DELETE CASCADE foreign keys.
func deleteProject(c *Ctx) {
	p, ok := c.ownerProject()
	if !ok {
		return
	}
	if _, err := c.DB.Exec(c.R.Context(), `DELETE FROM projects WHERE id = $1`, p.ID); err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"ok": true})
}

var (
	ProjectList   = Authed(listProjects)
	ProjectCreate = Authed(createProject)
	ProjectGet    = Authed(getProject)
	ProjectUpdate = Authed(updateProject)
	ProjectDelete = Authed(deleteProject)
)
