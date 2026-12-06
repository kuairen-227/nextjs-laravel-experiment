package app

import (
	"errors"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

type commentJSON struct {
	ID        string     `json:"id"`
	Body      string     `json:"body"`
	Author    personJSON `json:"author"`
	CreatedAt string     `json:"createdAt"`
}

const commentSelect = `
	SELECT c.id, c.body, c.author_id, au.name, (am.user_id IS NULL), c.created_at
	FROM comments c
	JOIN issues i ON i.id = c.issue_id
	JOIN users au ON au.id = c.author_id
	LEFT JOIN project_memberships am ON am.project_id = i.project_id AND am.user_id = c.author_id
`

func scanComment(row pgx.Row) (commentJSON, error) {
	var c commentJSON
	var t time.Time
	err := row.Scan(&c.ID, &c.Body, &c.Author.ID, &c.Author.Name, &c.Author.Former, &t)
	c.CreatedAt = ts(t)
	return c, err
}

// issueExists は当該プロジェクト内にIssueがあるか確認する（越境防止）。
func (s *Server) issueExists(r *http.Request, pid, iid string) (bool, error) {
	var one int
	err := s.db.QueryRow(r.Context(), `SELECT 1 FROM issues WHERE project_id=$1 AND id=$2`, pid, iid).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (s *Server) handleListComments(w http.ResponseWriter, r *http.Request) {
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
	rows, err := s.db.Query(r.Context(), commentSelect+` WHERE c.issue_id=$1 ORDER BY c.created_at, c.id`, iid)
	if err != nil {
		serverError(w, err)
		return
	}
	defer rows.Close()
	out := []commentJSON{}
	for rows.Next() {
		c, err := scanComment(rows)
		if err != nil {
			serverError(w, err)
			return
		}
		out = append(out, c)
	}
	if rows.Err() != nil {
		serverError(w, rows.Err())
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateComment(w http.ResponseWriter, r *http.Request) {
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
		Body string `json:"body"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	fe := FieldErrors{}
	body := checkRequired(fe, "body", "コメント", in.Body, 1, 2000)
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	id := newID("cmt")
	// コメント投稿ではIssueの更新日時を更新しない。コメントと通知は同一トランザクションで作成する。
	tx, err := s.db.Begin(r.Context())
	if err != nil {
		serverError(w, err)
		return
	}
	defer tx.Rollback(r.Context())
	if _, err := tx.Exec(r.Context(), `INSERT INTO comments (id, issue_id, author_id, body) VALUES ($1,$2,$3,$4)`, id, iid, userFrom(r).ID, body); err != nil {
		serverError(w, err)
		return
	}
	// 担当者がいて、かつ投稿者本人でなければ、担当者宛てに通知を1件作る。
	if _, err := tx.Exec(r.Context(), `
		INSERT INTO notifications (id, recipient_id, kind, issue_id, comment_id)
		SELECT $1, i.assignee_id, 'comment', i.id, $2 FROM issues i
		WHERE i.id = $3 AND i.assignee_id IS NOT NULL AND i.assignee_id <> $4`,
		newID("ntf"), id, iid, userFrom(r).ID); err != nil {
		serverError(w, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		serverError(w, err)
		return
	}
	c, err := scanComment(s.db.QueryRow(r.Context(), commentSelect+` WHERE c.id=$1`, id))
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}
