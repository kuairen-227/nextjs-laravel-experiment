use axum::extract::{Json, Path};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;

use super::{
    common::{jst, new_id},
    error::{AppError, Res},
    labels::{self, LabelView},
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
    pub labels: Vec<LabelView>,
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
            labels: vec![],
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

/// Search / filter conditions of the issue list. All given conditions are ANDed.
#[derive(Default, Clone)]
pub struct Filters {
    /// Keyword terms (every term must appear in title or description).
    pub q: String,
    /// `Open` or `Closed`.
    pub status: Option<String>,
    /// Assignee user id (ignored when `unassigned` is set).
    pub assignee: Option<String>,
    /// Only issues without an assignee.
    pub unassigned: bool,
    /// Label id (must belong to the project, otherwise nothing matches).
    pub label: Option<String>,
}

/// Appends `WHERE project_id = ? AND ...` for the given filters.
fn push_filters(qb: &mut sqlx::QueryBuilder<sqlx::Postgres>, pid: &str, f: &Filters) {
    qb.push(" WHERE i.project_id = ").push_bind(pid.to_string());
    for term in f.q.split_whitespace() {
        let pattern = format!("%{}%", escape_like(term));
        qb.push(" AND (i.title ILIKE ")
            .push_bind(pattern.clone())
            .push(" OR COALESCE(i.description, '') ILIKE ")
            .push_bind(pattern)
            .push(")");
    }
    if let Some(status) = &f.status {
        qb.push(" AND i.status = ").push_bind(status.clone());
    }
    if f.unassigned {
        qb.push(" AND i.assignee_id IS NULL");
    } else if let Some(a) = &f.assignee {
        qb.push(" AND i.assignee_id = ").push_bind(a.clone());
    }
    if let Some(l) = &f.label {
        qb.push(" AND EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id = i.id AND il.project_id = i.project_id AND il.label_id = ")
            .push_bind(l.clone())
            .push(")");
    }
}

/// One page of the project's issues, newest update first. Ties are broken by
/// `seq` (insertion order, newest first) so paging never repeats or skips rows.
pub async fn search(
    pool: &PgPool,
    pid: &str,
    f: &Filters,
    page: i64,
) -> Result<(Vec<IssueView>, Pagination), sqlx::Error> {
    let mut count_qb = sqlx::QueryBuilder::new("SELECT count(*) FROM issues i");
    push_filters(&mut count_qb, pid, f);
    let total: i64 = count_qb.build_query_scalar().fetch_one(pool).await?;
    let total_pages = ((total + PAGE_SIZE - 1) / PAGE_SIZE).max(1);
    let page = page.clamp(1, total_pages);

    let mut qb = sqlx::QueryBuilder::new(ISSUE_SELECT);
    push_filters(&mut qb, pid, f);
    qb.push(" ORDER BY i.updated_at DESC, i.seq DESC LIMIT ")
        .push_bind(PAGE_SIZE)
        .push(" OFFSET ")
        .push_bind((page - 1) * PAGE_SIZE);
    let rows = qb.build_query_as::<IssueRow>().fetch_all(pool).await?;
    let mut views: Vec<IssueView> = rows.into_iter().map(Into::into).collect();
    attach_labels(pool, &mut views).await?;
    Ok((views, Pagination { page, per_page: PAGE_SIZE, total, total_pages }))
}

/// Loads the labels of the given issues in one query.
async fn attach_labels(pool: &PgPool, views: &mut [IssueView]) -> Result<(), sqlx::Error> {
    if views.is_empty() {
        return Ok(());
    }
    let ids: Vec<String> = views.iter().map(|v| v.id.clone()).collect();
    let rows: Vec<(String, String, String, Option<String>)> = sqlx::query_as(
        "SELECT il.issue_id, l.id, l.name, l.color FROM issue_labels il
         JOIN labels l ON l.id = il.label_id
         WHERE il.issue_id = ANY($1) ORDER BY lower(l.name), l.id",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    for (issue_id, id, name, color) in rows {
        if let Some(v) = views.iter_mut().find(|v| v.id == issue_id) {
            v.labels.push(LabelView { id, name, color, color_hex: None }.finish());
        }
    }
    Ok(())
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
    let row = sqlx::query_as::<_, IssueRow>(sqlx::AssertSqlSafe(sql))
        .bind(pid)
        .bind(iid)
        .fetch_optional(pool)
        .await?;
    let Some(row) = row else { return Ok(None) };
    let mut views = vec![IssueView::from(row)];
    attach_labels(pool, &mut views).await?;
    Ok(views.pop())
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct IssueIn {
    title: String,
    description: String,
    status: String,
    assignee_id: Option<String>,
    label_ids: Vec<String>,
}

struct Valid {
    title: String,
    description: Option<String>,
    status: String,
    assignee_id: Option<String>,
    label_ids: Vec<String>,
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
    // Labels must all belong to this very project.
    let mut label_ids: Vec<String> = input.label_ids.iter().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect();
    label_ids.sort();
    label_ids.dedup();
    if !label_ids.is_empty() {
        let found: i64 = sqlx::query_scalar("SELECT count(*) FROM labels WHERE project_id = $1 AND id = ANY($2)")
            .bind(pid)
            .bind(&label_ids)
            .fetch_one(pool)
            .await?;
        if found != label_ids.len() as i64 {
            errors.insert("label_ids".into(), "このプロジェクトのラベルを選択してください".into());
        }
    }
    Ok(Valid { title, description, status, assignee_id, label_ids })
}

fn values(input: &IssueIn) -> serde_json::Value {
    let status = if input.status.is_empty() { "Open" } else { &input.status };
    json!({"title": input.title, "description": input.description, "status": status,
           "assignee_id": input.assignee_id.clone().unwrap_or_default(),
           "label_ids": input.label_ids})
}

async fn form_props(pool: &PgPool, project: &super::projects::ProjectCtx, values: serde_json::Value) -> Result<serde_json::Value, sqlx::Error> {
    Ok(json!({
        "project": project.to_json(),
        "participants": participants(pool, &project.id).await?,
        "labels": labels::for_project(pool, &project.id).await?,
        "values": values,
    }))
}

pub async fn new_form(req: Req, Path(pid): Path<String>) -> Res {
    let (req, _u, project) = project_or_404(req, &pid).await?;
    let props = form_props(
        &req.st.pool,
        &project,
        json!({"title": "", "description": "", "status": "Open", "assignee_id": "", "label_ids": []}),
    )
    .await?;
    Ok(req.render("Issues/Form", props))
}

pub async fn create(req: Req, Path(pid): Path<String>, Json(input): Json<IssueIn>) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    let mut errors = Errors::new();
    let v = validate_issue(&req.st.pool, &project.id, &input, &mut errors).await?;
    if !errors.is_empty() {
        let props = form_props(&req.st.pool, &project, values(&input)).await?;
        return Ok(req.invalid("Issues/Form", props, &errors));
    }
    let id = new_id();
    let mut tx = req.st.pool.begin().await?;
    sqlx::query("INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id) VALUES ($1,$2,$3,$4,$5,$6,$7)")
        .bind(&id)
        .bind(&project.id)
        .bind(&v.title)
        .bind(&v.description)
        .bind(&v.status)
        .bind(&user.id)
        .bind(&v.assignee_id)
        .execute(&mut *tx)
        .await?;
    for l in &v.label_ids {
        sqlx::query("INSERT INTO issue_labels (issue_id, label_id, project_id) VALUES ($1,$2,$3)")
            .bind(&id)
            .bind(l)
            .bind(&project.id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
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

#[derive(Serialize, sqlx::FromRow)]
pub struct HistoryView {
    id: String,
    from_status: String,
    to_status: String,
    /// `None` => the person who changed it no longer participates ("元メンバー").
    changed_by_name: Option<String>,
    #[serde(serialize_with = "ser_jst")]
    changed_at: DateTime<Utc>,
}

/// Status changes, newest first.
pub async fn history_for(pool: &PgPool, iid: &str, pid: &str) -> Result<Vec<HistoryView>, sqlx::Error> {
    sqlx::query_as::<_, HistoryView>(
        "SELECT h.id, h.from_status, h.to_status,
                CASE WHEN m.user_id IS NULL THEN NULL ELSE u.name END AS changed_by_name, h.changed_at
         FROM issue_status_history h
         JOIN users u ON u.id = h.changed_by
         LEFT JOIN project_memberships m ON m.project_id = $2 AND m.user_id = h.changed_by
         WHERE h.issue_id = $1
         ORDER BY h.changed_at DESC, h.seq DESC",
    )
    .bind(iid)
    .bind(pid)
    .fetch_all(pool)
    .await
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
        "labels": labels::for_project(pool, &project.id).await?,
        "comments": comments_for(pool, &issue.id, &project.id).await?,
        "history": history_for(pool, &issue.id, &project.id).await?,
        "comment_value": "",
        "values": {
            "title": issue.title,
            "description": issue.description.clone().unwrap_or_default(),
            "status": issue.status,
            "assignee_id": issue.assignee_id.clone().unwrap_or_default(),
            "label_ids": issue.labels.iter().map(|l| l.id.clone()).collect::<Vec<_>>(),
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
    let user = req.require_user()?;
    let mut errors = Errors::new();
    let v = validate_issue(&req.st.pool, &project.id, &input, &mut errors).await?;
    if !errors.is_empty() {
        let mut props = show_props(&req.st.pool, &project, &issue, true).await?;
        props["values"] = values(&input);
        return Ok(req.invalid("Issues/Show", props, &errors));
    }

    // Everything below is one transaction: the issue row (locked, so the
    // "old status" read is the one we really replace), its status history
    // entry and the label changes either all happen or none does.
    let mut tx = req.st.pool.begin().await?;
    let current: (String, String, Option<String>, String, Option<String>) = sqlx::query_as(
        "SELECT title, COALESCE(description, ''), description, status, assignee_id FROM issues WHERE id = $1 AND project_id = $2 FOR UPDATE",
    )
    .bind(&issue.id)
    .bind(&project.id)
    .fetch_one(&mut *tx)
    .await?;
    let (cur_title, _, cur_description, cur_status, cur_assignee) = current;
    let status_changed = v.status != cur_status;
    let changed = v.title != cur_title
        || v.description != cur_description
        || status_changed
        || v.assignee_id != cur_assignee;
    if changed {
        sqlx::query("UPDATE issues SET title=$3, description=$4, status=$5, assignee_id=$6, updated_at=now() WHERE id=$2 AND project_id=$1")
            .bind(&project.id)
            .bind(&issue.id)
            .bind(&v.title)
            .bind(&v.description)
            .bind(&v.status)
            .bind(&v.assignee_id)
            .execute(&mut *tx)
            .await?;
    }
    if status_changed {
        sqlx::query("INSERT INTO issue_status_history (id, issue_id, from_status, to_status, changed_by) VALUES ($1,$2,$3,$4,$5)")
            .bind(new_id())
            .bind(&issue.id)
            .bind(&cur_status)
            .bind(&v.status)
            .bind(&user.id)
            .execute(&mut *tx)
            .await?;
    }
    // Labels: apply only the difference. Label changes do not touch updated_at.
    let existing: Vec<String> = sqlx::query_scalar("SELECT label_id FROM issue_labels WHERE issue_id = $1")
        .bind(&issue.id)
        .fetch_all(&mut *tx)
        .await?;
    for l in existing.iter().filter(|l| !v.label_ids.contains(l)) {
        sqlx::query("DELETE FROM issue_labels WHERE issue_id = $1 AND label_id = $2")
            .bind(&issue.id)
            .bind(l)
            .execute(&mut *tx)
            .await?;
    }
    for l in v.label_ids.iter().filter(|l| !existing.contains(l)) {
        sqlx::query("INSERT INTO issue_labels (issue_id, label_id, project_id) VALUES ($1,$2,$3)")
            .bind(&issue.id)
            .bind(l)
            .bind(&project.id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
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
