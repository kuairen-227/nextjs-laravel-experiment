package controllers

import (
	"github.com/goravel/framework/contracts/http"
	goravelsession "github.com/goravel/framework/session"

	"goravel/app/models"
	"goravel/app/services"
	"goravel/app/support"
)

type AuthController struct{}

func NewAuthController() *AuthController { return &AuthController{} }

func (c *AuthController) ShowRegister(ctx http.Context) http.Response {
	return Render(ctx, "Auth/Register", nil)
}

func (c *AuthController) Register(ctx http.Context) http.Response {
	u, errs := services.Register(Input(ctx, "name"), Input(ctx, "email"), Input(ctx, "password"))
	if errs.Any() {
		return RedirectWithErrors(ctx, "/register", errs)
	}
	return c.loginAs(ctx, u)
}

func (c *AuthController) ShowLogin(ctx http.Context) http.Response {
	return Render(ctx, "Auth/Login", nil)
}

func (c *AuthController) Login(ctx http.Context) http.Response {
	u := services.Authenticate(Input(ctx, "email"), Input(ctx, "password"))
	if u == nil {
		return RedirectWithErrors(ctx, "/login", support.Errors{"form": "メールアドレスまたはパスワードが正しくありません。"})
	}
	return c.loginAs(ctx, u)
}

func (c *AuthController) loginAs(ctx http.Context, u *models.User) http.Response {
	s := ctx.Request().Session()
	intended, _ := s.Get("intended").(string)
	_ = s.Regenerate()
	goravelsession.WriteCookie(ctx, s)
	s.Put("user_id", u.ID)
	s.Forget("intended")
	if to := safeRedirect(intended); to != "" {
		return Redirect(ctx, to)
	}
	return Redirect(ctx, "/projects")
}

func (c *AuthController) Logout(ctx http.Context) http.Response {
	s := ctx.Request().Session()
	s.Flush()
	_ = s.Invalidate()
	goravelsession.WriteCookie(ctx, s)
	// Ask the next rendered page (login) to clear encrypted client history so Back
	// cannot restore protected pages (see share() in HandleInertiaRequests).
	s.Put("clear_history", true)
	return Redirect(ctx, "/login")
}
