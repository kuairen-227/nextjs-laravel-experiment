use axum::extract::Path;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;

use super::{
    common::jst,
    error::Res,
    session::{redirect, Req},
};

#[derive(sqlx::FromRow)]
struct Row {
    id: String,
    project_id: String,
    issue_id: String,
    // NULL when the recipient no longer participates in the project: the
    // history row is kept for them, but no project/issue details are shown.
    project_name: Option<String>,
    issue_title: Option<String>,
    actor_name: Option<String>,
    created_at: DateTime<Utc>,
    read_at: Option<DateTime<Utc>>,
}

#[derive(Serialize)]
struct View {
    id: String,
    project_id: String,
    issue_id: String,
    accessible: bool,
    project_name: Option<String>,
    issue_title: Option<String>,
    actor_name: Option<String>,
    created_at: String,
    read: bool,
}

/// Only the signed-in recipient's own notifications, newest first.
pub async fn index(req: Req) -> Res {
    let user = req.require_user()?;
    let rows = sqlx::query_as::<_, Row>(
        "SELECT n.id, n.project_id, n.issue_id,
                CASE WHEN rm.user_id IS NOT NULL THEN p.name END AS project_name,
                CASE WHEN rm.user_id IS NOT NULL THEN i.title END AS issue_title,
                CASE WHEN rm.user_id IS NOT NULL THEN a.name END AS actor_name,
                n.created_at, n.read_at
         FROM notifications n
         JOIN projects p ON p.id = n.project_id
         JOIN issues i ON i.id = n.issue_id
         JOIN users a ON a.id = n.actor_id
         LEFT JOIN project_memberships rm ON rm.project_id = n.project_id AND rm.user_id = n.recipient_id
         WHERE n.recipient_id = $1
         ORDER BY n.created_at DESC, n.seq DESC
         LIMIT 200",
    )
    .bind(&user.id)
    .fetch_all(&req.st.pool)
    .await?;
    let items: Vec<View> = rows
        .into_iter()
        .map(|r| View {
            accessible: r.project_name.is_some(),
            id: r.id,
            project_id: r.project_id,
            issue_id: r.issue_id,
            project_name: r.project_name,
            issue_title: r.issue_title,
            actor_name: r.actor_name,
            created_at: jst(r.created_at),
            read: r.read_at.is_some(),
        })
        .collect();
    Ok(req.render("Notifications/Index", json!({ "notifications": items })))
}

async fn mark_read(pool: &sqlx::PgPool, id: &str, user_id: &str) -> Result<Option<(String, String, bool)>, sqlx::Error> {
    // recipient-only: another user's id behaves exactly like a missing one
    let row: Option<(String, String)> = sqlx::query_as(
        "UPDATE notifications SET read_at = COALESCE(read_at, now())
         WHERE id = $1 AND recipient_id = $2 RETURNING project_id, issue_id",
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    let Some((pid, iid)) = row else { return Ok(None) };
    let member: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM project_memberships WHERE project_id = $1 AND user_id = $2)",
    )
    .bind(&pid)
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok(Some((pid, iid, member)))
}

/// Opening a notification marks it read and goes to the issue.
pub async fn open(req: Req, Path(id): Path<String>) -> Res {
    let user = req.require_user()?;
    match mark_read(&req.st.pool, &id, &user.id).await? {
        None => Ok(req.not_found()),
        Some((pid, iid, true)) => Ok(redirect(&format!("/projects/{pid}/issues/{iid}"))),
        Some((_, _, false)) => Ok(redirect("/notifications")),
    }
}

/// Mark as read without leaving the list.
pub async fn read(req: Req, Path(id): Path<String>) -> Res {
    let user = req.require_user()?;
    match mark_read(&req.st.pool, &id, &user.id).await? {
        None => Ok(req.not_found()),
        Some(_) => Ok(redirect("/notifications")),
    }
}
