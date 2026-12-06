package routes

import (
	"github.com/goravel/framework/contracts/http"
	"github.com/goravel/framework/contracts/route"
	"github.com/goravel/framework/facades"
	httpmiddleware "github.com/goravel/framework/http/middleware"
	sessionmiddleware "github.com/goravel/framework/session/middleware"

	"goravel/app/http/controllers"
	appmiddleware "goravel/app/http/middleware"
)

func Web() {
	facades.Route().Static("public", "./public")
	facades.Route().Static("build", "./public/build")

	web := facades.Route().Middleware(
		sessionmiddleware.StartSession(),
		httpmiddleware.VerifyCsrfToken(),
		appmiddleware.HandleInertiaRequests(),
	)

	web.Group(func(router route.Router) {
		auth := controllers.NewAuthController()
		router.Middleware(appmiddleware.Guest()).Group(func(g route.Router) {
			g.Get("/register", auth.ShowRegister)
			g.Post("/register", auth.Register)
			g.Get("/login", auth.ShowLogin)
			g.Post("/login", auth.Login)
		})

		router.Middleware(appmiddleware.RequireAuth()).Group(func(g route.Router) {
			g.Get("/", func(ctx http.Context) http.Response { return controllers.Redirect(ctx, "/projects") })
			g.Post("/logout", auth.Logout)

			projects := controllers.NewProjectController()
			g.Get("/projects", projects.Index)
			g.Get("/projects/new", projects.Create)
			g.Post("/projects", projects.Store)
			g.Get("/projects/{project}", projects.Show)
			g.Get("/projects/{project}/edit", projects.Edit)
			g.Put("/projects/{project}", projects.Update)
			g.Delete("/projects/{project}", projects.Destroy)

			labels := controllers.NewLabelController()
			g.Get("/projects/{project}/labels", labels.Index)
			g.Post("/projects/{project}/labels", labels.Store)
			g.Delete("/projects/{project}/labels/{label}", labels.Destroy)

			notifications := controllers.NewNotificationController()
			g.Get("/notifications", notifications.Index)
			g.Get("/notifications/{notification}/open", notifications.Open)
			g.Put("/notifications/{notification}/read", notifications.Read)

			members := controllers.NewMemberController()
			g.Get("/projects/{project}/members", members.Index)
			g.Post("/projects/{project}/members", members.Store)
			g.Delete("/projects/{project}/members/{user}", members.Destroy)

			issues := controllers.NewIssueController()
			g.Post("/projects/{project}/issues/{issue}/comments", issues.StoreComment)
			g.Post("/projects/{project}/issues/{issue}/labels", issues.AttachLabel)
			g.Delete("/projects/{project}/issues/{issue}/labels/{label}", issues.DetachLabel)
			g.Get("/projects/{project}/issues/new", issues.Create)
			g.Post("/projects/{project}/issues", issues.Store)
			g.Get("/projects/{project}/issues/{issue}", issues.Show)
			g.Get("/projects/{project}/issues/{issue}/edit", issues.Edit)
			g.Put("/projects/{project}/issues/{issue}", issues.Update)
			g.Delete("/projects/{project}/issues/{issue}", issues.Destroy)
		})
	})

	// Unknown URLs: guests go to login, users see the common not-found page.
	facades.Route().Fallback(func(ctx http.Context) http.Response { return controllers.NotFound(ctx) })
}
