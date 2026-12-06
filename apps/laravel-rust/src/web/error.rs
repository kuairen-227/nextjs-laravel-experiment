use axum::response::{Html, IntoResponse, Response};
use axum::http::StatusCode;

/// Handler error: either a ready-made response (redirect, 404 page, ...) or an
/// internal failure that is logged and shown as a generic message (no details).
pub enum AppError {
    Resp(Response),
    Internal(String),
}

pub type Res = Result<Response, AppError>;

impl From<Response> for AppError {
    fn from(r: Response) -> Self {
        AppError::Resp(r)
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        AppError::Internal(e.to_string())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match self {
            AppError::Resp(r) => r,
            AppError::Internal(msg) => {
                tracing::error!(error = %msg, "internal error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    [(axum::http::header::CACHE_CONTROL, "no-store")],
                    Html("<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\"><title>エラー</title></head><body><h1>エラーが発生しました</h1><p>しばらくしてからもう一度お試しください。</p><p><a href=\"/projects\">プロジェクト一覧へ戻る</a></p></body></html>"),
                )
                    .into_response()
            }
        }
    }
}
