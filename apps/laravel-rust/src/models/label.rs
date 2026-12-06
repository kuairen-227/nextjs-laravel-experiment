use laravel::model::model;
use laravel::time::Timestamp;

use crate::models::Project;

/// The fixed colour palette labels are chosen from, in display order.
pub const PALETTE: [(&str, &str); 8] = [
    ("#d73a4a", "赤"),
    ("#e99695", "桃"),
    ("#fbca04", "黄"),
    ("#0e8a16", "緑"),
    ("#1d76db", "青"),
    ("#5319e7", "紫"),
    ("#6a737d", "灰"),
    ("#c5def5", "水色"),
];

#[model]
pub struct Label {
    pub id: u64,
    pub project_id: u64,
    pub name: String,
    pub color: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl Label {
    pub async fn find_in(project: &Project, id: u64) -> laravel::Result<Option<Label>> {
        Label::first_where(Label::id.eq(id) & Label::project_id.eq(project.id)).await
    }
}
