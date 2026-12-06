use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::http::resources::{ProjectView, UserRef};
use crate::models::{Issue, Project, ProjectMembership, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewMember {
    #[transform(lowercase)]
    #[validate(required.message("メールアドレスを入力してください"))]
    email: String,
}

#[derive(serde::Serialize)]
struct MemberView {
    id: u64,
    user: UserRef,
    role: Role,
}

pub async fn index(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
) -> laravel::Result<Page> {
    let project = Project::find_owned_by(&user, project_id).await?;

    let members: Vec<MemberView> = ProjectMembership::query()
        .filter(ProjectMembership::project_id.eq(project.id))
        .with(ProjectMembership::user)
        .order_by(ProjectMembership::id)
        .get()
        .await?
        .iter()
        .map(|membership| MemberView {
            id: membership.id,
            user: UserRef::from(&*membership.user),
            role: membership.role,
        })
        .collect();

    Ok(inertia::render(
        "Projects/Members",
        props! { project => ProjectView::new(&project, Role::Owner), members },
    ))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
    Valid(form): Valid<NewMember>,
) -> laravel::Result<Redirect> {
    let project = Project::find_owned_by(&user, project_id).await?;

    let Some(member) = User::first_where(User::email.eq(&form.email)).await? else {
        invalid!(email => "登録されていないメールアドレスです");
    };

    if project.has_participant(member.id).await? {
        invalid!(email => "既にこのプロジェクトに参加しています");
    }

    create!(ProjectMembership { project_id: project.id, user_id: member.id, role: Role::Member }).await?;

    Ok(Redirect::to(format!("/projects/{}/members", project.id)))
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    Params((project_id, membership_id)): Params<(u64, u64)>,
) -> laravel::Result<Redirect> {
    let project = Project::find_owned_by(&user, project_id).await?;

    let membership = ProjectMembership::first_where(
        ProjectMembership::id.eq(membership_id) & ProjectMembership::project_id.eq(project.id),
    )
    .await?
    .or_abort(404)?;

    laravel::abort_if(membership.role == Role::Owner, 404)?;

    Issue::unassign(&project, membership.user_id).await?;
    membership.delete().await?;

    Ok(Redirect::to(format!("/projects/{}/members", project.id)))
}
