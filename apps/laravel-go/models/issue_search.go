package models

import (
	"context"
	"strings"

	"go.laravel.com/model"
)

const IssuesPerPage = 20

type IssueFilters struct {
	Q          string `json:"q"`
	Status     string `json:"status"`
	Assignee   int64  `json:"assignee"`
	Unassigned bool   `json:"unassigned"`
	Label      int64  `json:"label"`
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// SearchIssues returns one page of a project's issues, newest update first.
func SearchIssues(ctx context.Context, projectID int64, filters IssueFilters, page int) ([]Issue, int, error) {
	query := model.Query[Issue]().WhereEq("project_id", projectID)

	for _, term := range strings.Fields(filters.Q) {
		pattern := "%" + likeEscaper.Replace(term) + "%"
		query = query.WhereRaw(`(title ILIKE ? ESCAPE '\' OR COALESCE(description, '') ILIKE ? ESCAPE '\')`, pattern, pattern)
	}

	if filters.Status != "" {
		query = query.WhereEq("status", filters.Status)
	}
	if filters.Assignee != 0 {
		query = query.WhereEq("assignee_id", filters.Assignee)
	}
	if filters.Unassigned {
		query = query.WhereNull("assignee_id")
	}
	if filters.Label != 0 {
		query = query.WhereRaw("id IN (SELECT issue_id FROM issue_labels WHERE label_id = ?)", filters.Label)
	}

	total, err := query.Count(ctx)
	if err != nil {
		return nil, 0, err
	}

	issues, err := query.OrderByDesc("updated_at").OrderByDesc("id").
		Limit(IssuesPerPage).Offset((page - 1) * IssuesPerPage).Get(ctx)

	return issues, total, err
}
