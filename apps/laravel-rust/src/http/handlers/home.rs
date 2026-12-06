use laravel::auth::Auth;
use laravel::inertia::{self, Page, props};

use crate::http::handlers::projects;
use crate::models::User;

pub async fn show(auth: Auth<User>) -> laravel::Result<Page> {
    match auth.user().await? {
        Some(user) => projects::index(&user).await,
        None => Ok(inertia::render("Entry", props! { mode => "login" })),
    }
}
