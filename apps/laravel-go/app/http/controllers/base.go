package controllers

import (
	"strings"

	"github.com/goravel/framework/contracts/http"
	inertiafacades "github.com/goravel/inertia/facades"

	"goravel/app/models"
	"goravel/app/services"
	"goravel/app/support"
)

const userCtxKey = "auth_user"

// CurrentUser resolves the logged-in user from the session (cached per request).
func CurrentUser(ctx http.Context) *models.User {
	if v := ctx.Value(userCtxKey); v != nil {
		u, _ := v.(*models.User)
		return u
	}
	var u *models.User
	if ctx.Request().HasSession() {
		if id, ok := ctx.Request().Session().Get("user_id").(string); ok {
			u = services.FindUser(id)
		}
	}
	ctx.WithValue(userCtxKey, u)
	return u
}

// statusResponse sets the HTTP status before delegating to the wrapped response.
type statusResponse struct {
	ctx   http.Context
	code  int
	inner http.Response
}

func (r *statusResponse) Render() error {
	r.ctx.Response().Writer().WriteHeader(r.code)
	return r.inner.Render()
}

// Render renders an Inertia page.
func Render(ctx http.Context, component string, props map[string]any) http.Response {
	if props == nil {
		props = map[string]any{}
	}
	return inertiafacades.Inertia().Render(ctx, component, props)
}

// NotFound renders the common "見つかりません" page (also used for forbidden targets).
func NotFound(ctx http.Context) http.Response {
	return &statusResponse{ctx: ctx, code: 404, inner: Render(ctx, "Errors/NotFound", nil)}
}

// Redirect performs an Inertia-aware redirect.
func Redirect(ctx http.Context, url string) http.Response {
	return inertiafacades.Inertia().Redirect(ctx, url)
}

// RedirectWithErrors flashes validation errors and redirects back to url.
func RedirectWithErrors(ctx http.Context, url string, errs support.Errors) http.Response {
	m := map[string]string(errs)
	ctx.Request().Session().Flash("errors", m)
	return Redirect(ctx, url)
}

// Input returns a trimmed-nothing raw string input.
func Input(ctx http.Context, key string) string { return ctx.Request().Input(key) }

// safeRedirect only allows same-site absolute paths.
func safeRedirect(p string) string {
	if strings.HasPrefix(p, "/") && !strings.HasPrefix(p, "//") && !strings.HasPrefix(p, "/\\") {
		return p
	}
	return ""
}
