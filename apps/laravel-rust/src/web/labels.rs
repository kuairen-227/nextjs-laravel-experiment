use axum::extract::{Json, Path};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;

use super::{
    common::new_id,
    error::Res,
    projects::project_or_404,
    session::{redirect, Req},
    validate::{self, Errors},
};

/// The fixed label colour palette shared by all three implementations
/// (decided by the experiment owner; see decisions.md): hex value and Japanese
/// name, in display order. A label stores the hex value (or NULL for none).
pub const PALETTE: [(&str, &str); 8] = [
    ("#d73a4a", "赤"),
    ("#e99695", "桃"),
    ("#fbca04", "黄"),
    ("#0e8a16", "緑"),
    ("#1d76db", "青"),
    ("#5319e7", "紫"),
    ("#6a737d", "灰"),
    ("#c5def5", "水色"),
];

pub fn palette_json() -> serde_json::Value {
    json!(PALETTE
        .iter()
        .map(|(hex, name)| json!({"key": hex, "name": name, "hex": hex}))
        .collect::<Vec<_>>())
}

/// The stored colour is already the hex value; unknown values are not shown.
pub fn color_hex(color: &Option<String>) -> Option<&'static str> {
    let c = color.as_deref()?;
    PALETTE.iter().find(|(h, _)| *h == c).map(|(h, _)| *h)
}

#[derive(Serialize, Clone, sqlx::FromRow)]
pub struct LabelView {
    pub id: String,
    pub name: String,
    pub color: Option<String>,
    #[sqlx(skip)]
    pub color_hex: Option<String>,
}

impl LabelView {
    pub fn finish(mut self) -> Self {
        self.color_hex = color_hex(&self.color).map(str::to_string);
        self
    }
}

pub async fn for_project(pool: &PgPool, pid: &str) -> Result<Vec<LabelView>, sqlx::Error> {
    let rows = sqlx::query_as::<_, LabelView>(
        "SELECT id, name, color FROM labels WHERE project_id = $1 ORDER BY lower(name), id",
    )
    .bind(pid)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(LabelView::finish).collect())
}

fn page_props(project: &super::projects::ProjectCtx, labels: Vec<LabelView>, name: &str, color: &str) -> serde_json::Value {
    json!({
        "project": project.to_json(),
        "labels": labels,
        "palette": palette_json(),
        "values": { "name": name, "color": color },
    })
}

/// Any participant may look at and manage the project's labels.
pub async fn index(req: Req, Path(pid): Path<String>) -> Res {
    let (req, _user, project) = project_or_404(req, &pid).await?;
    let labels = for_project(&req.st.pool, &project.id).await?;
    Ok(req.render("Labels/Index", page_props(&project, labels, "", "")))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct LabelIn {
    name: String,
    color: String,
}

pub async fn create(req: Req, Path(pid): Path<String>, Json(input): Json<LabelIn>) -> Res {
    let (req, _user, project) = project_or_404(req, &pid).await?;
    let mut errors = Errors::new();
    let name = validate::required(&mut errors, "name", "ラベル名", &input.name, 50);
    let color = input.color.trim().to_lowercase();
    let color = color.as_str();
    if !color.is_empty() && !PALETTE.iter().any(|(h, _)| *h == color) {
        errors.insert("color".into(), "色はパレットから選択してください".into());
    }
    if errors.is_empty() {
        let res = sqlx::query("INSERT INTO labels (id, project_id, name, color) VALUES ($1,$2,$3,$4)")
            .bind(new_id())
            .bind(&project.id)
            .bind(&name)
            .bind(if color.is_empty() { None } else { Some(color) })
            .execute(&req.st.pool)
            .await;
        match res {
            Ok(_) => return Ok(redirect(&format!("/projects/{}/labels", project.id))),
            Err(sqlx::Error::Database(e)) if e.is_unique_violation() => {
                errors.insert("name".into(), "同じ名前のラベルが既に存在します".into());
            }
            Err(e) => return Err(e.into()),
        }
    }
    let labels = for_project(&req.st.pool, &project.id).await?;
    Ok(req.invalid("Labels/Index", page_props(&project, labels, &input.name, &input.color), &errors))
}

/// Deleting a label also removes it from every issue (ON DELETE CASCADE).
pub async fn destroy(req: Req, Path((pid, lid)): Path<(String, String)>) -> Res {
    let (req, _user, project) = project_or_404(req, &pid).await?;
    let res = sqlx::query("DELETE FROM labels WHERE id = $1 AND project_id = $2")
        .bind(&lid)
        .bind(&project.id)
        .execute(&req.st.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Ok(req.not_found());
    }
    Ok(redirect(&format!("/projects/{}/labels", project.id)))
}
