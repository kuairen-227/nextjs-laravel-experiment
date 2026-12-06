use laravel::inertia::{self, Page, props};
use laravel::model::update;
use laravel::prelude::*;
use serde::Serialize;

use crate::http::resources::UserRef;
use crate::models::{Comment, Issue, Notification, Project, User};
use crate::support::time::jst;

#[derive(Serialize)]
struct NotificationView {
    id: u64,
    read: bool,
    created_at: String,
    issue_title: Option<String>,
    project_name: Option<String>,
    commenter: Option<UserRef>,
}

pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    let notifications = Notification::query()
        .filter(Notification::user_id.eq(user.id))
        .with(Notification::issue.with(Issue::project))
        .with(Notification::comment.with(Comment::user))
        .order_by(Notification::id.desc())
        .get()
        .await?;

    let mut views = Vec::new();

    for notification in &notifications {
        let issue = &notification.issue;
        let reachable = issue.project.has_participant(user.id).await?;

        views.push(NotificationView {
            id: notification.id,
            read: notification.read_at.is_some(),
            created_at: jst(notification.created_at),
            issue_title: reachable.then(|| issue.title.clone()),
            project_name: reachable.then(|| issue.project.name.clone()),
            commenter: reachable.then(|| UserRef::from(&*notification.comment.user)),
        });
    }

    Ok(inertia::render("Notifications/Index", props! { notifications => views }))
}

/// Opening a notification marks it read and moves on to its issue.
pub async fn show(
    Authenticated(user): Authenticated<User>,
    Params(id): Params<u64>,
) -> laravel::Result<Redirect> {
    let mut notification = Notification::first_where(Notification::id.eq(id) & Notification::user_id.eq(user.id))
        .await?
        .or_abort(404)?;

    if notification.read_at.is_none() {
        update!(notification { read_at: laravel::now() }).await?;
    }

    let issue = Issue::find_or_fail(notification.issue_id).await?;
    let project = Project::find_for(&user, issue.project_id).await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}
