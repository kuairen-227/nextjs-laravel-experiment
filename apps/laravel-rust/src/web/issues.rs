use axum::extract::{Json, Path};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;

use super::{
    common::{jst, new_id},
    error::{AppError, Res},
    projects::project_or_404,
    session::{redirect, Req},
    validate::{self, Errors},
};

#[derive(sqlx::FromRow)]
struct IssueRow {
    id: String,
    title: String,
    description: Option<String>,
    status: String,
    author_name: Option<String>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct IssueView {
    id: String,
    title: String,
    description: Option<String>,
    status: String,
    /// `None` => the creator is no longer a participant ("元メンバー").
    author_name: Option<String>,
    created_at: String,
    updated_at: String,
}

impl From<IssueRow> for IssueView {
    fn from(r: IssueRow) -> Self {
        IssueView {
            id: r.id,
            title: r.title,
            description: r.description,
            status: r.status,
            author_name: r.author_name,
            created_at: jst(r.created_at),
            updated_at: jst(r.updated_at),
        }
    }
}

const ISSUE_SELECT: &str = "SELECT i.id, i.title, i.description, i.status,
        CASE WHEN cm.user_id IS NULL THEN NULL ELSE cu.name END AS author_name,
        i.created_at, i.updated_at
     FROM issues i
     JOIN users cu ON cu.id = i.created_by
     LEFT JOIN project_memberships cm ON cm.project_id = i.project_id AND cm.user_id = i.created_by";

pub async fn list_for_project(pool: &PgPool, pid: &str) -> Result<Vec<IssueView>, sqlx::Error> {
    let sql = format!("{ISSUE_SELECT} WHERE i.project_id = $1 ORDER BY i.updated_at DESC, i.seq DESC");
    let rows = sqlx::query_as::<_, IssueRow>(sqlx::AssertSqlSafe(sql))
        .bind(pid)
        .fetch_all(pool)
        .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

async fn find_issue(pool: &PgPool, pid: &str, iid: &str) -> Result<Option<IssueView>, sqlx::Error> {
    let sql = format!("{ISSUE_SELECT} WHERE i.project_id = $1 AND i.id = $2");
    Ok(sqlx::query_as::<_, IssueRow>(sqlx::AssertSqlSafe(sql))
        .bind(pid)
        .bind(iid)
        .fetch_optional(pool)
        .await?
        .map(Into::into))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct IssueIn {
    title: String,
    description: String,
    status: String,
}

struct Valid {
    title: String,
    description: Option<String>,
    status: String,
}

fn validate_issue(input: &IssueIn, errors: &mut Errors) -> Valid {
    let title = validate::required(errors, "title", "タイトル", &input.title, 200);
    let description = validate::optional(errors, "description", "説明", &input.description, 5000);
    let status = if input.status.is_empty() { "Open".to_string() } else { input.status.clone() };
    if status != "Open" && status != "Closed" {
        errors.insert("status".into(), "状態はOpenまたはClosedを選択してください".into());
    }
    Valid { title, description, status }
}

fn values(input: &IssueIn) -> serde_json::Value {
    let status = if input.status.is_empty() { "Open" } else { &input.status };
    json!({"title": input.title, "description": input.description, "status": status})
}

pub async fn new_form(req: Req, Path(pid): Path<String>) -> Res {
    let (req, _u, project) = project_or_404(req, &pid).await?;
    Ok(req.render(
        "Issues/Form",
        json!({ "project": project.to_json(),
                "values": {"title": "", "description": "", "status": "Open"} }),
    ))
}

pub async fn create(req: Req, Path(pid): Path<String>, Json(input): Json<IssueIn>) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    let mut errors = Errors::new();
    let v = validate_issue(&input, &mut errors);
    if !errors.is_empty() {
        return Ok(req.invalid(
            "Issues/Form",
            json!({ "project": project.to_json(), "values": values(&input) }),
            &errors,
        ));
    }
    let id = new_id();
    sqlx::query("INSERT INTO issues (id, project_id, title, description, status, created_by) VALUES ($1,$2,$3,$4,$5,$6)")
        .bind(&id)
        .bind(&project.id)
        .bind(&v.title)
        .bind(&v.description)
        .bind(&v.status)
        .bind(&user.id)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect(&format!("/projects/{}/issues/{}", project.id, id)))
}

async fn issue_or_404(
    req: Req,
    pid: &str,
    iid: &str,
) -> Result<(Req, super::projects::ProjectCtx, IssueView), AppError> {
    let (req, _u, project) = project_or_404(req, pid).await?;
    match find_issue(&req.st.pool, &project.id, iid).await? {
        Some(i) => Ok((req, project, i)),
        None => Err(req.not_found().into()),
    }
}

fn show_props(project: &super::projects::ProjectCtx, issue: &IssueView, editing: bool) -> serde_json::Value {
    json!({
        "project": project.to_json(),
        "issue": issue,
        "editing": editing,
        "values": {
            "title": issue.title,
            "description": issue.description.clone().unwrap_or_default(),
            "status": issue.status,
        },
    })
}

pub async fn show(req: Req, Path((pid, iid)): Path<(String, String)>) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    Ok(req.render("Issues/Show", show_props(&project, &issue, false)))
}

pub async fn edit_form(req: Req, Path((pid, iid)): Path<(String, String)>) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    Ok(req.render("Issues/Show", show_props(&project, &issue, true)))
}

pub async fn update(
    req: Req,
    Path((pid, iid)): Path<(String, String)>,
    Json(input): Json<IssueIn>,
) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    let mut errors = Errors::new();
    let v = validate_issue(&input, &mut errors);
    if !errors.is_empty() {
        let mut props = show_props(&project, &issue, true);
        props["values"] = values(&input);
        return Ok(req.invalid("Issues/Show", props, &errors));
    }
    let changed = v.title != issue.title
        || v.description != issue.description
        || v.status != issue.status;
    if changed {
        sqlx::query("UPDATE issues SET title=$3, description=$4, status=$5, updated_at=now() WHERE id=$2 AND project_id=$1")
            .bind(&project.id)
            .bind(&issue.id)
            .bind(&v.title)
            .bind(&v.description)
            .bind(&v.status)
            .execute(&req.st.pool)
            .await?;
    }
    Ok(redirect(&format!("/projects/{}/issues/{}", project.id, issue.id)))
}

pub async fn destroy(req: Req, Path((pid, iid)): Path<(String, String)>) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    sqlx::query("DELETE FROM issues WHERE id = $1 AND project_id = $2")
        .bind(&issue.id)
        .bind(&project.id)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect(&format!("/projects/{}", project.id)))
}
