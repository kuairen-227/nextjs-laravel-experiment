use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::Json,
    response::{IntoResponse, Response},
};
use axum::http::{header, StatusCode};
use serde::Deserialize;
use serde_json::json;

use super::{
    common::new_id,
    error::{AppError, Res},
    session::{clear_session_cookie, hash_token, random_token, redirect, safe_next, session_cookie, Req},
    validate::{self, Errors},
};

pub fn hash_password(pw: &str) -> Result<String, Box<dyn std::error::Error + Send + Sync>> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(pw.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| e.to_string().into())
}

fn verify_password(hash: &str, pw: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(h) => Argon2::default().verify_password(pw.as_bytes(), &h).is_ok(),
        Err(_) => false,
    }
}

// Verified against when the e-mail is unknown, to keep timing similar.
fn dummy_hash() -> &'static str {
    static H: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    H.get_or_init(|| hash_password("dummy-password").unwrap_or_default())
}

async fn start_session(
    pool: &sqlx::PgPool,
    user_id: &str,
    to: &str,
) -> Result<Response, AppError> {
    let token = random_token();
    sqlx::query("INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)")
        .bind(hash_token(&token))
        .bind(user_id)
        .execute(pool)
        .await?;
    let mut resp = redirect(to);
    resp.headers_mut()
        .append(header::SET_COOKIE, session_cookie(&token));
    Ok(resp)
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct NextQuery {
    next: Option<String>,
}

pub async fn register_form(req: Req) -> Res {
    if req.user.is_some() {
        return Ok(redirect("/projects"));
    }
    Ok(req.render("Auth/Register", json!({ "values": {"name": "", "email": ""} })))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct RegisterIn {
    name: String,
    email: String,
    password: String,
}

pub async fn register(req: Req, Json(input): Json<RegisterIn>) -> Res {
    let mut errors = Errors::new();
    let name = validate::required(&mut errors, "name", "名前", &input.name, 50);
    let email = validate::email(&mut errors, "email", &input.email);
    let pw_len = input.password.chars().count();
    if pw_len < 8 || pw_len > 128 {
        errors.insert("password".into(), "パスワードは8〜128文字で入力してください".into());
    }
    let values = json!({ "name": input.name, "email": input.email });
    if !errors.is_empty() {
        return Ok(req.invalid("Auth/Register", json!({ "values": values }), &errors));
    }
    let hash = hash_password(&input.password).map_err(|e| AppError::Internal(e.to_string()))?;
    let id = new_id();
    let res = sqlx::query("INSERT INTO users (id, name, email, password_hash) VALUES ($1,$2,$3,$4)")
        .bind(&id)
        .bind(&name)
        .bind(&email)
        .bind(&hash)
        .execute(&req.st.pool)
        .await;
    match res {
        Ok(_) => start_session(&req.st.pool, &id, "/projects").await,
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => {
            errors.insert("email".into(), "このメールアドレスは既に登録されています".into());
            Ok(req.invalid("Auth/Register", json!({ "values": values }), &errors))
        }
        Err(e) => Err(e.into()),
    }
}

pub async fn login_form(
    req: Req,
    axum::extract::Query(q): axum::extract::Query<NextQuery>,
) -> Res {
    let next = safe_next(q.next.as_deref());
    if req.user.is_some() {
        return Ok(redirect(next.as_deref().unwrap_or("/projects")));
    }
    Ok(req.render("Auth/Login", json!({ "next": next, "values": {"email": ""} })))
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct LoginIn {
    email: String,
    password: String,
    next: Option<String>,
}

pub async fn login(req: Req, Json(input): Json<LoginIn>) -> Res {
    let next = safe_next(input.next.as_deref());
    let email = input.email.trim().to_lowercase();
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT id, password_hash FROM users WHERE lower(email) = $1")
            .bind(&email)
            .fetch_optional(&req.st.pool)
            .await?;
    let ok = match &row {
        Some((_, hash)) => verify_password(hash, &input.password),
        None => {
            let _ = verify_password(dummy_hash(), &input.password);
            false
        }
    };
    match (ok, row) {
        (true, Some((id, _))) => {
            start_session(&req.st.pool, &id, next.as_deref().unwrap_or("/projects")).await
        }
        _ => {
            let mut errors = Errors::new();
            errors.insert(
                "email".into(),
                "メールアドレスまたはパスワードが正しくありません".into(),
            );
            Ok(req.invalid(
                "Auth/Login",
                json!({ "next": next, "values": {"email": input.email} }),
                &errors,
            ))
        }
    }
}

pub async fn logout(req: Req) -> Res {
    if let Some(t) = &req.session_token {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(hash_token(t))
            .execute(&req.st.pool)
            .await?;
    }
    Ok((
        StatusCode::NO_CONTENT,
        [
            (header::SET_COOKIE, clear_session_cookie()),
            (
                header::CACHE_CONTROL,
                axum::http::HeaderValue::from_static("no-store"),
            ),
        ],
    )
        .into_response())
}
