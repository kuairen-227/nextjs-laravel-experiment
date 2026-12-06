use laravel::db::{self, Condition};
use laravel::model::{BelongsTo, BelongsToMany, HasMany, model, update};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Comment, IssueStatusChange, Label, Project, User};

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
    pub assignee_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub project: BelongsTo<Project>,
    #[belongs_to(foreign_key = "created_by_id")]
    pub created_by: BelongsTo<User>,
    #[belongs_to]
    pub assignee: BelongsTo<Option<User>>,
    #[has_many]
    pub comments: HasMany<Comment>,
    #[belongs_to_many]
    pub labels: BelongsToMany<Label>,
    #[has_many]
    pub status_changes: HasMany<IssueStatusChange>,
}

impl Issue {
    /// Finds an issue that belongs to the project; anything else is a plain "not found".
    pub async fn find_in(project: &Project, id: u64) -> laravel::Result<Issue> {
        Issue::first_where(Issue::id.eq(id) & Issue::project_id.eq(project.id))
            .await?
            .or_abort(404)
    }

    /// Returns the issues a leaving member was assigned to back to unassigned.
    pub async fn unassign(project: &Project, user_id: u64) -> laravel::Result<()> {
        update!(Issue::query().filter(Issue::project_id.eq(project.id) & Issue::assignee_id.eq(user_id)) {
            assignee_id: None::<u64>,
        })
        .await?;

        Ok(())
    }

    /// Matches issues whose title or description contains the term, ignoring case.
    /// `strpos` compares literally, so `%`, `_` and `\` are ordinary characters.
    pub fn mentions(term: &str) -> Condition {
        let term = term.to_owned();

        db::raw!(
            "(strpos(lower(issues.title), lower({term})) > 0 or strpos(lower(coalesce(issues.description, '')), lower({term})) > 0)"
        )
        .into()
    }
}
