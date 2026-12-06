package middleware

import (
	"github.com/goravel/framework/contracts/http"
	"github.com/goravel/framework/facades"

	inertiafacades "github.com/goravel/inertia/facades"
	inertiamw "github.com/goravel/inertia/middleware"

	"goravel/app/http/controllers"
)

// HandleInertiaRequests carries the Inertia protocol plus the app's shared props.
func HandleInertiaRequests() http.Middleware {
	return inertiamw.Handle(inertiamw.Options{Share: share})
}

func share(ctx http.Context) map[string]any {
	var user any
	if u := controllers.CurrentUser(ctx); u != nil {
		user = map[string]any{"id": u.ID, "name": u.Name, "email": u.Email}
	}
	if user != nil {
		inertiafacades.Inertia().EncryptHistory(ctx)
	}
	if ctx.Request().HasSession() && ctx.Request().Session().Has("clear_history") {
		ctx.Request().Session().Forget("clear_history")
		inertiafacades.Inertia().ClearHistory(ctx)
	}
	token := ""
	if ctx.Request().HasSession() {
		token = ctx.Request().Session().Token()
	}
	return map[string]any{
		"appName":   facades.Config().GetString("app.name"),
		"auth":      map[string]any{"user": user},
		"csrfToken": token,
	}
}
