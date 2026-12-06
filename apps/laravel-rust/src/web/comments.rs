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
    // The comment and the assignee's notification are written together.
    let comment_id = new_id();
    let mut tx = req.st.pool.begin().await?;
    sqlx::query("INSERT INTO comments (id, issue_id, author_id, body) VALUES ($1,$2,$3,$4)")
        .bind(&comment_id)
        .bind(&issue.id)
        .bind(&user.id)
        .bind(&body)
        .execute(&mut *tx)
        .await?;
    // One notification per comment for the assignee; none without an assignee
    // or when the assignee wrote the comment themselves.
    let assignee: Option<String> = sqlx::query_scalar("SELECT assignee_id FROM issues WHERE id = $1")
        .bind(&issue.id)
        .fetch_one(&mut *tx)
        .await?;
    if let Some(recipient) = assignee.filter(|a| a != &user.id) {
        sqlx::query("INSERT INTO notifications (id, recipient_id, kind, project_id, issue_id, comment_id, actor_id) VALUES ($1,$2,'comment',$3,$4,$5,$6)")
            .bind(new_id())
            .bind(&recipient)
            .bind(&project.id)
            .bind(&issue.id)
            .bind(&comment_id)
            .bind(&user.id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(redirect(&format!("/projects/{}/issues/{}", project.id, issue.id)))
}
