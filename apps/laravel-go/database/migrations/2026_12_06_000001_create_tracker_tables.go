package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createTrackerTables(ctx context.Context) error {
	err := schema.Create(ctx, "projects", func(table *schema.Blueprint) {
		table.ID()
		table.String("name")
		table.Text("description").Nullable()
		table.ForeignID("owner_id").References("users").RestrictOnDelete()
		table.Timestamps()
	})
	if err != nil {
		return err
	}

	err = schema.Create(ctx, "project_members", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("project_id").Constrained().CascadeOnDelete()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.String("role")
		table.Timestamps()

		table.Unique("project_id", "user_id")
		table.Index("user_id")
	})
	if err != nil {
		return err
	}

	err = schema.Create(ctx, "issues", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("project_id").Constrained().CascadeOnDelete()
		table.String("title")
		table.Text("description").Nullable()
		table.String("status").Default("Open")
		table.ForeignID("created_by").References("users").RestrictOnDelete()
		table.ForeignID("assignee_id").Nullable().References("users").NullOnDelete()
		table.Timestamps()

		table.Index("project_id", "updated_at", "id")
	})
	if err != nil {
		return err
	}

	return schema.Create(ctx, "comments", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("issue_id").Constrained().CascadeOnDelete()
		table.ForeignID("user_id").Constrained().RestrictOnDelete()
		table.Text("body")
		table.Timestamps()

		table.Index("issue_id", "id")
	})
}
