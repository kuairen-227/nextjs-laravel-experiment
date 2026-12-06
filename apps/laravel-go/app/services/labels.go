package services

import (
	"strings"

	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

// LabelPalette is the fixed colour palette shared by all configurations (confirmed by the parent session): value = hex code.
var LabelPalette = []struct{ Key, Name, Hex string }{
	{"#d73a4a", "赤", "#d73a4a"},
	{"#e99695", "桃", "#e99695"},
	{"#fbca04", "黄", "#fbca04"},
	{"#0e8a16", "緑", "#0e8a16"},
	{"#1d76db", "青", "#1d76db"},
	{"#5319e7", "紫", "#5319e7"},
	{"#6a737d", "灰", "#6a737d"},
	{"#c5def5", "水色", "#c5def5"},
}

func validColor(c string) bool {
	if c == "" {
		return true
	}
	for _, p := range LabelPalette {
		if p.Key == c {
			return true
		}
	}
	return false
}

// ListLabels returns the project's labels ordered by name.
func ListLabels(projectID string) ([]models.Label, error) {
	var ls []models.Label
	err := store.DB.Select(&ls, `SELECT id, project_id, name, color FROM labels WHERE project_id = ? ORDER BY lower(name), id`, projectID)
	return ls, err
}

// GetLabel returns a label only if it belongs to the project (nil otherwise).
func GetLabel(projectID, labelID string) *models.Label {
	var ls []models.Label
	if err := store.DB.Select(&ls, `SELECT id, project_id, name, color FROM labels WHERE id = ? AND project_id = ?`, labelID, projectID); err != nil || len(ls) == 0 {
		return nil
	}
	return &ls[0]
}

// CreateLabel creates a label; names are unique per project ignoring case.
func CreateLabel(projectID, name, color string) support.Errors {
	errs := support.Errors{}
	name = errs.Text("name", "ラベル名", name, 1, 50)
	color = strings.TrimSpace(color)
	if !validColor(color) {
		errs.Add("color", "色が正しくありません。")
	}
	if errs.Any() {
		return errs
	}
	var n []int
	if err := store.DB.Select(&n, `SELECT count(*) FROM labels WHERE project_id = ? AND lower(name) = lower(?)`, projectID, name); err != nil {
		errs.Add("form", "ラベルを作成できませんでした。")
		return errs
	}
	if n[0] > 0 {
		errs.Add("name", "同じ名前のラベルが既にあります。")
		return errs
	}
	if err := store.DB.Insert(`INSERT INTO labels (id, project_id, name, color) VALUES (?, ?, ?, ?)`, support.NewID(), projectID, name, color); err != nil {
		errs.Add("name", "同じ名前のラベルが既にあります。")
	}
	return errs
}

// DeleteLabel removes a label (issue attachments are removed by cascade).
func DeleteLabel(projectID, labelID string) error {
	_, err := store.DB.Delete(`DELETE FROM labels WHERE id = ? AND project_id = ?`, labelID, projectID)
	return err
}

// IssueLabels returns labels per issue id for the given issues.
func IssueLabels(issueIDs []string) (map[string][]models.Label, error) {
	out := map[string][]models.Label{}
	if len(issueIDs) == 0 {
		return out, nil
	}
	ph := strings.TrimSuffix(strings.Repeat("?,", len(issueIDs)), ",")
	args := make([]any, len(issueIDs))
	for i, id := range issueIDs {
		args[i] = id
	}
	var rows []models.IssueLabel
	err := store.DB.Select(&rows, `SELECT il.issue_id, l.id, l.project_id, l.name, l.color
FROM issue_labels il JOIN labels l ON l.id = il.label_id
WHERE il.issue_id IN (`+ph+`) ORDER BY lower(l.name), l.id`, args...)
	for _, r := range rows {
		out[r.IssueID] = append(out[r.IssueID], r.Label)
	}
	return out, err
}

// AttachLabel attaches a label of the same project to the issue (idempotent).
func AttachLabel(issue *models.Issue, labelID string) support.Errors {
	errs := support.Errors{}
	if GetLabel(issue.ProjectID, labelID) == nil {
		errs.Add("label", "ラベルが見つかりません。")
		return errs
	}
	if err := store.DB.Insert(`INSERT INTO issue_labels (issue_id, label_id) VALUES (?, ?) ON CONFLICT DO NOTHING`, issue.ID, labelID); err != nil {
		errs.Add("form", "ラベルを付与できませんでした。")
	}
	return errs
}

// DetachLabel removes a label from the issue.
func DetachLabel(issue *models.Issue, labelID string) error {
	_, err := store.DB.Delete(`DELETE FROM issue_labels WHERE issue_id = ? AND label_id = ?`, issue.ID, labelID)
	return err
}
