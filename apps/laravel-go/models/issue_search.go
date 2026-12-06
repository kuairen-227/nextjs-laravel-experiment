package models

import (
	"context"
	"strings"

	"go.laravel.com/model"
)

const IssuesPerPage = 20

type IssueFilters struct {
	Q string `json:"q"`
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// SearchIssues returns one page of a project's issues, newest update first.
func SearchIssues(ctx context.Context, projectID int64, filters IssueFilters, page int) ([]Issue, int, error) {
	query := model.Query[Issue]().WhereEq("project_id", projectID)

	for _, term := range strings.Fields(filters.Q) {
		pattern := "%" + likeEscaper.Replace(term) + "%"
		query = query.WhereRaw(`(title ILIKE ? ESCAPE '\' OR COALESCE(description, '') ILIKE ? ESCAPE '\')`, pattern, pattern)
	}

	total, err := query.Count(ctx)
	if err != nil {
		return nil, 0, err
	}

	issues, err := query.OrderByDesc("updated_at").OrderByDesc("id").
		Limit(IssuesPerPage).Offset((page - 1) * IssuesPerPage).Get(ctx)

	return issues, total, err
}
