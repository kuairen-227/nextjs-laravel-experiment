//! Application web layer: an axum router with Inertia (React) pages.
//!
//! Loco owns configuration, database connection, migrations, CLI/tasks and
//! the server lifecycle. The application routes are one `Router<AppState>`
//! attached through `WebInitializer::after_routes`; `AppState` carries the
//! `InertiaConfig` required by the `axum-inertia` extractor (Loco's own
//! `AppContext` cannot implement `FromRef<InertiaConfig>` due to the orphan rule).
use async_trait::async_trait;
use axum::{
    extract::FromRef,
    middleware,
    routing::{get, post},
    Router as AxumRouter,
};
use axum_inertia::{vite, InertiaConfig};
use loco_rs::{app::AppContext, app::Initializer, Result};
use sqlx::PgPool;
use tower_http::services::ServeDir;

pub mod auth;
pub mod comments;
pub mod common;
pub mod error;
pub mod issues;
pub mod labels;
pub mod members;
pub mod notifications;
pub mod projects;
pub mod session;
pub mod validate;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub inertia: InertiaConfig,
}

impl FromRef<AppState> for InertiaConfig {
    fn from_ref(s: &AppState) -> Self {
        s.inertia.clone()
    }
}

pub fn dist_dir() -> String {
    std::env::var("FRONTEND_DIST").unwrap_or_else(|_| "frontend/dist".to_string())
}

fn inertia_config() -> InertiaConfig {
    let manifest = format!("{}/.vite/manifest.json", dist_dir());
    match vite::Production::new(&manifest, "src/main.tsx") {
        Ok(p) => p.lang("ja").title("Issue Tracker").into_config(),
        Err(e) => {
            tracing::warn!("vite manifest not available ({manifest}): {e}; using stub layout");
            InertiaConfig::new(
                Some("stub".to_string()),
                Box::new(|page| {
                    format!(
                        "<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\"><title>Issue Tracker</title></head><body><div id=\"app\" data-page=\"{}\"></div></body></html>",
                        page.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;")
                    )
                }),
            )
        }
    }
}

pub fn router(state: AppState) -> AxumRouter {
    let dist = dist_dir();
    AxumRouter::new()
        .route("/", get(projects::root))
        .route("/register", get(auth::register_form).post(auth::register))
        .route("/login", get(auth::login_form).post(auth::login))
        .route("/logout", post(auth::logout))
        .route("/projects", get(projects::index))
        .route(
            "/projects/new",
            get(projects::new_form).post(projects::create),
        )
        .route(
            "/projects/{pid}",
            get(projects::show).delete(projects::destroy),
        )
        .route(
            "/projects/{pid}/edit",
            get(projects::edit_form).post(projects::update),
        )
        .route(
            "/projects/{pid}/issues/new",
            get(issues::new_form).post(issues::create),
        )
        // POST on the issue URL adds a comment (keeps the URL stable when the
        // comment form is re-rendered with validation errors).
        .route(
            "/projects/{pid}/issues/{iid}",
            get(issues::show)
                .delete(issues::destroy)
                .post(comments::create),
        )
        .route(
            "/projects/{pid}/issues/{iid}/edit",
            get(issues::edit_form).post(issues::update),
        )
        .route(
            "/projects/{pid}/members",
            get(members::index).post(members::add),
        )
        .route(
            "/projects/{pid}/members/{uid}",
            axum::routing::delete(members::remove),
        )
        .route(
            "/projects/{pid}/labels",
            get(labels::index).post(labels::create),
        )
        .route(
            "/projects/{pid}/labels/{lid}",
            axum::routing::delete(labels::destroy),
        )
        .route("/notifications", get(notifications::index))
        .route("/notifications/{id}/open", post(notifications::open))
        .route("/notifications/{id}/read", post(notifications::read))
        .nest_service("/assets", ServeDir::new(format!("{dist}/assets")))
        .fallback(common::not_found_fallback)
        .layer(middleware::from_fn(session::csrf))
        .layer(middleware::from_fn(session::security_headers))
        .with_state(state)
}

pub struct WebInitializer;

#[async_trait]
impl Initializer for WebInitializer {
    fn name(&self) -> String {
        "web".to_string()
    }

    async fn after_routes(
        &self,
        router: axum::Router,
        ctx: &AppContext,
    ) -> Result<axum::Router> {
        let state = AppState {
            pool: ctx.db.get_postgres_connection_pool().clone(),
            inertia: inertia_config(),
        };
        Ok(router.merge(router_with(state)))
    }
}

fn router_with(state: AppState) -> AxumRouter {
    router(state)
}
