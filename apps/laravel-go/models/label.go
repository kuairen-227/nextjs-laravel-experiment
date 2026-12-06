package models

import (
	"context"
	"time"

	"go.laravel.com/model"
)

// LabelColors is the fixed palette shared by every implementation.
var LabelColors = []string{"#d73a4a", "#e99695", "#fbca04", "#0e8a16", "#1d76db", "#5319e7", "#6a737d", "#c5def5"}

type Label struct {
	ID        int64     `json:"id"`
	ProjectID int64     `json:"project_id"`
	Name      string    `json:"name"`
	Color     string    `json:"color"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type IssueLabel struct {
	ID        int64     `json:"id"`
	IssueID   int64     `json:"issue_id"`
	LabelID   int64     `json:"label_id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type IssueStatusHistory struct {
	ID         int64     `json:"id"`
	IssueID    int64     `json:"issue_id"`
	FromStatus string    `json:"from_status"`
	ToStatus   string    `json:"to_status"`
	ChangedBy  int64     `json:"changed_by"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

type Notification struct {
	ID        int64      `json:"id"`
	UserID    int64      `json:"user_id"`
	Kind      string     `json:"kind"`
	IssueID   int64      `json:"issue_id"`
	CommentID int64      `json:"comment_id"`
	ReadAt    *time.Time `json:"read_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

const NotificationComment = "comment"

// IssueLabelNames returns each issue's labels (id, name, color) keyed by issue ID.
func IssueLabelNames(ctx context.Context, issues []Issue) (map[int64][]Label, error) {
	byIssue := map[int64][]Label{}
	if len(issues) == 0 {
		return byIssue, nil
	}

	ids := make([]int64, 0, len(issues))
	for _, i := range issues {
		ids = append(ids, i.ID)
		byIssue[i.ID] = []Label{}
	}

	links, err := model.Query[IssueLabel]().WhereIn("issue_id", ids).OrderBy("id").Get(ctx)
	if err != nil {
		return nil, err
	}

	labelIDs := make([]int64, 0, len(links))
	for _, l := range links {
		labelIDs = append(labelIDs, l.LabelID)
	}
	if len(labelIDs) == 0 {
		return byIssue, nil
	}

	labels, err := model.Query[Label]().WhereIn("id", labelIDs).Get(ctx)
	if err != nil {
		return nil, err
	}

	byID := map[int64]Label{}
	for _, l := range labels {
		byID[l.ID] = l
	}

	for _, l := range links {
		byIssue[l.IssueID] = append(byIssue[l.IssueID], byID[l.LabelID])
	}

	return byIssue, nil
}
