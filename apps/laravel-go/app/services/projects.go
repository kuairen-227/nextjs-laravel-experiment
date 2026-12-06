package services

import (
	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

const projectSelect = `SELECT p.id, p.name, p.description, p.owner_id, o.name AS owner_name, m.role, p.created_at, p.updated_at
FROM projects p
JOIN project_memberships m ON m.project_id = p.id AND m.user_id = ?
JOIN users o ON o.id = p.owner_id`

// ListProjects returns the projects the user participates in.
func ListProjects(userID string) ([]models.Project, error) {
	var ps []models.Project
	err := store.DB.Select(&ps, projectSelect+` ORDER BY p.created_at DESC, p.id DESC`, userID)
	return ps, err
}

// GetProject returns the project only if userID participates in it (nil otherwise).
func GetProject(projectID, userID string) *models.Project {
	var ps []models.Project
	if err := store.DB.Select(&ps, projectSelect+` WHERE p.id = ?`, userID, projectID); err != nil || len(ps) == 0 {
		return nil
	}
	return &ps[0]
}

func validateProject(name, description string) (string, string, support.Errors) {
	errs := support.Errors{}
	name = errs.Text("name", "プロジェクト名", name, 1, 100)
	description = errs.Text("description", "説明", description, 0, 1000)
	return name, description, errs
}

// CreateProject creates a project owned by userID (with Owner membership).
func CreateProject(userID, name, description string) (*models.Project, support.Errors) {
	name, description, errs := validateProject(name, description)
	if errs.Any() {
		return nil, errs
	}
	id := support.NewID()
	err := store.Transaction(func(tx store.Executor) error {
		if err := tx.Insert(`INSERT INTO projects (id, name, description, owner_id) VALUES (?, ?, ?, ?)`, id, name, description, userID); err != nil {
			return err
		}
		err := tx.Insert(`INSERT INTO project_memberships (project_id, user_id, role) VALUES (?, ?, 'Owner')`, id, userID)
		return err
	})
	if err != nil {
		errs.Add("form", "プロジェクトを作成できませんでした。")
		return nil, errs
	}
	return GetProject(id, userID), nil
}

// UpdateProject updates name/description. The caller must have verified ownership.
func UpdateProject(projectID, name, description string) support.Errors {
	name, description, errs := validateProject(name, description)
	if errs.Any() {
		return errs
	}
	if _, err := store.DB.Update(`UPDATE projects SET name = ?, description = ?, updated_at = now() WHERE id = ?`, name, description, projectID); err != nil {
		errs.Add("form", "プロジェクトを更新できませんでした。")
	}
	return errs
}

// DeleteProject removes the project; dependent rows are removed by FK cascades.
func DeleteProject(projectID string) error {
	_, err := store.DB.Delete(`DELETE FROM projects WHERE id = ?`, projectID)
	return err
}
