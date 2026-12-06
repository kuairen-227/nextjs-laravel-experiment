use axum::extract::{Json, Path};
use serde::Deserialize;
use serde_json::json;

use super::{
    common::new_id,
    error::Res,
    issues::{issue_or_404, show_props},
    session::{redirect, Req},
    validate::{self, Errors},
};

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct CommentIn {
    body: String,
}

/// Posting a comment never touches the issue's `updated_at`.
pub async fn create(
    req: Req,
    Path((pid, iid)): Path<(String, String)>,
    Json(input): Json<CommentIn>,
) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    let user = req.require_user()?;
    let mut errors = Errors::new();
    let body = validate::required(&mut errors, "body", "コメント", &input.body, 2000);
    if !errors.is_empty() {
        let mut props = show_props(&req.st.pool, &project, &issue, false).await?;
        props["comment_value"] = json!(input.body);
        return Ok(req.invalid("Issues/Show", props, &errors));
    }
    sqlx::query("INSERT INTO comments (id, issue_id, author_id, body) VALUES ($1,$2,$3,$4)")
        .bind(new_id())
        .bind(&issue.id)
        .bind(&user.id)
        .bind(&body)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect(&format!("/projects/{}/issues/{}", project.id, issue.id)))
}
