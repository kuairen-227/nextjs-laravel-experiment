mod common;

use common::*;
use issue_tracker::app::App;
use loco_rs::testing::prelude::*;
use serde_json::{json, Value};
use serial_test::serial;
use std::collections::HashSet;

macro_rules! app_test {
    ($phase:expr, |$server:ident, $ctx:ident| $body:block) => {
        request::<App, _, _>(|$server, $ctx| async move {
            load_fixture(&$ctx, $phase).await;
            $body
        })
        .await;
    };
}

fn ids(page: &Value) -> Vec<String> {
    page["issues"].as_array().unwrap().iter().map(|i| i["id"].as_str().unwrap().to_string()).collect()
}

#[tokio::test]
#[serial]
async fn fixture_phase2_has_the_documented_shape() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        assert_eq!(count(&p, "SELECT count(*) FROM users").await, 4);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1", "project-main").await, 25);
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1", "project-main").await, 3);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE assignee_id = $1", "bob").await, 10);
        let bob = Client::logged_in(&server, "bob").await;
        let projects = bob.get("/projects").await.props()["projects"].clone();
        assert_eq!(projects.as_array().unwrap().len(), 2);
    });
}

#[tokio::test]
#[serial]
async fn only_the_owner_manages_members_and_input_is_validated() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;

        // unregistered, malformed and duplicate addresses are refused
        for (email, needle) in [
            ("ghost@example.test", "登録されていません"),
            ("BOB@example.test", "既に"),
            ("nonsense", "形式"),
            ("   ", "入力"),
        ] {
            let r = alice.post("/projects/project-main/members", json!({"email": email})).await;
            assert_eq!(r.status, 200, "{email}");
            assert!(r.errors()["email"].as_str().unwrap().contains(needle), "{email}: {}", r.body);
        }
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1", "project-main").await, 3);

        // owner adds Dave (case-insensitive e-mail match)
        let ok = alice.post("/projects/project-main/members", json!({"email": " DAVE@Example.test "})).await;
        assert!(ok.is_redirect_to("/projects/project-main/members"), "{}", ok.body);
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1 AND role = 'member'", "project-main").await, 3);

        // a plain member cannot manage members, edit or delete the project
        let bob = Client::logged_in(&server, "bob").await;
        assert_eq!(bob.get("/projects/project-main/members").await.status, 200); // read-only list
        assert_eq!(bob.get("/projects/project-main/members").await.props()["can_manage"], false);
        assert_eq!(bob.post("/projects/project-main/members", json!({"email": "ghost@example.test"})).await.status, 403);
        assert_eq!(bob.post("/projects/project-main/members", json!({"email": "dave@example.test"})).await.status, 403);
        assert_eq!(bob.delete("/projects/project-main/members/charlie").await.status, 403);
        assert_eq!(bob.get("/projects/project-main/edit").await.status, 403);
        assert_eq!(bob.post("/projects/project-main/edit", json!({"name": "hijack"})).await.status, 403);
        assert_eq!(bob.delete("/projects/project-main").await.status, 403);
        let name: String = sqlx::query_scalar("SELECT name FROM projects WHERE id='project-main'").fetch_one(&p).await.unwrap();
        assert_eq!(name, "Issue Tracker開発");
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1", "project-main").await, 4);

        // the owner can never be removed as a "member"
        let r = alice.delete("/projects/project-main/members/alice").await;
        assert_eq!(r.status, 200);
        assert!(r.errors().get("member").is_some());
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1 AND role = 'owner'", "project-main").await, 1);
        // removing someone who is not a member is rejected too
        assert!(alice.delete("/projects/project-main/members/nobody").await.errors().get("member").is_some());
    });
}

#[tokio::test]
#[serial]
async fn non_members_see_nothing_of_a_project() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let dave = Client::logged_in(&server, "dave").await;
        for path in [
            "/projects/project-main",
            "/projects/project-main?q=%E8%AA%8D%E8%A8%BC",
            "/projects/project-main?page=2",
            "/projects/project-main/members",
            "/projects/project-main/issues/issue-001",
        ] {
            let r = dave.get(path).await;
            assert_eq!(r.status, 404, "{path}");
            assert!(!r.body.contains("認証フロー"), "{path}");
        }
        assert_eq!(dave.post("/projects/project-main/issues/issue-001", json!({"body": "hi"})).await.status, 404);
        assert_eq!(dave.post("/projects/project-main/members", json!({"email": "dave@example.test"})).await.status, 404);
        assert_eq!(dave.delete("/projects/project-main/members/bob").await.status, 404);
        assert_eq!(count(&p, "SELECT count(*) FROM comments").await, 0);
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1", "project-main").await, 3);
        // Dave cannot read comments of an issue by guessing ids across projects either
        let own = dave.get("/projects/project-other/issues/issue-001").await;
        assert_eq!(own.status, 404);
    });
}

#[tokio::test]
#[serial]
async fn assignee_must_be_a_current_participant() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let bob = Client::logged_in(&server, "bob").await;
        let base = "/projects/project-main/issues";

        // create with an outsider as assignee -> rejected, nothing stored
        let before = count(&p, "SELECT count(*) FROM issues").await;
        let r = bob.post(&format!("{base}/new"), json!({"title": "x", "assignee_id": "dave"})).await;
        assert_eq!(r.status, 200);
        assert!(r.errors().get("assignee_id").is_some());
        assert_eq!(count(&p, "SELECT count(*) FROM issues").await, before);

        // update with an outsider -> rejected, unchanged
        let r = bob.post(&format!("{base}/issue-005/edit"), json!({"title": "サンプルIssue 005", "assignee_id": "dave"})).await;
        assert!(r.errors().get("assignee_id").is_some());
        let a: Option<String> = sqlx::query_scalar("SELECT assignee_id FROM issues WHERE id='issue-005'").fetch_one(&p).await.unwrap();
        assert_eq!(a, None);

        // participants (incl. owner) and "unassigned" work
        for (who, expect) in [("alice", Some("alice")), ("charlie", Some("charlie")), ("", None)] {
            let r = bob.post(&format!("{base}/issue-005/edit"), json!({"title": "サンプルIssue 005", "assignee_id": who})).await;
            assert_eq!(r.status, 303, "{who}: {}", r.body);
            let a: Option<String> = sqlx::query_scalar("SELECT assignee_id FROM issues WHERE id='issue-005'").fetch_one(&p).await.unwrap();
            assert_eq!(a.as_deref(), expect);
        }
        // a non-existing user id is not a participant either
        let r = bob.post(&format!("{base}/issue-005/edit"), json!({"title": "t", "assignee_id": "no-such-user"})).await;
        assert!(r.errors().get("assignee_id").is_some());
    });
}

#[tokio::test]
#[serial]
async fn removing_a_member_keeps_their_work_and_unassigns_their_issues() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let bob = Client::logged_in(&server, "bob").await;
        assert_eq!(bob.post("/projects/project-main/issues/issue-002", json!({"body": "Bobのコメント"})).await.status, 303);
        let alice = Client::logged_in(&server, "alice").await;
        sqlx::query("UPDATE issues SET updated_at = '2026-02-02T00:00:00Z' WHERE project_id='project-main'").execute(&p).await.unwrap();

        let r = alice.delete("/projects/project-main/members/bob").await;
        assert!(r.is_redirect_to("/projects/project-main/members"));

        // membership gone, owner/other member untouched
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1 AND user_id = 'bob'", "project-main").await, 0);
        assert_eq!(count1(&p, "SELECT count(*) FROM project_memberships WHERE project_id = $1", "project-main").await, 2);
        // Bob's assigned issues are unassigned (and counted as changed); nothing else was touched
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE assignee_id = 'bob'").await, 0);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1 AND assignee_id IS NULL", "project-main").await, 5 + 10);
        assert_eq!(count1(&p, "SELECT count(*) FROM issues WHERE project_id = $1 AND updated_at > '2026-02-03T00:00:00Z'", "project-main").await, 10);
        // his issues and comments remain, shown as "元メンバー"
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE created_by = 'bob'").await, 17);
        assert_eq!(count(&p, "SELECT count(*) FROM comments WHERE author_id = 'bob'").await, 1);
        let page = alice.get("/projects/project-main/issues/issue-002").await;
        assert_eq!(page.props()["issue"]["author_name"], Value::Null);
        assert_eq!(page.props()["comments"][0]["author_name"], Value::Null);
        assert_eq!(page.props()["comments"][0]["body"], "Bobのコメント");
        assert_eq!(alice.get("/projects/project-main/issues/issue-003").await.props()["issue"]["author_name"], "Charlie");
        // Bob has no access any more and keeps access to the other project
        assert_eq!(bob.get("/projects/project-main").await.status, 404);
        assert_eq!(bob.post("/projects/project-main/issues/issue-002", json!({"body": "x"})).await.status, 404);
        assert_eq!(bob.get("/projects/project-team-work").await.status, 200);
    });
}

#[tokio::test]
#[serial]
async fn comments_are_validated_scoped_and_do_not_touch_updated_at() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let bob = Client::logged_in(&server, "bob").await;
        let before: String = sqlx::query_scalar("SELECT updated_at::text FROM issues WHERE id='issue-002'").fetch_one(&p).await.unwrap();

        for body in [json!({}), json!({"body": ""}), json!({"body": " \n\t "}), json!({"body": "あ".repeat(2001)})] {
            let r = bob.post("/projects/project-main/issues/issue-002", body.clone()).await;
            assert_eq!(r.status, 200, "{body}");
            assert_eq!(r.component(), "Issues/Show");
            assert!(r.errors().get("body").is_some());
        }
        assert_eq!(count(&p, "SELECT count(*) FROM comments").await, 0);

        let ok = bob.post("/projects/project-main/issues/issue-002", json!({"body": format!("  {}  ", "あ".repeat(2000))})).await;
        assert!(ok.is_redirect_to("/projects/project-main/issues/issue-002"), "{}", ok.body);
        let (author, body): (String, String) = sqlx::query_as("SELECT author_id, body FROM comments").fetch_one(&p).await.unwrap();
        assert_eq!(author, "bob");
        assert_eq!(body.chars().count(), 2000);
        let after: String = sqlx::query_scalar("SELECT updated_at::text FROM issues WHERE id='issue-002'").fetch_one(&p).await.unwrap();
        assert_eq!(before, after);

        // other members see it, in posting order
        let charlie = Client::logged_in(&server, "charlie").await;
        charlie.post("/projects/project-main/issues/issue-002", json!({"body": "second"})).await;
        let page = charlie.get("/projects/project-main/issues/issue-002").await;
        let authors: Vec<_> = page.props()["comments"].as_array().unwrap().iter().map(|c| c["author_name"].as_str().unwrap().to_string()).collect();
        assert_eq!(authors, vec!["Bob", "Charlie"]);

        // a comment cannot be attached through another project's URL
        let dave = Client::logged_in(&server, "dave").await;
        assert_eq!(dave.post("/projects/project-other/issues/issue-002", json!({"body": "x"})).await.status, 404);
        assert_eq!(count(&p, "SELECT count(*) FROM comments").await, 2);
    });
}

#[tokio::test]
#[serial]
async fn deleting_issues_and_projects_removes_comments() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        alice.post("/projects/project-main/issues/issue-001", json!({"body": "a"})).await;
        alice.post("/projects/project-main/issues/issue-002", json!({"body": "b"})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM comments").await, 2);
        alice.delete("/projects/project-main/issues/issue-001").await;
        assert_eq!(count(&p, "SELECT count(*) FROM comments").await, 1);
        alice.delete("/projects/project-main").await;
        assert_eq!(count(&p, "SELECT count(*) FROM comments").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE project_id = 'project-main'").await, 0);
    });
}

#[tokio::test]
#[serial]
async fn search_is_and_case_insensitive_literal_and_project_scoped() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let q = |s: &str| format!("/projects/project-main?q={}", url::form_urlencoded::byte_serialize(s.as_bytes()).collect::<String>());

        // title/description, never other projects (other-001 also contains 認証フロー)
        let mut got = ids(&alice.get(&q("認証フロー")).await.props());
        got.sort();
        assert_eq!(got, vec!["issue-001", "issue-002"]);
        assert_eq!(ids(&alice.get(&q("セッション")).await.props()), vec!["issue-001"]); // description only
        // AND across words, any case
        assert_eq!(ids(&alice.get(&q("ISSUE 003")).await.props()), vec!["issue-003"]);
        assert_eq!(ids(&alice.get(&q("  issue   003  ")).await.props()), vec!["issue-003"]);
        assert!(ids(&alice.get(&q("認証 存在しない")).await.props()).is_empty());
        // comments are not searched
        alice.post("/projects/project-main/issues/issue-010", json!({"body": "ユニークなコメント語"})).await;
        assert!(ids(&alice.get(&q("ユニークなコメント語")).await.props()).is_empty());

        // symbols are literal characters
        sqlx::query("INSERT INTO issues (id, project_id, title, description, created_by) VALUES ('pct','project-main','100% done','a_b\\c','alice'),('plain','project-main','100 percent','aXb/c','alice')")
            .execute(&p).await.unwrap();
        assert_eq!(ids(&alice.get(&q("%")).await.props()), vec!["pct"]);
        assert_eq!(ids(&alice.get(&q("100%")).await.props()), vec!["pct"]);
        assert_eq!(ids(&alice.get(&q("a_b")).await.props()), vec!["pct"]);
        assert_eq!(ids(&alice.get(&q("\\")).await.props()), vec!["pct"]);
        assert_eq!(ids(&alice.get(&q("'; DROP TABLE issues; --")).await.props()), Vec::<String>::new());
        assert_eq!(count(&p, "SELECT count(*) FROM issues").await, 28);

        // empty search term -> no filtering
        let all = alice.get(&q("   ")).await.props();
        assert_eq!(all["pagination"]["total"], 27);
        assert_eq!(all["q"], "");
    });
}

#[tokio::test]
#[serial]
async fn pagination_is_20_per_page_stable_and_keeps_every_row_exactly_once() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let first = alice.get("/projects/project-main").await.props();
        assert_eq!(first["pagination"], json!({"page": 1, "per_page": 20, "total": 25, "total_pages": 2}));
        assert_eq!(ids(&first).len(), 20);
        assert_eq!(ids(&first)[0], "issue-025"); // newest update first
        let second = alice.get("/projects/project-main?page=2").await.props();
        assert_eq!(ids(&second), vec!["issue-005", "issue-004", "issue-003", "issue-002", "issue-001"]);

        // identical updated_at everywhere: order must still be total and stable
        sqlx::query("UPDATE issues SET updated_at = '2026-06-06T00:00:00Z' WHERE project_id='project-main'").execute(&p).await.unwrap();
        let mut seen = HashSet::new();
        let mut order = vec![];
        for page in 1..=2 {
            let pg = alice.get(&format!("/projects/project-main?page={page}")).await.props();
            for id in ids(&pg) {
                assert!(seen.insert(id.clone()), "duplicate {id}");
                order.push(id);
            }
        }
        assert_eq!(seen.len(), 25);
        let again: Vec<_> = {
            let mut v = vec![];
            for page in 1..=2 {
                v.extend(ids(&alice.get(&format!("/projects/project-main?page={page}")).await.props()));
            }
            v
        };
        assert_eq!(order, again);

        // out-of-range / garbage page numbers are clamped, never an error
        assert_eq!(alice.get("/projects/project-main?page=99").await.props()["pagination"]["page"], 2);
        assert_eq!(alice.get("/projects/project-main?page=0").await.props()["pagination"]["page"], 1);
        assert_eq!(alice.get("/projects/project-main?page=-3").await.props()["pagination"]["page"], 1);
        assert_eq!(alice.get("/projects/project-main?page=abc").await.props()["pagination"]["page"], 1);

        // search keeps its own pagination: "サンプル" = issue-003..025 = 23 rows
        let s1 = alice.get("/projects/project-main?q=%E3%82%B5%E3%83%B3%E3%83%97%E3%83%AB").await.props();
        assert_eq!(s1["pagination"]["total"], 23);
        assert_eq!(ids(&s1).len(), 20);
        let s2 = alice.get("/projects/project-main?q=%E3%82%B5%E3%83%B3%E3%83%97%E3%83%AB&page=2").await.props();
        assert_eq!(ids(&s2).len(), 3);
        assert_eq!(s2["q"], "サンプル");
        // a search with no hits: zero rows, one (empty) page
        let none = alice.get("/projects/project-main?q=zzzzzz").await.props();
        assert_eq!(none["pagination"]["total"], 0);
        assert_eq!(none["pagination"]["total_pages"], 1);
    });
}

#[tokio::test]
#[serial]
async fn updating_the_assignee_counts_as_an_issue_update() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        sqlx::query("UPDATE issues SET updated_at = '2026-01-01T00:00:00Z' WHERE id='issue-005'").execute(&p).await.unwrap();
        let r = alice.post("/projects/project-main/issues/issue-005/edit", json!({"title": "サンプルIssue 005", "description": "比較用データ 005", "status": "Open", "assignee_id": "alice"})).await;
        assert_eq!(r.status, 303);
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE id='issue-005' AND updated_at > '2026-01-02T00:00:00Z'").await, 1);
        // saving the very same values again does not move it
        sqlx::query("UPDATE issues SET updated_at = '2026-01-01T00:00:00Z' WHERE id='issue-005'").execute(&p).await.unwrap();
        alice.post("/projects/project-main/issues/issue-005/edit", json!({"title": "サンプルIssue 005", "description": "比較用データ 005", "status": "Open", "assignee_id": "alice"})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE id='issue-005' AND updated_at = '2026-01-01T00:00:00Z'").await, 1);
    });
}
