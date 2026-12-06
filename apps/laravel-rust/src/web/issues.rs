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
    assignee_id: Option<String>,
    assignee_name: Option<String>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct IssueView {
    pub id: String,
    title: String,
    description: Option<String>,
    status: String,
    /// `None` => the creator is no longer a participant ("元メンバー").
    author_name: Option<String>,
    assignee_id: Option<String>,
    assignee_name: Option<String>,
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
            assignee_id: r.assignee_id,
            assignee_name: r.assignee_name,
            created_at: jst(r.created_at),
            updated_at: jst(r.updated_at),
        }
    }
}

const ISSUE_SELECT: &str = "SELECT i.id, i.title, i.description, i.status,
        CASE WHEN cm.user_id IS NULL THEN NULL ELSE cu.name END AS author_name,
        i.assignee_id, au.name AS assignee_name,
        i.created_at, i.updated_at
     FROM issues i
     JOIN users cu ON cu.id = i.created_by
     LEFT JOIN project_memberships cm ON cm.project_id = i.project_id AND cm.user_id = i.created_by
     LEFT JOIN users au ON au.id = i.assignee_id";

pub const PAGE_SIZE: i64 = 20;

#[derive(Serialize)]
pub struct Pagination {
    pub page: i64,
    pub per_page: i64,
    pub total: i64,
    pub total_pages: i64,
}

/// Escapes `\`, `%` and `_` so user input is matched literally by LIKE.
fn escape_like(term: &str) -> String {
    let mut out = String::with_capacity(term.len());
    for c in term.chars() {
        if matches!(c, '\\' | '%' | '_') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Appends `WHERE project_id = ? AND (every search term is in title or description)`.
fn push_filters(qb: &mut sqlx::QueryBuilder<sqlx::Postgres>, pid: &str, q: &str) {
    qb.push(" WHERE i.project_id = ").push_bind(pid);
    for term in q.split_whitespace() {
        let pattern = format!("%{}%", escape_like(term));
        qb.push(" AND (i.title ILIKE ")
            .push_bind(pattern.clone())
            .push(" OR COALESCE(i.description, '') ILIKE ")
            .push_bind(pattern)
            .push(")");
    }
}

/// One page of the project's issues, newest update first. Ties are broken by
/// `seq` (insertion order, newest first) so paging never repeats or skips rows.
pub async fn search(
    pool: &PgPool,
    pid: &str,
    q: &str,
    page: i64,
) -> Result<(Vec<IssueView>, Pagination), sqlx::Error> {
    let mut count_qb = sqlx::QueryBuilder::new("SELECT count(*) FROM issues i");
    push_filters(&mut count_qb, pid, q);
    let total: i64 = count_qb.build_query_scalar().fetch_one(pool).await?;
    let total_pages = ((total + PAGE_SIZE - 1) / PAGE_SIZE).max(1);
    let page = page.clamp(1, total_pages);

    let mut qb = sqlx::QueryBuilder::new(ISSUE_SELECT);
    push_filters(&mut qb, pid, q);
    qb.push(" ORDER BY i.updated_at DESC, i.seq DESC LIMIT ")
        .push_bind(PAGE_SIZE)
        .push(" OFFSET ")
        .push_bind((page - 1) * PAGE_SIZE);
    let rows = qb.build_query_as::<IssueRow>().fetch_all(pool).await?;
    Ok((
        rows.into_iter().map(Into::into).collect(),
        Pagination { page, per_page: PAGE_SIZE, total, total_pages },
    ))
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Participant {
    pub id: String,
    pub name: String,
    pub role: String,
}

/// Current participants (owner first, then members by join order).
pub async fn participants(pool: &PgPool, pid: &str) -> Result<Vec<Participant>, sqlx::Error> {
    sqlx::query_as::<_, Participant>(
        "SELECT u.id, u.name, m.role FROM project_memberships m JOIN users u ON u.id = m.user_id
         WHERE m.project_id = $1 ORDER BY (m.role = 'owner') DESC, m.joined_at, u.name",
    )
    .bind(pid)
    .fetch_all(pool)
    .await
}

#[derive(Serialize, sqlx::FromRow)]
pub struct CommentView {
    id: String,
    /// `None` => the author is no longer a participant ("元メンバー").
    author_name: Option<String>,
    body: String,
    #[serde(serialize_with = "ser_jst")]
    created_at: DateTime<Utc>,
}

fn ser_jst<S: serde::Serializer>(dt: &DateTime<Utc>, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&jst(*dt))
}

pub async fn comments_for(pool: &PgPool, iid: &str, pid: &str) -> Result<Vec<CommentView>, sqlx::Error> {
    sqlx::query_as::<_, CommentView>(
        "SELECT c.id, CASE WHEN m.user_id IS NULL THEN NULL ELSE u.name END AS author_name, c.body, c.created_at
         FROM comments c
         JOIN users u ON u.id = c.author_id
         LEFT JOIN project_memberships m ON m.project_id = $2 AND m.user_id = c.author_id
         WHERE c.issue_id = $1
         ORDER BY c.created_at, c.seq",
    )
    .bind(iid)
    .bind(pid)
    .fetch_all(pool)
    .await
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
    assignee_id: Option<String>,
}

struct Valid {
    title: String,
    description: Option<String>,
    status: String,
    assignee_id: Option<String>,
}

async fn validate_issue(
    pool: &PgPool,
    pid: &str,
    input: &IssueIn,
    errors: &mut Errors,
) -> Result<Valid, sqlx::Error> {
    let title = validate::required(errors, "title", "タイトル", &input.title, 200);
    let description = validate::optional(errors, "description", "説明", &input.description, 5000);
    let status = if input.status.is_empty() { "Open".to_string() } else { input.status.clone() };
    if status != "Open" && status != "Closed" {
        errors.insert("status".into(), "状態はOpenまたはClosedを選択してください".into());
    }
    // The assignee, when given, must currently participate in this project.
    let assignee_id = input.assignee_id.as_deref().map(str::trim).filter(|a| !a.is_empty()).map(str::to_string);
    if let Some(a) = &assignee_id {
        let ok: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM project_memberships WHERE project_id = $1 AND user_id = $2)",
        )
        .bind(pid)
        .bind(a)
        .fetch_one(pool)
        .await?;
        if !ok {
            errors.insert("assignee_id".into(), "担当者にはプロジェクトの参加者を選択してください".into());
        }
    }
    Ok(Valid { title, description, status, assignee_id })
}

fn values(input: &IssueIn) -> serde_json::Value {
    let status = if input.status.is_empty() { "Open" } else { &input.status };
    json!({"title": input.title, "description": input.description, "status": status,
           "assignee_id": input.assignee_id.clone().unwrap_or_default()})
}

pub async fn new_form(req: Req, Path(pid): Path<String>) -> Res {
    let (req, _u, project) = project_or_404(req, &pid).await?;
    let participants = participants(&req.st.pool, &project.id).await?;
    Ok(req.render(
        "Issues/Form",
        json!({ "project": project.to_json(), "participants": participants,
                "values": {"title": "", "description": "", "status": "Open", "assignee_id": ""} }),
    ))
}

pub async fn create(req: Req, Path(pid): Path<String>, Json(input): Json<IssueIn>) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    let mut errors = Errors::new();
    let v = validate_issue(&req.st.pool, &project.id, &input, &mut errors).await?;
    if !errors.is_empty() {
        let participants = participants(&req.st.pool, &project.id).await?;
        return Ok(req.invalid(
            "Issues/Form",
            json!({ "project": project.to_json(), "participants": participants, "values": values(&input) }),
            &errors,
        ));
    }
    let id = new_id();
    sqlx::query("INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id) VALUES ($1,$2,$3,$4,$5,$6,$7)")
        .bind(&id)
        .bind(&project.id)
        .bind(&v.title)
        .bind(&v.description)
        .bind(&v.status)
        .bind(&user.id)
        .bind(&v.assignee_id)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect(&format!("/projects/{}/issues/{}", project.id, id)))
}

pub async fn issue_or_404(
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

/// Props of the issue detail page (also used when a comment fails validation).
pub async fn show_props(
    pool: &PgPool,
    project: &super::projects::ProjectCtx,
    issue: &IssueView,
    editing: bool,
) -> Result<serde_json::Value, sqlx::Error> {
    Ok(json!({
        "project": project.to_json(),
        "issue": issue,
        "editing": editing,
        "participants": participants(pool, &project.id).await?,
        "comments": comments_for(pool, &issue.id, &project.id).await?,
        "comment_value": "",
        "values": {
            "title": issue.title,
            "description": issue.description.clone().unwrap_or_default(),
            "status": issue.status,
            "assignee_id": issue.assignee_id.clone().unwrap_or_default(),
        },
    }))
}

pub async fn show(req: Req, Path((pid, iid)): Path<(String, String)>) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    let props = show_props(&req.st.pool, &project, &issue, false).await?;
    Ok(req.render("Issues/Show", props))
}

pub async fn edit_form(req: Req, Path((pid, iid)): Path<(String, String)>) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    let props = show_props(&req.st.pool, &project, &issue, true).await?;
    Ok(req.render("Issues/Show", props))
}

pub async fn update(
    req: Req,
    Path((pid, iid)): Path<(String, String)>,
    Json(input): Json<IssueIn>,
) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    let mut errors = Errors::new();
    let v = validate_issue(&req.st.pool, &project.id, &input, &mut errors).await?;
    if !errors.is_empty() {
        let mut props = show_props(&req.st.pool, &project, &issue, true).await?;
        props["values"] = values(&input);
        return Ok(req.invalid("Issues/Show", props, &errors));
    }
    let changed = v.title != issue.title
        || v.description != issue.description
        || v.status != issue.status
        || v.assignee_id != issue.assignee_id;
    if changed {
        sqlx::query("UPDATE issues SET title=$3, description=$4, status=$5, assignee_id=$6, updated_at=now() WHERE id=$2 AND project_id=$1")
            .bind(&project.id)
            .bind(&issue.id)
            .bind(&v.title)
            .bind(&v.description)
            .bind(&v.status)
            .bind(&v.assignee_id)
            .execute(&req.st.pool)
            .await?;
    }
    Ok(redirect(&format!("/projects/{}/issues/{}", project.id, issue.id)))
}

pub async fn destroy(req: Req, Path((pid, iid)): Path<(String, String)>) -> Res {
    let (req, project, issue) = issue_or_404(req, &pid, &iid).await?;
    // comments are removed by ON DELETE CASCADE
    sqlx::query("DELETE FROM issues WHERE id = $1 AND project_id = $2")
        .bind(&issue.id)
        .bind(&project.id)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect(&format!("/projects/{}", project.id)))
}
