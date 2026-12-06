use axum::extract::{Json, Path};
use serde::Deserialize;
use serde_json::json;

use super::{
    error::Res,
    issues::participants,
    projects::{project_or_404, ProjectCtx},
    session::{redirect, Req},
    validate::{self, Errors},
};

async fn page_props(
    pool: &sqlx::PgPool,
    project: &ProjectCtx,
    me: &str,
    email: &str,
) -> Result<serde_json::Value, sqlx::Error> {
    Ok(json!({
        "project": project.to_json(),
        "can_manage": project.is_owner(),
        "me": me,
        "members": participants(pool, &project.id).await?,
        "email_value": email,
    }))
}

/// Participant list; everyone in the project may look, only the owner manages.
pub async fn index(req: Req, Path(pid): Path<String>) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    let props = page_props(&req.st.pool, &project, &user.id, "").await?;
    Ok(req.render("Members/Index", props))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct AddIn {
    email: String,
}

pub async fn add(req: Req, Path(pid): Path<String>, Json(input): Json<AddIn>) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    if !project.is_owner() {
        return Ok(req.forbidden());
    }
    let mut errors = Errors::new();
    let email = validate::email(&mut errors, "email", &input.email);
    let mut target: Option<String> = None;
    if errors.is_empty() {
        target = sqlx::query_scalar("SELECT id FROM users WHERE lower(email) = $1")
            .bind(&email)
            .fetch_optional(&req.st.pool)
            .await?;
        if target.is_none() {
            errors.insert("email".into(), "このメールアドレスのユーザーは登録されていません".into());
        }
    }
    if let (Some(uid), true) = (&target, errors.is_empty()) {
        let res = sqlx::query(
            "INSERT INTO project_memberships (project_id, user_id, role) VALUES ($1, $2, 'member')
             ON CONFLICT (project_id, user_id) DO NOTHING",
        )
        .bind(&project.id)
        .bind(uid)
        .execute(&req.st.pool)
        .await?;
        if res.rows_affected() == 0 {
            errors.insert("email".into(), "このユーザーは既にプロジェクトのメンバーです".into());
        }
    }
    if !errors.is_empty() {
        let props = page_props(&req.st.pool, &project, &user.id, &input.email).await?;
        return Ok(req.invalid("Members/Index", props, &errors));
    }
    Ok(redirect(&format!("/projects/{}/members", project.id)))
}

pub async fn remove(req: Req, Path((pid, uid)): Path<(String, String)>) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    if !project.is_owner() {
        return Ok(req.forbidden());
    }
    let role: Option<String> = sqlx::query_scalar(
        "SELECT role FROM project_memberships WHERE project_id = $1 AND user_id = $2",
    )
    .bind(&project.id)
    .bind(&uid)
    .fetch_optional(&req.st.pool)
    .await?;
    let mut errors = Errors::new();
    match role.as_deref() {
        None => {
            errors.insert("member".into(), "指定されたユーザーはメンバーではありません".into());
        }
        Some("owner") => {
            errors.insert("member".into(), "オーナーはメンバーとして削除できません".into());
        }
        Some(_) => {}
    }
    if !errors.is_empty() {
        let props = page_props(&req.st.pool, &project, &user.id, "").await?;
        return Ok(req.invalid("Members/Index", props, &errors));
    }
    // One transaction: the member leaves and their assigned issues become
    // unassigned. Issues, comments and notifications they wrote are kept.
    let mut tx = req.st.pool.begin().await?;
    sqlx::query("UPDATE issues SET assignee_id = NULL, updated_at = now() WHERE project_id = $1 AND assignee_id = $2")
        .bind(&project.id)
        .bind(&uid)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM project_memberships WHERE project_id = $1 AND user_id = $2 AND role = 'member'")
        .bind(&project.id)
        .bind(&uid)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(redirect(&format!("/projects/{}/members", project.id)))
}
