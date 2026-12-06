package auth

import (
	"go.laravel.com/auth"
	"go.laravel.com/hash"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/rules"
)

type Register struct {
	Name     string `json:"name"`
	Email    string `json:"email" transform:"lowercase"`
	Password string `json:"password"`
}

func (f *Register) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rules.Required, rules.Max(50)).Label("名前"),
		rule.Field(&f.Email, rules.Required, rules.Max(254), rules.Email,
			model.Unique[models.User]().Message("このメールアドレスは既に登録されています。")).Label("メールアドレス"),
		rule.Field(&f.Password, rules.Required, rules.Min(8), rules.Max(128)).Label("パスワード"),
	)
}

func CreateRegistration(r *web.Request) *web.Response {
	return inertia.Render("Auth/Register")
}

func StoreRegistration(r *web.Request) *web.Response {
	form, err := r.Validate[Register]()
	if err != nil {
		return web.Fail(err)
	}

	hashed, err := hash.Make(r, form.Password)
	if err != nil {
		return web.Fail(err)
	}

	user := models.User{Name: form.Name, Email: form.Email, Password: hashed}
	if err := model.Create(r, &user); err != nil {
		return web.Fail(err)
	}

	if err := auth.Login(r, &user, false); err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("home")
}
