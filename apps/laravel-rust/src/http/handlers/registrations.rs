use laravel::auth::Auth;
use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;

use crate::http::handlers::home;
use crate::models::User;
use crate::support::password;

#[laravel::input]
#[validate(anyone)]
pub struct Register {
    #[validate(
        required.message("名前を入力してください"),
        max_length(50).message("名前は50文字以内で入力してください")
    )]
    name: String,
    #[transform(lowercase)]
    #[validate(
        bail,
        required.message("メールアドレスを入力してください"),
        email.message("メールアドレスの形式が正しくありません"),
        max_length(254).message("メールアドレスは254文字以内で入力してください"),
        unique(User::email).message("このメールアドレスは既に登録されています")
    )]
    email: String,
    #[validate(
        required.message("パスワードを入力してください"),
        min_length(8).message("パスワードは8文字以上で入力してください"),
        max_length(128).message("パスワードは128文字以内で入力してください")
    )]
    password: String,
}

pub async fn create() -> Page {
    inertia::render("Entry", props! { mode => "register" })
}

pub async fn store(auth: Auth<User>, Valid(form): Valid<Register>) -> laravel::Result<Redirect> {
    let user = create!(User {
        name: &form.name,
        email: &form.email,
        password: &password::for_bcrypt(&form.password),
    })
    .await?;

    auth.login(&user).await?;

    Ok(Redirect::intended(home::show, ()))
}
