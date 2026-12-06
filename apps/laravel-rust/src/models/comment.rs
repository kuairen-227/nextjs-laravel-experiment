use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::{Issue, User};

#[model]
pub struct Comment {
    pub id: u64,
    pub issue_id: u64,
    pub user_id: u64,
    pub body: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub issue: BelongsTo<Issue>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}
