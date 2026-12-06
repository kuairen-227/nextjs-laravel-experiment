use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::http::handlers::issues;
use crate::http::resources::ProjectView;
use crate::models::{Label, PALETTE, Project, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewLabel {
    #[validate(
        required.message("ラベル名を入力してください"),
        max_length(50).message("ラベル名は50文字以内で入力してください")
    )]
    name: String,
    #[validate(one_of("#d73a4a", "#e99695", "#fbca04", "#0e8a16", "#1d76db", "#5319e7", "#6a737d", "#c5def5")
        .message("色を選択してください"))]
    color: String,
}

pub async fn index(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;
    let labels = issues::project_labels(&project).await?;
    let palette: Vec<_> = PALETTE.iter().map(|(value, name)| props_color(value, name)).collect();

    Ok(inertia::render(
        "Projects/Labels",
        props! { project => ProjectView::new(&project, project.role_of(&user)), labels, palette },
    ))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
    Valid(form): Valid<NewLabel>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;

    let taken = Label::query()
        .filter(Label::project_id.eq(project.id))
        .pluck(Label::name)
        .await?
        .iter()
        .any(|name| name.to_lowercase() == form.name.to_lowercase());

    if taken {
        invalid!(name => "同じ名前のラベルが既に存在します");
    }

    create!(Label { project_id: project.id, name: &form.name, color: &form.color }).await?;

    Ok(Redirect::to(format!("/projects/{}/labels", project.id)))
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    Params((project_id, label_id)): Params<(u64, u64)>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let label = Label::find_in(&project, label_id).await?.or_abort(404)?;

    label.delete().await?;

    Ok(Redirect::to(format!("/projects/{}/labels", project.id)))
}

fn props_color(value: &str, name: &str) -> serde_json::Value {
    serde_json::json!({ "value": value, "name": name })
}
