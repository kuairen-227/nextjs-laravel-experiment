use axum::response::Response;
use chrono::{DateTime, FixedOffset, Utc};
use serde_json::json;

use super::session::Req;

/// UTC -> JST `YYYY-MM-DD HH:mm`.
pub fn jst(dt: DateTime<Utc>) -> String {
    let jst = FixedOffset::east_opt(9 * 3600).unwrap();
    dt.with_timezone(&jst).format("%Y-%m-%d %H:%M").to_string()
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// Fallback for unknown routes: same "not found" page as missing/forbidden objects.
pub async fn not_found_fallback(req: Req) -> Response {
    req.not_found()
}

pub fn empty() -> serde_json::Value {
    json!({})
}
