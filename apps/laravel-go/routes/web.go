package routes

import (
	"net/http"

	"go.laravel.com/auth"
	"go.laravel.com/config"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	authhandlers "app/handlers/auth"
	"app/handlers/comments"
	"app/handlers/issues"
	"app/handlers/labels"
	"app/handlers/members"
	"app/handlers/notifications"
	"app/handlers/projects"
)

func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", projects.Index).Name("home")

	route.Middleware(auth.RedirectIfAuthenticated{}).Group(func(route *routing.Router) {
		route.Get("/register", authhandlers.CreateRegistration).Name("register")
		route.Post("/register", authhandlers.StoreRegistration)
		route.Get("/login", authhandlers.CreateSession).Name("login")
		route.Post("/login", authhandlers.StoreSession)
	})

	route.Middleware(auth.Authenticate{}).Group(func(route *routing.Router) {
		route.Post("/logout", authhandlers.DestroySession).Name("logout")

		route.Get("/projects/create", projects.Create).Name("projects.create")
		route.Post("/projects", projects.Store).Name("projects.store")
		route.Get("/projects/{project}", projects.Show).Name("projects.show")
		route.Get("/projects/{project}/edit", projects.Edit).Name("projects.edit")
		route.Put("/projects/{project}", projects.Update).Name("projects.update")
		route.Delete("/projects/{project}", projects.Destroy).Name("projects.destroy")

		route.Get("/projects/{project}/members", members.Index).Name("members.index")
		route.Post("/projects/{project}/members", members.Store).Name("members.store")
		route.Delete("/projects/{project}/members/{user}", members.Destroy).Name("members.destroy")

		route.Get("/projects/{project}/issues/create", issues.Create).Name("issues.create")
		route.Post("/projects/{project}/issues", issues.Store).Name("issues.store")
		route.Get("/projects/{project}/issues/{issue}", issues.Show).Name("issues.show")
		route.Get("/projects/{project}/issues/{issue}/edit", issues.Edit).Name("issues.edit")
		route.Put("/projects/{project}/issues/{issue}", issues.Update).Name("issues.update")
		route.Delete("/projects/{project}/issues/{issue}", issues.Destroy).Name("issues.destroy")

		route.Post("/projects/{project}/issues/{issue}/comments", comments.Store).Name("comments.store")
		route.Put("/projects/{project}/issues/{issue}/labels", labels.Sync).Name("issues.labels.sync")

		route.Get("/projects/{project}/labels", labels.Index).Name("labels.index")
		route.Post("/projects/{project}/labels", labels.Store).Name("labels.store")
		route.Delete("/projects/{project}/labels/{label}", labels.Destroy).Name("labels.destroy")

		route.Get("/notifications", notifications.Index).Name("notifications.index")
		route.Get("/notifications/{notification}", notifications.Open).Name("notifications.open")
	})

	route.Fallback(func(*web.Request) *web.Response {
		return web.Abort(http.StatusNotFound)
	})
}
