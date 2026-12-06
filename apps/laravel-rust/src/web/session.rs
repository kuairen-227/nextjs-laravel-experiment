//! Cookie sessions, CSRF protection, security headers and the per-request
//! context (`Req`) that every page handler uses.
use axum::{
    extract::{FromRequestParts, OriginalUri, Request},
    middleware::Next,
    response::{IntoResponse, Response},
};
use axum_inertia::Inertia;
use axum::http::{header, request::Parts, HeaderMap, HeaderValue, Method, StatusCode};
use rand::RngCore;
use serde::Serialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use sqlx::PgPool;

use super::{error::AppError, AppState};

pub const SESSION_COOKIE: &str = "sid";
pub const CSRF_COOKIE: &str = "XSRF-TOKEN";
const SESSION_DAYS: i64 = 7;

#[derive(Clone, Debug, Serialize, sqlx::FromRow)]
pub struct User {
    pub id: String,
    pub name: String,
    pub email: String,
}

pub fn random_token() -> String {
    let mut b = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut b);
    hex::encode(b)
}

pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    for h in headers.get_all(header::COOKIE) {
        let Ok(s) = h.to_str() else { continue };
        for part in s.split(';') {
            if let Some((k, v)) = part.trim().split_once('=') {
                if k == name {
                    return Some(v.to_string());
                }
            }
        }
    }
    None
}

pub fn session_cookie(token: &str) -> HeaderValue {
    HeaderValue::from_str(&format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}",
        SESSION_DAYS * 86400
    ))
    .unwrap()
}

pub fn clear_session_cookie() -> HeaderValue {
    HeaderValue::from_static("sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0")
}

fn ct_eq(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Double-submit CSRF protection. The `XSRF-TOKEN` cookie (readable by the
/// client) must be echoed in the `X-XSRF-TOKEN` header on every state-changing
/// request; axios (used by Inertia) does this automatically.
pub async fn csrf(req: Request, next: Next) -> Response {
    let cookie = cookie_value(req.headers(), CSRF_COOKIE);
    let safe = matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    if !safe {
        let header_token = req
            .headers()
            .get("x-xsrf-token")
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        let ok = match (&cookie, &header_token) {
            (Some(c), Some(h)) => !c.is_empty() && ct_eq(c, h),
            _ => false,
        };
        if !ok {
            return (
                StatusCode::from_u16(419).unwrap(),
                "ページの有効期限が切れました。再読み込みしてください。",
            )
                .into_response();
        }
    }
    let mut resp = next.run(req).await;
    if cookie.is_none() {
        let v = format!("{CSRF_COOKIE}={}; Path=/; SameSite=Lax", random_token());
        resp.headers_mut()
            .append(header::SET_COOKIE, HeaderValue::from_str(&v).unwrap());
    }
    resp
}

pub async fn security_headers(req: Request, next: Next) -> Response {
    let mut resp = next.run(req).await;
    let h = resp.headers_mut();
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert("x-frame-options", HeaderValue::from_static("DENY"));
    h.insert("referrer-policy", HeaderValue::from_static("same-origin"));
    h.insert(
        "content-security-policy",
        HeaderValue::from_static(
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        ),
    );
    resp
}

pub async fn user_for_token(pool: &PgPool, token: &str) -> Result<Option<User>, sqlx::Error> {
    sqlx::query_as::<_, User>(
        "SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.created_at > now() - make_interval(days => $2::int)",
    )
    .bind(hash_token(token))
    .bind(SESSION_DAYS as i32)
    .fetch_optional(pool)
    .await
}

/// Per-request context: state, Inertia responder, current user, request URI.
pub struct Req {
    pub st: AppState,
    pub inertia: Inertia,
    pub user: Option<User>,
    pub uri: String,
    pub session_token: Option<String>,
}

impl FromRequestParts<AppState> for Req {
    type Rejection = Response;

    async fn from_request_parts(
        parts: &mut Parts,
        st: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let inertia = Inertia::from_request_parts(parts, st)
            .await
            .map_err(IntoResponse::into_response)?;
        let uri = OriginalUri::from_request_parts(parts, st)
            .await
            .map(|u| {
                u.0.path_and_query()
                    .map(|p| p.as_str().to_string())
                    .unwrap_or_else(|| "/".into())
            })
            .unwrap_or_else(|_| "/".into());
        let session_token = cookie_value(&parts.headers, SESSION_COOKIE);
        let user = match &session_token {
            Some(t) => user_for_token(&st.pool, t)
                .await
                .map_err(|e| AppError::Internal(e.to_string()).into_response())?,
            None => None,
        };
        Ok(Req {
            st: st.clone(),
            inertia,
            user,
            uri,
            session_token,
        })
    }
}

/// 303 redirect (required after PUT/PATCH/DELETE in the Inertia protocol).
pub fn redirect(to: &str) -> Response {
    (
        StatusCode::SEE_OTHER,
        [
            (header::LOCATION, to.to_string()),
            (header::CACHE_CONTROL, "no-store".to_string()),
        ],
    )
        .into_response()
}

/// Only same-site relative paths are accepted as a post-login destination.
pub fn safe_next(next: Option<&str>) -> Option<String> {
    let n = next?.trim();
    if n.starts_with('/') && !n.starts_with("//") && !n.contains('\\') && !n.starts_with("/login") {
        Some(n.to_string())
    } else {
        None
    }
}

impl Req {
    /// Requires a logged-in user; otherwise redirects to the login page,
    /// remembering where to come back to.
    pub fn require_user(&self) -> Result<User, AppError> {
        match &self.user {
            Some(u) => Ok(u.clone()),
            None => {
                let to = format!(
                    "/login?next={}",
                    percent_encoding::utf8_percent_encode(
                        &self.uri,
                        percent_encoding::NON_ALPHANUMERIC
                    )
                );
                Err(redirect(&to).into())
            }
        }
    }

    pub fn render_status(self, status: StatusCode, component: &str, props: Value) -> Response {
        let Req { inertia, user, .. } = self;
        let mut obj: Map<String, Value> = match props {
            Value::Object(m) => m,
            _ => Map::new(),
        };
        obj.entry("errors").or_insert_with(|| json!({}));
        obj.insert("auth".into(), json!({ "user": user }));
        let resp = inertia.render(component, Value::Object(obj)).into_response();
        let (mut parts, body) = resp.into_parts();
        parts.status = status;
        parts
            .headers
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        Response::from_parts(parts, body)
    }

    pub fn render(self, component: &str, props: Value) -> Response {
        self.render_status(StatusCode::OK, component, props)
    }

    /// Missing and not-permitted objects both end up here (no existence leak).
    pub fn not_found(self) -> Response {
        self.render_status(StatusCode::NOT_FOUND, "NotFound", json!({}))
    }

    /// Authenticated member lacking the role for the action.
    pub fn forbidden(self) -> Response {
        self.render_status(StatusCode::FORBIDDEN, "Forbidden", json!({}))
    }

    /// Re-render a form page with validation errors (HTTP 422 is not used so
    /// that Inertia shows the page as-is; no data was changed).
    pub fn invalid(self, component: &str, props: Value, errors: &super::validate::Errors) -> Response {
        let mut props = props;
        props["errors"] = json!(errors);
        self.render_status(StatusCode::OK, component, props)
    }
}
