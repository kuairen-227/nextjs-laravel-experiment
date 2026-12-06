//! Loads the common fixture (`fixtures/seed-data.json`, a verbatim copy of
//! `docs/spec/seed-data.json`) into the database.
//!
//! Timestamps are not part of the fixture. They are derived deterministically:
//! issue N (1-based position in the project) gets `BASE + N minutes` for both
//! `created_at` and `updated_at`, so that the default ordering
//! (updated_at DESC) puts the highest-numbered issue first.
use chrono::{DateTime, Duration, TimeZone, Utc};
use serde_json::Value;
use sqlx::PgPool;

use crate::web::auth::hash_password;

const SEED: &str = include_str!("../fixtures/seed-data.json");

pub async fn truncate_all(pool: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(
        "TRUNCATE TABLE notifications, issue_status_history, issue_labels, labels, comments, sessions, project_memberships, issues, projects, users RESTART IDENTITY CASCADE",
    )
    .execute(pool)
    .await?;
    Ok(())
}

fn base_time() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap()
}

pub async fn load(pool: &PgPool, phase: u8) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let seed: Value = serde_json::from_str(SEED)?;
    // Phase 3 starts from the Phase 2 fixture (no retroactive history).
    let key = format!("phase{}", phase.min(2));
    let data = seed.get(&key).ok_or("fixture phase missing")?;
    let mut tx = pool.begin().await?;

    for u in data["users"].as_array().ok_or("users")? {
        let hash = hash_password(u["password"].as_str().ok_or("password")?)?;
        sqlx::query("INSERT INTO users (id, name, email, password_hash, created_at) VALUES ($1,$2,$3,$4,$5)")
            .bind(u["id"].as_str())
            .bind(u["name"].as_str())
            .bind(u["email"].as_str().map(|e| e.to_lowercase()))
            .bind(hash)
            .bind(base_time())
            .execute(&mut *tx)
            .await?;
    }

    for (pi, p) in data["projects"].as_array().ok_or("projects")?.iter().enumerate() {
        let pid = p["id"].as_str().ok_or("project id")?;
        let owner = p["owner"].as_str().ok_or("owner")?;
        let created = base_time() + Duration::hours(pi as i64);
        sqlx::query("INSERT INTO projects (id, name, description, owner_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$5)")
            .bind(pid)
            .bind(p["name"].as_str())
            .bind(p["description"].as_str())
            .bind(owner)
            .bind(created)
            .execute(&mut *tx)
            .await?;
        for m in p["members"].as_array().ok_or("members")? {
            let uid = m.as_str().ok_or("member")?;
            let role = if uid == owner { "owner" } else { "member" };
            sqlx::query("INSERT INTO project_memberships (project_id, user_id, role, joined_at) VALUES ($1,$2,$3,$4)")
                .bind(pid)
                .bind(uid)
                .bind(role)
                .bind(created)
                .execute(&mut *tx)
                .await?;
        }
        for (ii, i) in p["issues"].as_array().ok_or("issues")?.iter().enumerate() {
            let at = base_time() + Duration::days(1) + Duration::minutes(ii as i64 + 1);
            let created_by = i["createdBy"].as_str().unwrap_or(owner);
            sqlx::query("INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)")
                .bind(i["id"].as_str())
                .bind(pid)
                .bind(i["title"].as_str())
                .bind(i["description"].as_str())
                .bind(i["status"].as_str())
                .bind(created_by)
                .bind(i["assignee"].as_str())
                .bind(at)
                .execute(&mut *tx)
                .await?;
        }
    }
    tx.commit().await?;
    Ok(())
}
