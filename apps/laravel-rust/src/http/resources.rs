use serde::Serialize;

use crate::models::{Comment, Issue, IssueStatus, IssueStatusChange, Label, Project, Role, User};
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
    pub assignee: Option<UserRef>,
    pub labels: Vec<LabelView>,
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
            assignee: issue.assignee.try_loaded().and_then(|assignee| assignee.as_ref()).map(UserRef::from),
            labels: issue.labels.try_loaded().map(|labels| labels.iter().map(LabelView::from).collect()).unwrap_or_default(),
            created_at: jst(issue.created_at),
            updated_at: jst(issue.updated_at),
        }
    }
}

#[derive(Serialize)]
pub struct LabelView {
    pub id: u64,
    pub name: String,
    pub color: String,
}

impl From<&Label> for LabelView {
    fn from(label: &Label) -> Self {
        LabelView { id: label.id, name: label.name.clone(), color: label.color.clone() }
    }
}

#[derive(Serialize)]
pub struct StatusChangeView {
    pub id: u64,
    pub from: IssueStatus,
    pub to: IssueStatus,
    pub changed_by: String,
    pub changed_at: String,
}

impl StatusChangeView {
    pub fn new(change: &IssueStatusChange) -> Self {
        StatusChangeView {
            id: change.id,
            from: change.from_status,
            to: change.to_status,
            changed_by: change.changed_by.try_loaded().map(|user| user.name.clone()).unwrap_or_default(),
            changed_at: jst(change.created_at),
        }
    }
}

#[derive(Serialize)]
pub struct CommentView {
    pub id: u64,
    pub body: String,
    pub author: AuthorView,
    pub created_at: String,
}

impl CommentView {
    pub fn new(comment: &Comment, participants: &[u64]) -> Self {
        CommentView {
            id: comment.id,
            body: comment.body.clone(),
            author: AuthorView {
                name: comment.user.try_loaded().map(|user| user.name.clone()).unwrap_or_default(),
                former: !participants.contains(&comment.user_id),
            },
            created_at: jst(comment.created_at),
        }
    }
}

#[derive(Serialize)]
pub struct Paged<T> {
    pub items: Vec<T>,
    pub current_page: u32,
    pub last_page: u32,
    pub total: u64,
}
