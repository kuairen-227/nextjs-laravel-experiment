use serde::Serialize;

use crate::models::{Issue, IssueStatus, Project, Role, User};
use crate::support::time::jst;

#[derive(Serialize)]
pub struct UserRef {
    pub id: u64,
    pub name: String,
}

impl From<&User> for UserRef {
    fn from(user: &User) -> Self {
        UserRef { id: user.id, name: user.name.clone() }
    }
}

#[derive(Serialize)]
pub struct ProjectView {
    pub id: u64,
    pub name: String,
    pub description: Option<String>,
    pub owner: Option<UserRef>,
    pub role: Role,
}

impl ProjectView {
    pub fn new(project: &Project, role: Role) -> Self {
        ProjectView {
            id: project.id,
            name: project.name.clone(),
            description: project.description.clone(),
            owner: project.owner.try_loaded().map(UserRef::from),
            role,
        }
    }
}

#[derive(Serialize)]
pub struct IssueView {
    pub id: u64,
    pub title: String,
    pub description: Option<String>,
    pub status: IssueStatus,
    pub created_by: AuthorView,
    pub created_at: String,
    pub updated_at: String,
}

/// An issue's author; `former` marks someone who has since left the project.
#[derive(Serialize)]
pub struct AuthorView {
    pub name: String,
    pub former: bool,
}

impl IssueView {
    pub fn new(issue: &Issue, participants: &[u64]) -> Self {
        let author = issue.created_by.try_loaded();

        IssueView {
            id: issue.id,
            title: issue.title.clone(),
            description: issue.description.clone(),
            status: issue.status,
            created_by: AuthorView {
                name: author.map(|user| user.name.clone()).unwrap_or_default(),
                former: !participants.contains(&issue.created_by_id),
            },
            created_at: jst(issue.created_at),
            updated_at: jst(issue.updated_at),
        }
    }
}
