package models

import (
	"context"
	"time"

	"go.laravel.com/model"
)

const (
	StatusOpen   = "Open"
	StatusClosed = "Closed"
)

type Issue struct {
	ID          int64     `json:"id"`
	ProjectID   int64     `json:"project_id"`
	Title       string    `json:"title"`
	Description *string   `json:"description"`
	Status      string    `json:"status"`
	CreatedBy   int64     `json:"created_by"`
	AssigneeID  *int64    `json:"assignee_id"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type Comment struct {
	ID        int64     `json:"id"`
	IssueID   int64     `json:"issue_id"`
	UserID    int64     `json:"user_id"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func FindIssue(ctx context.Context, projectID int64, id string) (Issue, error) {
	return model.Query[Issue]().WhereEq("project_id", projectID).Find(ctx, id)
}
