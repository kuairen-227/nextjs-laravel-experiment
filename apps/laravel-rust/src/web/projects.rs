use axum::{
    extract::{Json, Path},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;

use super::{
    common::{jst, new_id},
    error::{AppError, Res},
    issues,
    session::{redirect, Req, User},
    validate::{self, Errors},
};

/// A project as seen by one of its participants.
#[derive(sqlx::FromRow)]
pub struct ProjectCtx {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub owner_id: String,
    pub owner_name: String,
    pub role: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl ProjectCtx {
    pub fn is_owner(&self) -> bool {
        self.role == "owner"
    }

    pub fn to_json(&self) -> serde_json::Value {
        json!({
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "owner_name": self.owner_name,
            "role": self.role,
            "created_at": jst(self.created_at),
            "updated_at": jst(self.updated_at),
        })
    }
}

/// Returns the project only if `user_id` participates in it.
pub async fn find_project(
    pool: &PgPool,
    pid: &str,
    user_id: &str,
) -> Result<Option<ProjectCtx>, sqlx::Error> {
    sqlx::query_as::<_, ProjectCtx>(
        "SELECT p.id, p.name, p.description, p.owner_id, o.name AS owner_name, m.role,
                p.created_at, p.updated_at
         FROM projects p
         JOIN project_memberships m ON m.project_id = p.id AND m.user_id = $2
         JOIN users o ON o.id = p.owner_id
         WHERE p.id = $1",
    )
    .bind(pid)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/// Loads a project for the requester or produces the "not found" page.
pub async fn project_or_404(
    req: Req,
    pid: &str,
) -> Result<(Req, User, ProjectCtx), AppError> {
    let user = req.require_user()?;
    match find_project(&req.st.pool, pid, &user.id).await? {
        Some(p) => Ok((req, user, p)),
        None => Err(req.not_found().into()),
    }
}

pub async fn root(req: Req) -> Res {
    Ok(redirect(if req.user.is_some() { "/projects" } else { "/login" }))
}

#[derive(Serialize, sqlx::FromRow)]
struct ProjectRow {
    id: String,
    name: String,
    description: Option<String>,
    role: String,
    owner_name: String,
}

pub async fn index(req: Req) -> Res {
    let user = req.require_user()?;
    let projects = sqlx::query_as::<_, ProjectRow>(
        "SELECT p.id, p.name, p.description, m.role, o.name AS owner_name
         FROM project_memberships m
         JOIN projects p ON p.id = m.project_id
         JOIN users o ON o.id = p.owner_id
         WHERE m.user_id = $1
         ORDER BY p.created_at DESC, p.id",
    )
    .bind(&user.id)
    .fetch_all(&req.st.pool)
    .await?;
    Ok(req.render("Projects/Index", json!({ "projects": projects })))
}

pub async fn new_form(req: Req) -> Res {
    req.require_user()?;
    Ok(req.render(
        "Projects/Form",
        json!({ "mode": "create", "values": {"name": "", "description": ""} }),
    ))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct ProjectIn {
    name: String,
    description: String,
}

fn validate_project(input: &ProjectIn, errors: &mut Errors) -> (String, Option<String>) {
    let name = validate::required(errors, "name", "プロジェクト名", &input.name, 100);
    let description = validate::optional(errors, "description", "説明", &input.description, 1000);
    (name, description)
}

pub async fn create(req: Req, Json(input): Json<ProjectIn>) -> Res {
    let user = req.require_user()?;
    let mut errors = Errors::new();
    let (name, description) = validate_project(&input, &mut errors);
    if !errors.is_empty() {
        return Ok(req.invalid(
            "Projects/Form",
            json!({ "mode": "create", "values": {"name": input.name, "description": input.description} }),
            &errors,
        ));
    }
    let id = new_id();
    let mut tx = req.st.pool.begin().await?;
    sqlx::query("INSERT INTO projects (id, name, description, owner_id) VALUES ($1,$2,$3,$4)")
        .bind(&id)
        .bind(&name)
        .bind(&description)
        .bind(&user.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO project_memberships (project_id, user_id, role) VALUES ($1,$2,'owner')")
        .bind(&id)
        .bind(&user.id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(redirect(&format!("/projects/{id}")))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct ListQuery {
    q: String,
    page: String,
    status: String,
    assignee: String,
    unassigned: String,
    label: String,
}

pub async fn show(
    req: Req,
    Path(pid): Path<String>,
    axum::extract::Query(query): axum::extract::Query<ListQuery>,
) -> Res {
    let (req, user, project) = project_or_404(req, &pid).await?;
    let page = query.page.trim().parse::<i64>().unwrap_or(1);
    let non_empty = |s: &str| Some(s.trim().to_string()).filter(|s| !s.is_empty());
    let filters = issues::Filters {
        q: query.q.trim().to_string(),
        status: non_empty(&query.status).filter(|s| s == "Open" || s == "Closed"),
        assignee: non_empty(&query.assignee),
        unassigned: matches!(query.unassigned.trim(), "1" | "true" | "on"),
        label: non_empty(&query.label),
    };
    let (issue_list, pagination) = issues::search(&req.st.pool, &project.id, &filters, page).await?;
    let participants = issues::participants(&req.st.pool, &project.id).await?;
    let labels = super::labels::for_project(&req.st.pool, &project.id).await?;
    Ok(req.render(
        "Projects/Show",
        json!({
            "project": project.to_json(),
            "can_manage": project.is_owner(),
            "me": user.id,
            "issues": issue_list,
            "pagination": pagination,
            "participants": participants,
            "labels": labels,
            "q": filters.q,
            "filters": {
                "q": filters.q,
                "status": filters.status.clone().unwrap_or_default(),
                "assignee": filters.assignee.clone().unwrap_or_default(),
                "unassigned": filters.unassigned,
                "label": filters.label.clone().unwrap_or_default(),
            },
        }),
    ))
}

pub async fn edit_form(req: Req, Path(pid): Path<String>) -> Res {
    let (req, _user, project) = project_or_404(req, &pid).await?;
    if !project.is_owner() {
        return Ok(req.forbidden());
    }
    let values = json!({"name": project.name, "description": project.description.clone().unwrap_or_default()});
    Ok(req.render(
        "Projects/Form",
        json!({ "mode": "edit", "project": project.to_json(), "values": values }),
    ))
}

pub async fn update(req: Req, Path(pid): Path<String>, Json(input): Json<ProjectIn>) -> Res {
    let (req, _user, project) = project_or_404(req, &pid).await?;
    if !project.is_owner() {
        return Ok(req.forbidden());
    }
    let mut errors = Errors::new();
    let (name, description) = validate_project(&input, &mut errors);
    if !errors.is_empty() {
        return Ok(req.invalid(
            "Projects/Form",
            json!({ "mode": "edit", "project": project.to_json(),
                    "values": {"name": input.name, "description": input.description} }),
            &errors,
        ));
    }
    sqlx::query("UPDATE projects SET name=$2, description=$3, updated_at=now() WHERE id=$1")
        .bind(&project.id)
        .bind(&name)
        .bind(&description)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect(&format!("/projects/{}", project.id)))
}

pub async fn destroy(req: Req, Path(pid): Path<String>) -> Res {
    let (req, _user, project) = project_or_404(req, &pid).await?;
    if !project.is_owner() {
        return Ok(req.forbidden());
    }
    // ON DELETE CASCADE removes issues, memberships and all other child rows.
    sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(&project.id)
        .execute(&req.st.pool)
        .await?;
    Ok(redirect("/projects"))
}

