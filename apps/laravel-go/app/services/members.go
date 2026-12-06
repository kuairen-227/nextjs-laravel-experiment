package services

import (
	"strings"

	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

// ListMembers returns participants: owner first, then members by join time.
func ListMembers(projectID string) ([]models.Member, error) {
	var ms []models.Member
	err := store.DB.Select(&ms, `SELECT m.user_id, u.name, u.email, m.role, m.joined_at
FROM project_memberships m JOIN users u ON u.id = m.user_id
WHERE m.project_id = ?
ORDER BY (m.role = 'Owner') DESC, m.joined_at ASC, m.user_id ASC`, projectID)
	return ms, err
}

// IsParticipant reports whether userID participates in the project.
func IsParticipant(projectID, userID string) bool {
	var n []int
	if err := store.DB.Select(&n, `SELECT count(*) FROM project_memberships WHERE project_id = ? AND user_id = ?`, projectID, userID); err != nil || len(n) == 0 {
		return false
	}
	return n[0] > 0
}

// AddMember adds a registered user (looked up by email, case-insensitive) as a Member.
func AddMember(projectID, rawEmail string) support.Errors {
	errs := support.Errors{}
	email := strings.TrimSpace(rawEmail)
	if email == "" {
		errs.Add("email", "メールアドレスを入力してください。")
		return errs
	}
	var users []models.User
	if err := store.DB.Select(&users, `SELECT * FROM users WHERE lower(email) = lower(?)`, email); err != nil {
		errs.Add("form", "メンバーを追加できませんでした。")
		return errs
	}
	if len(users) == 0 {
		errs.Add("email", "このメールアドレスのユーザーは登録されていません。")
		return errs
	}
	if IsParticipant(projectID, users[0].ID) {
		errs.Add("email", "このユーザーは既にプロジェクトに参加しています。")
		return errs
	}
	if err := store.DB.Insert(`INSERT INTO project_memberships (project_id, user_id, role) VALUES (?, ?, 'Member')`, projectID, users[0].ID); err != nil {
		errs.Add("email", "このユーザーは既にプロジェクトに参加しています。")
	}
	return errs
}

// RemoveMember removes a non-owner member; their issues become unassigned. Authored content is kept.
func RemoveMember(projectID, userID string) support.Errors {
	errs := support.Errors{}
	var ms []models.Member
	if err := store.DB.Select(&ms, `SELECT m.user_id, u.name, u.email, m.role, m.joined_at FROM project_memberships m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? AND m.user_id = ?`, projectID, userID); err != nil || len(ms) == 0 {
		errs.Add("form", "メンバーが見つかりません。")
		return errs
	}
	if ms[0].Role == models.RoleOwner {
		errs.Add("form", "オーナーはメンバーから削除できません。")
		return errs
	}
	err := store.Transaction(func(tx store.Executor) error {
		if _, err := tx.Update(`UPDATE issues SET assignee_id = NULL, updated_at = now() WHERE project_id = ? AND assignee_id = ?`, projectID, userID); err != nil {
			return err
		}
		_, err := tx.Delete(`DELETE FROM project_memberships WHERE project_id = ? AND user_id = ? AND role = 'Member'`, projectID, userID)
		return err
	})
	if err != nil {
		errs.Add("form", "メンバーを削除できませんでした。")
	}
	return errs
}
