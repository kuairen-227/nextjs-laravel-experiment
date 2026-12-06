use laravel::prelude::*;
use laravel::validation::invalid;

use crate::models::{Issue, Label, Project, User};

#[laravel::input]
#[validate(authenticated)]
pub struct IssueLabels {
    #[serde(default)]
    label_ids: Vec<u64>,
}

/// Replaces the labels attached to an issue with the submitted set.
pub async fn update(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
    Valid(form): Valid<IssueLabels>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = Issue::find_in(&project, issue_id).await?;

    let known = Label::query()
        .filter(Label::project_id.eq(project.id) & Label::id.is_in(form.label_ids.clone()))
        .count()
        .await?;

    if known != form.label_ids.iter().collect::<std::collections::HashSet<_>>().len() as u64 {
        invalid!(label_ids => "選択できないラベルが含まれています");
    }

    issue.labels().sync(&form.label_ids).await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}
