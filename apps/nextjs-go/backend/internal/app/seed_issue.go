package app

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

func seedIssue(ctx context.Context, tx pgx.Tx, projectID, createdBy, id, title, desc, status string, assignee *string, at time.Time) error {
	_, err := tx.Exec(ctx, `INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
		id, projectID, title, desc, status, createdBy, assignee, at)
	return err
}
