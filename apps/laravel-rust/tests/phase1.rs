mod common;

use common::*;
use issue_tracker::app::App;
use loco_rs::testing::prelude::*;
use serde_json::json;
use serial_test::serial;

macro_rules! app_test {
    ($phase:expr, |$server:ident, $ctx:ident| $body:block) => {
        request::<App, _, _>(|$server, $ctx| async move {
            load_fixture(&$ctx, $phase).await;
            $body
        })
        .await;
    };
}

#[tokio::test]
#[serial]
async fn unauthenticated_requests_never_expose_protected_data() {
    app_test!(1, |server, ctx| {
        let c = Client::new(&server).await;
        for path in [
            "/projects",
            "/projects/project-main",
            "/projects/project-main/issues/issue-001",
            "/projects/project-main/issues/issue-001/edit",
            "/projects/new",
        ] {
            let r = c.get(path).await;
            assert_eq!(r.status, 303, "{path}");
            assert!(r.location.as_deref().unwrap().starts_with("/login?next="), "{path}");
            assert!(!r.body.contains("認証画面を作る"));
        }
        let r = c.post("/projects/project-main/issues/new", json!({"title": "x"})).await;
        assert_eq!(r.status, 303);
        assert_eq!(count(&pool(&ctx), "SELECT count(*) FROM issues").await, 3);
    });
}

#[tokio::test]
#[serial]
async fn csrf_token_is_required_for_state_changing_requests() {
    app_test!(1, |server, ctx| {
        let c = Client::logged_in(&server, "alice").await;
        let r = c.post_no_csrf("/projects/new", json!({"name": "no csrf"})).await;
        assert_eq!(r.status, 419);
        assert_eq!(count(&pool(&ctx), "SELECT count(*) FROM projects").await, 2);
        let mut bad = Client::new(&server).await;
        bad.sid = c.sid.clone();
        bad.xsrf = "wrong".into();
        // cookie and header agree with each other but the attacker cannot read
        // the victim's cookie: a mismatching pair must fail.
        let r = server
            .post("/projects/new")
            .add_header("cookie", format!("sid={}; XSRF-TOKEN=aaa", c.sid.clone().unwrap()))
            .add_header("x-xsrf-token", "bbb")
            .json(&json!({"name": "mismatch"}))
            .await;
        assert_eq!(r.status_code().as_u16(), 419);
        assert_eq!(count(&pool(&ctx), "SELECT count(*) FROM projects").await, 2);
    });
}

#[tokio::test]
#[serial]
async fn register_hashes_password_and_rejects_duplicate_email() {
    app_test!(1, |server, ctx| {
        let mut c = Client::new(&server).await;
        let r = c.post("/register", json!({"name": "Eve", "email": " Eve@Example.Test ", "password": "Password123!"})).await;
        assert!(r.is_redirect_to("/projects"), "{} {}", r.status, r.body);
        assert!(r.set_cookie.iter().any(|c| c.starts_with("sid=") && c.contains("HttpOnly")));
        c.sid = r.set_cookie.iter().find_map(|c| c.strip_prefix("sid=").map(|v| v.split(';').next().unwrap().to_string()));
        let p = c.get("/projects").await;
        assert_eq!(p.component(), "Projects/Index");
        assert_eq!(p.props()["auth"]["user"]["name"], "Eve");

        let stored: (String, String) = sqlx::query_as("SELECT email, password_hash FROM users WHERE name = 'Eve'")
            .fetch_one(&pool(&ctx)).await.unwrap();
        assert_eq!(stored.0, "eve@example.test");
        assert!(stored.1.starts_with("$argon2"));
        assert!(!stored.1.contains("Password123!"));

        let c2 = Client::new(&server).await;
        let dup = c2.post("/register", json!({"name": "Eve2", "email": "EVE@example.test", "password": "Password123!"})).await;
        assert_eq!(dup.status, 200);
        assert_eq!(dup.component(), "Auth/Register");
        assert!(dup.errors()["email"].as_str().unwrap().contains("既に登録"));
        assert_eq!(count1(&pool(&ctx), "SELECT count(*) FROM users WHERE lower(email) = $1", "eve@example.test").await, 1);
    });
}

#[tokio::test]
#[serial]
async fn register_validates_input_without_writing() {
    app_test!(1, |server, ctx| {
        let c = Client::new(&server).await;
        let cases = [
            (json!({"name": "   ", "email": "a@example.test", "password": "Password123!"}), "name"),
            (json!({"name": "x".repeat(51), "email": "a@example.test", "password": "Password123!"}), "name"),
            (json!({"name": "A", "email": "bad", "password": "Password123!"}), "email"),
            (json!({"name": "A", "email": format!("{}@example.test", "a".repeat(250)), "password": "Password123!"}), "email"),
            (json!({"name": "A", "email": "a@example.test", "password": "short"}), "password"),
            (json!({"name": "A", "email": "a@example.test", "password": "p".repeat(129)}), "password"),
            (json!({}), "name"),
        ];
        for (body, field) in cases {
            let r = c.post("/register", body.clone()).await;
            assert_eq!(r.status, 200, "{body}");
            assert!(r.errors().get(field).is_some(), "{body} -> {}", r.body);
        }
        assert_eq!(count(&pool(&ctx), "SELECT count(*) FROM users").await, 2);
    });
}

#[tokio::test]
#[serial]
async fn login_failure_is_generic_and_logout_invalidates_the_session() {
    app_test!(1, |server, _ctx| {
        let c = Client::new(&server).await;
        let wrong_pw = c.post("/login", json!({"email": "alice@example.test", "password": "nope-nope"})).await;
        let unknown = c.post("/login", json!({"email": "ghost@example.test", "password": "nope-nope"})).await;
        assert_eq!(wrong_pw.status, 200);
        assert_eq!(wrong_pw.errors(), unknown.errors());
        assert!(wrong_pw.set_cookie.iter().all(|c| !c.starts_with("sid=")));

        let mut a = Client::new(&server).await;
        a.login("alice").await;
        assert_eq!(a.get("/projects").await.component(), "Projects/Index");
        let out = a.post("/logout", json!({})).await;
        assert_eq!(out.status, 204);
        assert!(out.set_cookie.iter().any(|c| c.starts_with("sid=;") && c.contains("Max-Age=0")));
        // the old session token is dead server-side, not just cleared in the browser
        let r = a.get("/projects").await;
        assert_eq!(r.status, 303);
    });
}

#[tokio::test]
#[serial]
async fn login_redirects_back_only_to_local_paths() {
    app_test!(1, |server, _ctx| {
        let c = Client::new(&server).await;
        let ok = c.post("/login", json!({"email": "alice@example.test", "password": PASSWORD, "next": "/projects/project-main"})).await;
        assert!(ok.is_redirect_to("/projects/project-main"));
        for evil in ["//evil.example", "https://evil.example/x", "/\\evil"] {
            let r = c.post("/login", json!({"email": "alice@example.test", "password": PASSWORD, "next": evil})).await;
            assert!(r.is_redirect_to("/projects"), "{evil}: {:?}", r.location);
        }
    });
}

#[tokio::test]
#[serial]
async fn creating_a_project_registers_the_creator_as_the_single_owner() {
    app_test!(1, |server, ctx| {
        let c = Client::logged_in(&server, "alice").await;
        let r = c.post("/projects/new", json!({"name": "  Roadmap  ", "description": ""})).await;
        assert_eq!(r.status, 303);
        let loc = r.location.unwrap();
        let id = loc.trim_start_matches("/projects/");
        let row: (String, Option<String>, String) = sqlx::query_as("SELECT name, description, owner_id FROM projects WHERE id = $1")
            .bind(id).fetch_one(&pool(&ctx)).await.unwrap();
        assert_eq!(row.0, "Roadmap");
        assert_eq!(row.1, None);
        assert_eq!(row.2, "alice");
        assert_eq!(count1(&pool(&ctx), "SELECT count(*) FROM project_memberships WHERE project_id = $1 AND role = 'owner' AND user_id = 'alice'", id).await, 1);
        let page = c.get(&loc).await;
        assert_eq!(page.props()["project"]["role"], "owner");
        assert_eq!(page.props()["project"]["owner_name"], "Alice");
        // the database refuses a second owner for the same project
        let dup = sqlx::query("INSERT INTO project_memberships (project_id, user_id, role) VALUES ($1, 'dave', 'owner')")
            .bind(id).execute(&pool(&ctx)).await;
        assert!(dup.is_err());
    });
}

#[tokio::test]
#[serial]
async fn project_validation_counts_unicode_characters_after_trimming() {
    app_test!(1, |server, ctx| {
        let c = Client::logged_in(&server, "alice").await;
        let before = count(&pool(&ctx), "SELECT count(*) FROM projects").await;
        for body in [
            json!({"name": "   "}),
            json!({"name": "あ".repeat(101)}),
            json!({"name": "ok", "description": "い".repeat(1001)}),
        ] {
            let r = c.post("/projects/new", body).await;
            assert_eq!(r.status, 200);
            assert!(!r.errors().as_object().unwrap().is_empty());
        }
        assert_eq!(count(&pool(&ctx), "SELECT count(*) FROM projects").await, before);
        // exactly 100 multi-byte characters (300 bytes) are accepted, even with padding
        let ok = c.post("/projects/new", json!({"name": format!("  {}  ", "あ".repeat(100))})).await;
        assert_eq!(ok.status, 303);
    });
}

#[tokio::test]
#[serial]
async fn only_the_owner_edits_and_deletes_projects_and_children_are_removed() {
    app_test!(1, |server, ctx| {
        let c = Client::logged_in(&server, "alice").await;
        let r = c.post("/projects/project-main/edit", json!({"name": "Renamed", "description": "d"})).await;
        assert!(r.is_redirect_to("/projects/project-main"));
        let name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id='project-main'").fetch_one(&pool(&ctx)).await.unwrap();
        assert_eq!(name, "Renamed");

        let bad = c.post("/projects/project-main/edit", json!({"name": ""})).await;
        assert_eq!(bad.status, 200);
        let name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id='project-main'").fetch_one(&pool(&ctx)).await.unwrap();
        assert_eq!(name, "Renamed");

        let del = c.delete("/projects/project-main").await;
        assert!(del.is_redirect_to("/projects"));
        let p = pool(&ctx);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1", "project-main").await, 0);
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1", "project-main").await, 0);
        assert_eq!(count1(&p, "SELECT count(*) FROM projects WHERE id = $1", "project-main").await, 0);
        // the other project and its data survive
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1", "project-other").await, 1);
    });
}

#[tokio::test]
#[serial]
async fn users_cannot_read_or_change_other_users_projects_and_issues() {
    app_test!(1, |server, ctx| {
        let dave = Client::logged_in(&server, "dave").await;
        let p = pool(&ctx);

        let list = dave.get("/projects").await;
        let names: Vec<_> = list.props()["projects"].as_array().unwrap().iter().map(|p| p["id"].as_str().unwrap().to_string()).collect();
        assert_eq!(names, vec!["project-other"]);

        // foreign and nonexistent objects look exactly the same
        let missing = dave.get("/projects/nope/issues/nope").await;
        assert_eq!(missing.status, 404);
        for path in [
            "/projects/project-main",
            "/projects/project-main/edit",
            "/projects/project-main/issues/new",
            "/projects/project-main/issues/issue-001",
            "/projects/project-main/issues/issue-001/edit",
            "/projects/project-other/issues/issue-001", // right project, foreign issue id
        ] {
            let r = dave.get(path).await;
            assert_eq!(r.status, 404, "{path}");
            assert_eq!(r.component(), "NotFound", "{path}");
            assert!(!r.body.contains("認証画面を作る"), "{path}");
        }

        // writes against foreign objects are refused and change nothing
        assert_eq!(dave.post("/projects/project-main/issues/new", json!({"title": "intrusion"})).await.status, 404);
        assert_eq!(dave.post("/projects/project-main/issues/issue-001/edit", json!({"title": "hacked", "status": "Closed"})).await.status, 404);
        assert_eq!(dave.delete("/projects/project-main/issues/issue-001").await.status, 404);
        assert_eq!(dave.post("/projects/project-main/edit", json!({"name": "hacked"})).await.status, 404);
        assert_eq!(dave.delete("/projects/project-main").await.status, 404);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1", "project-main").await, 2);
        let t: String = sqlx::query_scalar("SELECT title FROM issues WHERE id='issue-001'").fetch_one(&p).await.unwrap();
        assert_eq!(t, "認証画面を作る");
        // an issue id of another project cannot be reached through one's own project
        assert_eq!(dave.delete("/projects/project-other/issues/issue-001").await.status, 404);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE id = $1", "issue-001").await, 1);
    });
}

#[tokio::test]
#[serial]
async fn issue_crud_validation_and_updated_at_rules() {
    app_test!(1, |server, ctx| {
        let c = Client::logged_in(&server, "alice").await;
        let p = pool(&ctx);

        let created = c.post("/projects/project-main/issues/new", json!({"title": "  Hello  ", "description": "  body  ", "status": ""})).await;
        assert_eq!(created.status, 303);
        let loc = created.location.unwrap();
        let iid = loc.rsplit('/').next().unwrap().to_string();
        let row: (String, Option<String>, String, String) = sqlx::query_as("SELECT title, description, status, created_by FROM issues WHERE id=$1")
            .bind(&iid).fetch_one(&p).await.unwrap();
        assert_eq!(row, ("Hello".into(), Some("body".into()), "Open".into(), "alice".into()));

        // invalid input is rejected and nothing is stored
        for body in [
            json!({"title": ""}),
            json!({"title": "   \n\t "}),
            json!({"title": "t".repeat(201)}),
            json!({"title": "ok", "description": "d".repeat(5001)}),
            json!({"title": "ok", "status": "Done"}),
        ] {
            let r = c.post("/projects/project-main/issues/new", body.clone()).await;
            assert_eq!(r.status, 200, "{body}");
            assert!(!r.errors().as_object().unwrap().is_empty());
        }
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1", "project-main").await, 3);
        let edit_bad = c.post(&format!("{loc}/edit"), json!({"title": "", "status": "Closed"})).await;
        assert_eq!(edit_bad.status, 200);
        let st: String = sqlx::query_scalar("SELECT status FROM issues WHERE id=$1").bind(&iid).fetch_one(&p).await.unwrap();
        assert_eq!(st, "Open");

        // updated_at: unchanged on a no-op save, advanced by real changes, status can be reopened
        sqlx::query("UPDATE issues SET updated_at = '2026-01-01T00:00:00Z' WHERE id=$1").bind(&iid).execute(&p).await.unwrap();
        let noop = c.post(&format!("{loc}/edit"), json!({"title": "Hello", "description": "body", "status": "Open"})).await;
        assert_eq!(noop.status, 303);
        let n = count1(&p, "SELECT count(*) FROM issues WHERE id=$1 AND updated_at = '2026-01-01T00:00:00Z'", &iid).await;
        assert_eq!(n, 1);
        for (body, expect) in [
            (json!({"title": "Hello2", "description": "body", "status": "Open"}), "Open"),
            (json!({"title": "Hello2", "description": "body", "status": "Closed"}), "Closed"),
            (json!({"title": "Hello2", "description": "body", "status": "Open"}), "Open"),
            (json!({"title": "Hello2", "description": "", "status": "Open"}), "Open"),
        ] {
            sqlx::query("UPDATE issues SET updated_at = '2026-01-01T00:00:00Z' WHERE id=$1").bind(&iid).execute(&p).await.unwrap();
            let r = c.post(&format!("{loc}/edit"), body).await;
            assert_eq!(r.status, 303);
            let moved = count1(&p, "SELECT count(*) FROM issues WHERE id=$1 AND updated_at > '2026-01-02T00:00:00Z'", &iid).await;
            assert_eq!(moved, 1);
            let st: String = sqlx::query_scalar("SELECT status FROM issues WHERE id=$1").bind(&iid).fetch_one(&p).await.unwrap();
            assert_eq!(st, expect);
        }

        // delete removes the issue
        assert!(c.delete(&loc).await.is_redirect_to("/projects/project-main"));
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE id=$1", &iid).await, 0);
    });
}

#[tokio::test]
#[serial]
async fn jst_formatting_of_timestamps() {
    app_test!(1, |server, ctx| {
        sqlx::query("UPDATE issues SET created_at='2026-03-01T15:30:00Z', updated_at='2026-03-01T15:30:00Z' WHERE id='issue-001'")
            .execute(&pool(&ctx)).await.unwrap();
        let c = Client::logged_in(&server, "alice").await;
        let r = c.get("/projects/project-main/issues/issue-001").await;
        assert_eq!(r.props()["issue"]["created_at"], "2026-03-02 00:30");
        assert_eq!(r.props()["issue"]["updated_at"], "2026-03-02 00:30");
    });
}

#[tokio::test]
#[serial]
async fn issue_list_order_is_updated_at_desc_with_a_stable_tiebreak() {
    app_test!(1, |server, ctx| {
        let p = pool(&ctx);
        sqlx::query("UPDATE issues SET updated_at = '2026-05-05T00:00:00Z' WHERE project_id='project-main'").execute(&p).await.unwrap();
        let c = Client::logged_in(&server, "alice").await;
        let r = c.get("/projects/project-main").await;
        let ids: Vec<_> = r.props()["issues"].as_array().unwrap().iter().map(|i| i["id"].as_str().unwrap().to_string()).collect();
        assert_eq!(ids, vec!["issue-002", "issue-001"]); // same timestamp -> newest insertion first
        let again = c.get("/projects/project-main").await;
        assert_eq!(again.props()["issues"], r.props()["issues"]);
    });
}

#[tokio::test]
#[serial]
async fn unknown_routes_and_server_errors_do_not_leak_details() {
    app_test!(1, |server, _ctx| {
        let c = Client::logged_in(&server, "alice").await;
        let r = c.get("/definitely/not/here").await;
        assert_eq!(r.status, 404);
        assert_eq!(r.component(), "NotFound");
        assert!(!r.body.to_lowercase().contains("panic"));
        // security headers are present
        let raw = server.get("/login").await;
        assert!(raw.headers().get("content-security-policy").is_some());
        assert_eq!(raw.headers().get("x-content-type-options").unwrap(), "nosniff");
    });
}
