use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;

use crate::http::resources::{IssueView, ProjectView};
use crate::models::{Issue, IssueStatus, Project, User};

#[laravel::input(fills = Issue)]
#[validate(authenticated)]
pub struct IssueForm {
    #[validate(
        required.message("タイトルを入力してください"),
        max_length(200).message("タイトルは200文字以内で入力してください")
    )]
    title: String,
    #[validate(max_length(5000).message("説明は5000文字以内で入力してください"))]
    description: Option<String>,
    status: IssueStatus,
}

pub async fn list(project: &Project, participants: &[u64]) -> laravel::Result<Vec<IssueView>> {
    let issues = Issue::query()
        .filter(Issue::project_id.eq(project.id))
        .with(Issue::created_by)
        .order_by(Issue::updated_at.desc())
        .order_by(Issue::id.desc())
        .get()
        .await?;

    Ok(issues.iter().map(|issue| IssueView::new(issue, participants)).collect())
}

pub async fn create(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;

    Ok(inertia::render("Issues/Form", props! { project => ProjectView::new(&project, project.role_of(&user)) }))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
    Valid(form): Valid<IssueForm>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;

    let issue = create!(Issue { project_id: project.id, created_by_id: user.id, ..form }).await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}

pub async fn show(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = find_with_author(&project, issue_id).await?;
    let participants = project.participant_ids().await?;

    Ok(inertia::render(
        "Issues/Show",
        props! {
            project => ProjectView::new(&project, project.role_of(&user)),
            issue => IssueView::new(&issue, &participants),
        },
    ))
}

pub async fn edit(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = find_with_author(&project, issue_id).await?;
    let participants = project.participant_ids().await?;

    Ok(inertia::render(
        "Issues/Form",
        props! {
            project => ProjectView::new(&project, project.role_of(&user)),
            issue => IssueView::new(&issue, &participants),
        },
    ))
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
    Valid(form): Valid<IssueForm>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let mut issue = Issue::find_in(&project, issue_id).await?;

    update!(issue { ..form }).await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = Issue::find_in(&project, issue_id).await?;

    issue.delete().await?;

    Ok(Redirect::to(format!("/projects/{}", project.id)))
}

async fn find_with_author(project: &Project, id: u64) -> laravel::Result<Issue> {
    Issue::query()
        .with(Issue::created_by)
        .filter(Issue::id.eq(id) & Issue::project_id.eq(project.id))
        .first()
        .await?
        .or_abort(404)
}
