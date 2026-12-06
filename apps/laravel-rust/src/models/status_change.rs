use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::{IssueStatus, User};

#[model(table = "issue_status_changes")]
pub struct IssueStatusChange {
    pub id: u64,
    pub issue_id: u64,
    pub from_status: IssueStatus,
    pub to_status: IssueStatus,
    pub changed_by_id: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to(foreign_key = "changed_by_id")]
    pub changed_by: BelongsTo<User>,
}
