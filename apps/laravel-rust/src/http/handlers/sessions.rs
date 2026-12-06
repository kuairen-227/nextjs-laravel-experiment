use laravel::auth::Auth;
use laravel::inertia::{self, Inertia, Page, props};
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::http::handlers::home;
use crate::models::User;
use crate::support::password;

#[laravel::input]
#[validate(anyone)]
pub struct Login {
    #[transform(lowercase)]
    #[validate(required.message("メールアドレスを入力してください"))]
    email: String,
    #[validate(required.message("パスワードを入力してください"))]
    password: String,
}

#[laravel::auth::page(login)]
pub async fn create() -> Page {
    inertia::render("Entry", props! { mode => "login" })
}

pub async fn store(auth: Auth<User>, Valid(form): Valid<Login>) -> laravel::Result<Redirect> {
    let credentials = password::for_bcrypt(&form.password);

    let Some(user) = auth.validate(&form.email, &credentials).await? else {
        invalid!(email => "メールアドレスまたはパスワードが正しくありません");
    };

    auth.login(&user).await?;

    Ok(Redirect::intended(home::show, ()))
}

pub async fn destroy(auth: Auth<User>, inertia: Inertia) -> laravel::Result<Redirect> {
    auth.logout().await?;

    inertia.clear_history();

    Ok(Redirect::to("/"))
}
