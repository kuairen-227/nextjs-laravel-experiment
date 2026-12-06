use laravel::inertia::{self, Page, props};
use laravel::model::update;
use laravel::prelude::*;

use crate::http::handlers::issues::{self, IssueFilters};
use crate::http::resources::ProjectView;
use crate::models::{Project, ProjectMembership, User};

#[laravel::input(fills = Project)]
#[validate(authenticated)]
pub struct ProjectForm {
    #[validate(
        required.message("プロジェクト名を入力してください"),
        max_length(100).message("プロジェクト名は100文字以内で入力してください")
    )]
    name: String,
    #[validate(max_length(1000).message("説明は1000文字以内で入力してください"))]
    description: Option<String>,
}

pub async fn index(user: &User) -> laravel::Result<Page> {
    let memberships = ProjectMembership::query()
        .filter(ProjectMembership::user_id.eq(user.id))
        .with(ProjectMembership::project.with(Project::owner))
        .order_by(ProjectMembership::id)
        .get()
        .await?;

    let projects: Vec<ProjectView> = memberships
        .iter()
        .map(|membership| ProjectView::new(&membership.project, membership.role))
        .collect();

    Ok(inertia::render("Projects/Index", props! { projects }))
}

pub async fn create() -> Page {
    inertia::render("Projects/Form", props! {})
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(form): Valid<ProjectForm>,
) -> laravel::Result<Redirect> {
    let project = Project::create_owned_by(&user, &form.name, form.description.as_deref()).await?;

    Ok(Redirect::to(format!("/projects/{}", project.id)))
}

pub async fn show(
    Authenticated(user): Authenticated<User>,
    Params(id): Params<u64>,
    Query(filters): Query<IssueFilters>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, id).await?;
    let issues = issues::list(&project, &filters).await?;
    let labels = issues::project_labels(&project).await?;
    let members = issues::project_members(&project).await?;

    Ok(inertia::render(
        "Projects/Show",
        props! {
            project => ProjectView::new(&project, project.role_of(&user)),
            issues,
            filters,
            labels,
            members,
        },
    ))
}

pub async fn edit(
    Authenticated(user): Authenticated<User>,
    Params(id): Params<u64>,
) -> laravel::Result<Page> {
    let project = Project::find_owned_by(&user, id).await?;

    Ok(inertia::render("Projects/Form", props! { project => ProjectView::new(&project, project.role_of(&user)) }))
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    Params(id): Params<u64>,
    Valid(form): Valid<ProjectForm>,
) -> laravel::Result<Redirect> {
    let mut project = Project::find_owned_by(&user, id).await?;

    update!(project { ..form }).await?;

    Ok(Redirect::to(format!("/projects/{}", project.id)))
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    Params(id): Params<u64>,
) -> laravel::Result<Redirect> {
    let project = Project::find_owned_by(&user, id).await?;

    project.delete().await?;

    Ok(Redirect::to("/"))
}
