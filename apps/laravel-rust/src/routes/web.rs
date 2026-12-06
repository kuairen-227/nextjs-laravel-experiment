use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;

use crate::http::handlers::{
    comments, home, issue_labels, issues, labels, members, notifications, projects, registrations, sessions,
};

pub fn routes(route: &mut Router) {
    route.get("/", home::show);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", sessions::create);
        route.post("/login", sessions::store);
        route.get("/register", registrations::create);
        route.post("/register", registrations::store);
    });

    route.middleware(Authenticate).group(|route| {
        route.post("/logout", sessions::destroy);

        route.get("/projects/create", projects::create);
        route.post("/projects", projects::store);
        route.get("/projects/{project}", projects::show);
        route.get("/projects/{project}/edit", projects::edit);
        route.put("/projects/{project}", projects::update);
        route.delete("/projects/{project}", projects::destroy);

        route.get("/projects/{project}/issues/create", issues::create);
        route.post("/projects/{project}/issues", issues::store);
        route.get("/projects/{project}/issues/{issue}", issues::show);
        route.get("/projects/{project}/issues/{issue}/edit", issues::edit);
        route.put("/projects/{project}/issues/{issue}", issues::update);
        route.delete("/projects/{project}/issues/{issue}", issues::destroy);
        route.post("/projects/{project}/issues/{issue}/comments", comments::store);

        route.put("/projects/{project}/issues/{issue}/labels", issue_labels::update);

        route.get("/projects/{project}/labels", labels::index);
        route.post("/projects/{project}/labels", labels::store);
        route.delete("/projects/{project}/labels/{label}", labels::destroy);

        route.get("/notifications", notifications::index);
        route.get("/notifications/{notification}", notifications::show);

        route.get("/projects/{project}/members", members::index);
        route.post("/projects/{project}/members", members::store);
        route.delete("/projects/{project}/members/{membership}", members::destroy);
    });

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}
