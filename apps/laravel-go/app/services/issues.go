package services

import (
	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

const issueSelect = `SELECT i.id, i.project_id, i.title, i.description, i.status, i.created_by_id, u.name AS creator_name, i.created_at, i.updated_at
FROM issues i JOIN users u ON u.id = i.created_by_id`

// ListIssues returns the issues of a project, newest update first (id breaks ties).
func ListIssues(projectID string) ([]models.Issue, error) {
	var is []models.Issue
	err := store.DB.Select(&is, issueSelect+` WHERE i.project_id = ? ORDER BY i.updated_at DESC, i.id DESC`, projectID)
	return is, err
}

// GetIssue returns an issue only if it belongs to the given project (nil otherwise).
func GetIssue(projectID, issueID string) *models.Issue {
	var is []models.Issue
	if err := store.DB.Select(&is, issueSelect+` WHERE i.id = ? AND i.project_id = ?`, issueID, projectID); err != nil || len(is) == 0 {
		return nil
	}
	return &is[0]
}

func validateIssue(title, description, status string) (string, string, string, support.Errors) {
	errs := support.Errors{}
	title = errs.Text("title", "タイトル", title, 1, 200)
	description = errs.Text("description", "説明", description, 0, 5000)
	if status != models.StatusOpen && status != models.StatusClosed {
		errs.Add("status", "状態が正しくありません。")
	}
	return title, description, status, errs
}

// CreateIssue creates an Open/Closed issue authored by userID.
func CreateIssue(projectID, userID, title, description, status string) (*models.Issue, support.Errors) {
	if status == "" {
		status = models.StatusOpen
	}
	title, description, status, errs := validateIssue(title, description, status)
	if errs.Any() {
		return nil, errs
	}
	id := support.NewID()
	if err := store.DB.Insert(`INSERT INTO issues (id, project_id, title, description, status, created_by_id) VALUES (?, ?, ?, ?, ?, ?)`,
		id, projectID, title, description, status, userID); err != nil {
		errs.Add("form", "Issueを作成できませんでした。")
		return nil, errs
	}
	return GetIssue(projectID, id), nil
}

// UpdateIssue updates fields; updated_at only moves when something changed.
func UpdateIssue(issue *models.Issue, title, description, status string) support.Errors {
	title, description, status, errs := validateIssue(title, description, status)
	if errs.Any() {
		return errs
	}
	if title == issue.Title && description == issue.Description && status == issue.Status {
		return errs
	}
	if _, err := store.DB.Update(`UPDATE issues SET title = ?, description = ?, status = ?, updated_at = now() WHERE id = ? AND project_id = ?`,
		title, description, status, issue.ID, issue.ProjectID); err != nil {
		errs.Add("form", "Issueを更新できませんでした。")
	}
	return errs
}

// DeleteIssue removes an issue of the project.
func DeleteIssue(projectID, issueID string) error {
	_, err := store.DB.Delete(`DELETE FROM issues WHERE id = ? AND project_id = ?`, issueID, projectID)
	return err
}
