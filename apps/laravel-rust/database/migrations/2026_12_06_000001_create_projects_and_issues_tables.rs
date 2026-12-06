use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("projects", |table| {
            table.id();
            table.string("name");
            table.text("description").nullable();
            table.foreign_id("owner_id").references("users");
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("project_memberships", |table| {
            table.id();
            table.foreign_id("project_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("role");
            table.timestamps();

            table.unique(["project_id", "user_id"]);
        })
        .await?;

    tx.schema()
        .create("issues", |table| {
            table.id();
            table.foreign_id("project_id").constrained().cascade_on_delete();
            table.string("title");
            table.text("description").nullable();
            table.string("status");
            table.foreign_id("created_by_id").references("users");
            table.timestamps();

            table.index(["project_id", "updated_at", "id"]);
        })
        .await
}
