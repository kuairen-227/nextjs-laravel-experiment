use laravel::model::{BelongsTo, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Project, User};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
pub enum IssueStatus {
    Open,
    Closed,
}

#[model]
pub struct Issue {
    pub id: u64,
    pub project_id: u64,
    pub title: String,
    pub description: Option<String>,
    pub status: IssueStatus,
    pub created_by_id: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub project: BelongsTo<Project>,
    #[belongs_to(foreign_key = "created_by_id")]
    pub created_by: BelongsTo<User>,
}

impl Issue {
    /// Finds an issue that belongs to the project; anything else is a plain "not found".
    pub async fn find_in(project: &Project, id: u64) -> laravel::Result<Issue> {
        Issue::first_where(Issue::id.eq(id) & Issue::project_id.eq(project.id))
            .await?
            .or_abort(404)
    }
}
