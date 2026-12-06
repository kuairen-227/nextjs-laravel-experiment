package middleware

import (
	"net/http"

	contractshttp "github.com/goravel/framework/contracts/http"

	"goravel/app/http/controllers"
)

type requireAuth struct{}

func (requireAuth) Signature() string { return "app:require_auth" }

// Handle redirects guests to /login (remembering GET targets) and never caches protected pages.
func (requireAuth) Handle(ctx contractshttp.Context) {
	ctx.Response().Header("Cache-Control", "no-store")
	if controllers.CurrentUser(ctx) == nil {
		if ctx.Request().Method() == http.MethodGet {
			ctx.Request().Session().Put("intended", ctx.Request().Origin().URL.RequestURI())
		}
		ctx.Response().Redirect(http.StatusSeeOther, "/login").Render()
		ctx.Request().Abort(http.StatusSeeOther)
		return
	}
	ctx.Request().Next()
}

// RequireAuth guards routes that need a logged-in user.
func RequireAuth() contractshttp.Middleware { return requireAuth{} }

type guest struct{}

func (guest) Signature() string { return "app:guest" }

// Handle sends logged-in users away from login/register.
func (guest) Handle(ctx contractshttp.Context) {
	ctx.Response().Header("Cache-Control", "no-store")
	if controllers.CurrentUser(ctx) != nil {
		ctx.Response().Redirect(http.StatusSeeOther, "/projects").Render()
		ctx.Request().Abort(http.StatusSeeOther)
		return
	}
	ctx.Request().Next()
}

func Guest() contractshttp.Middleware { return guest{} }
