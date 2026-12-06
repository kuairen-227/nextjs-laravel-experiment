package migrations

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

func createPhase3Tables(ctx context.Context) error {
	err := schema.Create(ctx, "labels", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("project_id").Constrained().CascadeOnDelete()
		table.String("name")
		table.String("color")
		table.Timestamps()
	})
	if err != nil {
		return err
	}

	_, err = db.Exec(ctx, "CREATE UNIQUE INDEX labels_project_id_lower_name_unique ON labels (project_id, lower(name))")
	if err != nil {
		return err
	}

	err = schema.Create(ctx, "issue_labels", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("issue_id").Constrained().CascadeOnDelete()
		table.ForeignID("label_id").Constrained().CascadeOnDelete()
		table.Timestamps()

		table.Unique("issue_id", "label_id")
	})
	if err != nil {
		return err
	}

	err = schema.Create(ctx, "issue_status_histories", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("issue_id").Constrained().CascadeOnDelete()
		table.String("from_status")
		table.String("to_status")
		table.ForeignID("changed_by").References("users").RestrictOnDelete()
		table.Timestamps()

		table.Index("issue_id", "id")
	})
	if err != nil {
		return err
	}

	return schema.Create(ctx, "notifications", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("user_id").Constrained().CascadeOnDelete()
		table.String("kind")
		table.ForeignID("issue_id").Constrained().CascadeOnDelete()
		table.ForeignID("comment_id").Constrained().CascadeOnDelete()
		table.Timestamp("read_at").Nullable()
		table.Timestamps()

		table.Index("user_id", "id")
	})
}
