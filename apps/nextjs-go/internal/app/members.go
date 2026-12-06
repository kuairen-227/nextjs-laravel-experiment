package app

import (
	"net/http"
	"time"
)

type Member struct {
	UserID   string    `json:"userId"`
	Name     string    `json:"name"`
	Email    string    `json:"email,omitempty"` // オーナーにのみ表示
	Role     string    `json:"role"`
	JoinedAt time.Time `json:"joinedAt"`
}

func (c *Ctx) loadMembers(projectID string, withEmail bool) ([]Member, error) {
	rows, err := c.DB.Query(c.R.Context(), `
		SELECT u.id, u.name, u.email, pm.role, pm.joined_at
		FROM project_members pm JOIN users u ON u.id = pm.user_id
		WHERE pm.project_id = $1
		ORDER BY (pm.role = 'owner') DESC, pm.joined_at, u.id`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Member{}
	for rows.Next() {
		var m Member
		if err := rows.Scan(&m.UserID, &m.Name, &m.Email, &m.Role, &m.JoinedAt); err != nil {
			return nil, err
		}
		if !withEmail {
			m.Email = ""
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func listMembers(c *Ctx) {
	p, ok := c.memberProject()
	if !ok {
		return
	}
	ms, err := c.loadMembers(p.ID, p.Role == "owner")
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"project": p, "members": ms})
}

func addMember(c *Ctx) {
	p, ok := c.ownerProject()
	if !ok {
		return
	}
	var req struct {
		Email string `json:"email"`
	}
	if !readJSON(c.W, c.R, &req) {
		return
	}
	email := trimmed(req.Email)
	if email == "" {
		fail(c.W, http.StatusUnprocessableEntity, "メールアドレスを入力してください", map[string]string{"email": "メールアドレスを入力してください"})
		return
	}
	var uid string
	err := c.DB.QueryRow(c.R.Context(), `SELECT id FROM users WHERE lower(email) = lower($1)`, email).Scan(&uid)
	if err != nil {
		fail(c.W, http.StatusUnprocessableEntity, "登録されていないメールアドレスです", map[string]string{"email": "登録されていないメールアドレスです"})
		return
	}
	tag, err := c.DB.Exec(c.R.Context(),
		`INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`, p.ID, uid)
	if err != nil {
		serverError(c.W, err)
		return
	}
	if tag.RowsAffected() == 0 {
		fail(c.W, http.StatusUnprocessableEntity, "既にメンバーとして追加されています", map[string]string{"email": "既にメンバーとして追加されています"})
		return
	}
	ms, err := c.loadMembers(p.ID, true)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusCreated, map[string]any{"members": ms})
}

func removeMember(c *Ctx) {
	p, ok := c.ownerProject()
	if !ok {
		return
	}
	uid := c.PathValue("userId")
	var role string
	err := c.DB.QueryRow(c.R.Context(), `SELECT role FROM project_members WHERE project_id=$1 AND user_id=$2`, p.ID, uid).Scan(&role)
	if err != nil {
		notFound(c.W)
		return
	}
	if role == "owner" {
		fail(c.W, http.StatusUnprocessableEntity, "オーナーをメンバーから削除することはできません", nil)
		return
	}
	tx, err := c.DB.Begin(c.R.Context())
	if err != nil {
		serverError(c.W, err)
		return
	}
	defer tx.Rollback(c.R.Context())
	// 担当中のIssueは未割当に戻す。作成物・コメントは保持（作者は「元メンバー」表示）。
	if _, err = tx.Exec(c.R.Context(),
		`UPDATE issues SET assignee_id = NULL, updated_at = now() WHERE project_id = $1 AND assignee_id = $2`, p.ID, uid); err == nil {
		_, err = tx.Exec(c.R.Context(), `DELETE FROM project_members WHERE project_id = $1 AND user_id = $2`, p.ID, uid)
	}
	if err == nil {
		err = tx.Commit(c.R.Context())
	}
	if err != nil {
		serverError(c.W, err)
		return
	}
	ms, err := c.loadMembers(p.ID, true)
	if err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"members": ms})
}

var (
	MemberList   = Authed(listMembers)
	MemberAdd    = Authed(addMember)
	MemberRemove = Authed(removeMember)
)
