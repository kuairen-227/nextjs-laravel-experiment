package services

import (
	"strings"

	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

// PageSize is the number of issues per page.
const PageSize = 20

const issueSelect = `SELECT i.id, i.project_id, i.title, i.description, i.status, i.created_by_id, cu.name AS creator_name,
  (cm.user_id IS NULL) AS creator_former, i.assignee_id, au.name AS assignee_name, i.created_at, i.updated_at
FROM issues i
JOIN users cu ON cu.id = i.created_by_id
LEFT JOIN project_memberships cm ON cm.project_id = i.project_id AND cm.user_id = i.created_by_id
LEFT JOIN users au ON au.id = i.assignee_id`

// IssueFilter narrows an issue listing.
type IssueFilter struct {
	Query      string // keywords (space separated, AND), matched against title and description
	Status     string // "", Open or Closed
	AssigneeID string // a user id ("" = any)
	Unassigned bool   // only issues without an assignee (takes precedence over AssigneeID)
	LabelID    string // only issues carrying this label ("" = any)
	Page       int
}

// likeEscape escapes LIKE metacharacters so symbols are searched literally.
func likeEscape(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return r.Replace(s)
}

// ListIssues returns one page of a project's issues (updated desc, id desc) plus the total count.
// The returned page is clamped to the valid range.
func ListIssues(projectID string, f IssueFilter) (issues []models.Issue, total int, page int, err error) {
	where := ` WHERE i.project_id = ?`
	args := []any{projectID}
	for _, w := range strings.Fields(f.Query) {
		where += ` AND (i.title ILIKE ? ESCAPE '\' OR i.description ILIKE ? ESCAPE '\')`
		pat := "%" + likeEscape(w) + "%"
		args = append(args, pat, pat)
	}
	if f.Status == models.StatusOpen || f.Status == models.StatusClosed {
		where += ` AND i.status = ?`
		args = append(args, f.Status)
	}
	if f.Unassigned {
		where += ` AND i.assignee_id IS NULL`
	} else if f.AssigneeID != "" {
		where += ` AND i.assignee_id = ?`
		args = append(args, f.AssigneeID)
	}
	if f.LabelID != "" {
		where += ` AND EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id = i.id AND il.label_id = ?)`
		args = append(args, f.LabelID)
	}
	var cnt []int
	if err = store.DB.Select(&cnt, `SELECT count(*) FROM issues i`+where, args...); err != nil {
		return nil, 0, 1, err
	}
	total = cnt[0]
	page = f.Page
	if last := (total + PageSize - 1) / PageSize; page > last {
		page = last
	}
	if page < 1 {
		page = 1
	}
	args = append(args, PageSize, (page-1)*PageSize)
	err = store.DB.Select(&issues, issueSelect+where+` ORDER BY i.updated_at DESC, i.id DESC LIMIT ? OFFSET ?`, args...)
	return issues, total, page, err
}

// GetIssue returns an issue only if it belongs to the given project (nil otherwise).
func GetIssue(projectID, issueID string) *models.Issue {
	var is []models.Issue
	if err := store.DB.Select(&is, issueSelect+` WHERE i.id = ? AND i.project_id = ?`, issueID, projectID); err != nil || len(is) == 0 {
		return nil
	}
	return &is[0]
}

// validateIssue checks fields. assignee "" means unassigned; otherwise it must currently participate.
func validateIssue(projectID, title, description, status, assignee string) (string, string, string, *string, support.Errors) {
	errs := support.Errors{}
	title = errs.Text("title", "タイトル", title, 1, 200)
	description = errs.Text("description", "説明", description, 0, 5000)
	if status != models.StatusOpen && status != models.StatusClosed {
		errs.Add("status", "状態が正しくありません。")
	}
	var a *string
	if assignee = strings.TrimSpace(assignee); assignee != "" {
		if !IsParticipant(projectID, assignee) {
			errs.Add("assignee", "担当者はプロジェクトのメンバーから選択してください。")
		} else {
			a = &assignee
		}
	}
	return title, description, status, a, errs
}

// CreateIssue creates an issue authored by userID.
func CreateIssue(projectID, userID, title, description, status, assignee string) (*models.Issue, support.Errors) {
	if status == "" {
		status = models.StatusOpen
	}
	title, description, status, a, errs := validateIssue(projectID, title, description, status, assignee)
	if errs.Any() {
		return nil, errs
	}
	id := support.NewID()
	if err := store.DB.Insert(`INSERT INTO issues (id, project_id, title, description, status, created_by_id, assignee_id) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		id, projectID, title, description, status, userID, a); err != nil {
		errs.Add("form", "Issueを作成できませんでした。")
		return nil, errs
	}
	return GetIssue(projectID, id), nil
}

func sameAssignee(cur, next *string) bool {
	if cur == nil || next == nil {
		return cur == nil && next == nil
	}
	return *cur == *next
}

// UpdateIssue updates fields; updated_at only moves when title/description/status/assignee changed.
// A status change and its history row are written in one transaction.
func UpdateIssue(issue *models.Issue, userID, title, description, status, assignee string) support.Errors {
	title, description, status, a, errs := validateIssue(issue.ProjectID, title, description, status, assignee)
	if errs.Any() {
		return errs
	}
	if title == issue.Title && description == issue.Description && status == issue.Status && sameAssignee(issue.AssigneeID, a) {
		return errs
	}
	err := store.Transaction(func(tx store.Executor) error {
		if _, err := tx.Update(`UPDATE issues SET title = ?, description = ?, status = ?, assignee_id = ?, updated_at = now() WHERE id = ? AND project_id = ?`,
			title, description, status, a, issue.ID, issue.ProjectID); err != nil {
			return err
		}
		if status != issue.Status {
			return tx.Insert(`INSERT INTO issue_status_histories (id, issue_id, from_status, to_status, changed_by_id) VALUES (?, ?, ?, ?, ?)`,
				support.NewID(), issue.ID, issue.Status, status, userID)
		}
		return nil
	})
	if err != nil {
		errs.Add("form", "Issueを更新できませんでした。")
	}
	return errs
}

// ListStatusHistory returns an issue's status changes, newest first.
func ListStatusHistory(issueID string) ([]models.StatusHistory, error) {
	var hs []models.StatusHistory
	err := store.DB.Select(&hs, `SELECT h.id, h.from_status, h.to_status, h.changed_by_id, u.name AS changer_name,
  (m.user_id IS NULL) AS changer_former, h.changed_at
FROM issue_status_histories h
JOIN issues i ON i.id = h.issue_id
JOIN users u ON u.id = h.changed_by_id
LEFT JOIN project_memberships m ON m.project_id = i.project_id AND m.user_id = h.changed_by_id
WHERE h.issue_id = ? ORDER BY h.changed_at DESC, h.seq DESC`, issueID)
	return hs, err
}

// DeleteIssue removes an issue of the project (comments are removed by FK cascade).
func DeleteIssue(projectID, issueID string) error {
	_, err := store.DB.Delete(`DELETE FROM issues WHERE id = ? AND project_id = ?`, issueID, projectID)
	return err
}
