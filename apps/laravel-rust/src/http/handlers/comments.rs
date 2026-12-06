use laravel::model::create;
use laravel::prelude::*;

use crate::models::{Comment, Issue, Project, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewComment {
    #[validate(
        required.message("コメントを入力してください"),
        max_length(2000).message("コメントは2000文字以内で入力してください")
    )]
    body: String,
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
    Valid(form): Valid<NewComment>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = Issue::find_in(&project, issue_id).await?;

    create!(Comment { issue_id: issue.id, user_id: user.id, body: &form.body }).await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}
