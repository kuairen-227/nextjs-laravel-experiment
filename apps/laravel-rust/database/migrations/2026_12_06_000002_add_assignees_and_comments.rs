use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("issues", |table| {
            table.foreign_id("assignee_id").nullable().references("users");
        })
        .await?;

    tx.schema()
        .create("comments", |table| {
            table.id();
            table.foreign_id("issue_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained();
            table.text("body");
            table.timestamps();

            table.index(["issue_id", "id"]);
        })
        .await
}
