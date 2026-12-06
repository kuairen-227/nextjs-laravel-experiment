use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("labels", |table| {
            table.id();
            table.foreign_id("project_id").constrained().cascade_on_delete();
            table.string("name");
            table.string("color");
            table.timestamps();
        })
        .await?;

    tx.query("CREATE UNIQUE INDEX labels_project_id_lower_name_unique ON labels (project_id, lower(name))")
        .statement()
        .await?;

    tx.schema()
        .create("issue_label", |table| {
            table.foreign_id("issue_id").constrained().cascade_on_delete();
            table.foreign_id("label_id").constrained().cascade_on_delete();

            table.unique(["issue_id", "label_id"]);
        })
        .await?;

    tx.schema()
        .create("issue_status_changes", |table| {
            table.id();
            table.foreign_id("issue_id").constrained().cascade_on_delete();
            table.string("from_status");
            table.string("to_status");
            table.foreign_id("changed_by_id").references("users");
            table.timestamps();

            table.index(["issue_id", "id"]);
        })
        .await?;

    tx.schema()
        .create("notifications", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("kind");
            table.foreign_id("issue_id").constrained().cascade_on_delete();
            table.foreign_id("comment_id").constrained().cascade_on_delete();
            table.timestamp("read_at").nullable();
            table.timestamps();

            table.index(["user_id", "id"]);
        })
        .await
}
