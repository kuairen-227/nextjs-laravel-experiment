mod common;

use common::*;
use issue_tracker::app::App;
use loco_rs::testing::prelude::*;
use serde_json::{json, Value};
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

fn ids(page: &Value) -> Vec<String> {
    page["issues"].as_array().unwrap().iter().map(|i| i["id"].as_str().unwrap().to_string()).collect()
}

async fn label(c: &Client<'_>, pid: &str, name: &str, color: &str) -> Resp {
    c.post(&format!("/projects/{pid}/labels"), json!({"name": name, "color": color})).await
}

async fn label_id(pool: &sqlx::PgPool, pid: &str, name: &str) -> String {
    sqlx::query_scalar("SELECT id FROM labels WHERE project_id = $1 AND name = $2")
        .bind(pid)
        .bind(name)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[tokio::test]
#[serial]
async fn phase3_adds_no_retroactive_history_or_notifications() {
    app_test!(2, |_server, ctx| {
        let p = pool(&ctx);
        assert_eq!(count(&p, "SELECT count(*) FROM issue_status_history").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM notifications").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM labels").await, 0);
        // Closed issues of the fixture have no history entries
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE status = 'Closed'").await, 6);
    });
}

#[tokio::test]
#[serial]
async fn labels_are_created_per_project_with_unique_names_and_a_fixed_palette() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let bob = Client::logged_in(&server, "bob").await;

        let ok = label(&alice, "project-main", "  バグ  ", "#d73a4a").await;
        assert!(ok.is_redirect_to("/projects/project-main/labels"), "{}", ok.body);
        let (name, color): (String, Option<String>) = sqlx::query_as("SELECT name, color FROM labels").fetch_one(&p).await.unwrap();
        assert_eq!((name.as_str(), color.as_deref()), ("バグ", Some("#d73a4a")));
        // no colour is allowed
        assert_eq!(label(&bob, "project-main", "文書", "").await.status, 303); // any participant may manage labels

        // duplicates (case-insensitive, trimmed) are rejected, also by the database
        for dup in ["バグ", "  バグ", "Feature", "FEATURE", "feature"] {
            let r = label(&alice, "project-main", dup, "").await;
            if dup.eq_ignore_ascii_case("feature") && dup == "Feature" {
                assert_eq!(r.status, 303);
            } else if dup.to_lowercase() == "feature" {
                assert_eq!(r.status, 200, "{dup}");
                assert!(r.errors()["name"].as_str().unwrap().contains("既に"));
            } else {
                assert_eq!(r.status, 200, "{dup}");
            }
        }
        assert_eq!(count(&p, "SELECT count(*) FROM labels WHERE project_id = 'project-main'").await, 3);
        let direct = sqlx::query("INSERT INTO labels (id, project_id, name) VALUES ('x','project-main','bUG')").execute(&p).await;
        assert!(direct.is_ok()); // different text ("bUG" vs "バグ")
        let direct = sqlx::query("INSERT INTO labels (id, project_id, name) VALUES ('y','project-main','FEATURE')").execute(&p).await;
        assert!(direct.is_err(), "unique index lower(name) must reject");

        // same name is fine in another project of the same user
        assert_eq!(label(&alice, "project-team-work", "バグ", "#1d76db").await.status, 303);

        // validation: empty, whitespace, > 50 chars, colour outside the palette
        let before = count(&p, "SELECT count(*) FROM labels").await;
        for (n, c, field) in [("", "", "name"), ("   ", "", "name"), (&"あ".repeat(51), "", "name"), ("ok-name", "#ff0000", "color"), ("ok-name", "red", "color")] {
            let r = label(&alice, "project-main", n, c).await;
            assert_eq!(r.status, 200, "{n:?}/{c}");
            assert!(r.errors().get(field).is_some(), "{n:?}/{c}: {}", r.body);
        }
        assert_eq!(count(&p, "SELECT count(*) FROM labels").await, before);
        assert_eq!(label(&alice, "project-main", &"あ".repeat(50), "#6a737d").await.status, 303);
    });
}

#[tokio::test]
#[serial]
async fn labels_are_invisible_to_non_participants() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        label(&alice, "project-main", "内部", "#d73a4a").await;
        let lid = label_id(&p, "project-main", "内部").await;
        let dave = Client::logged_in(&server, "dave").await;
        assert_eq!(dave.get("/projects/project-main/labels").await.status, 404);
        assert_eq!(label(&dave, "project-main", "x", "").await.status, 404);
        assert_eq!(dave.delete(&format!("/projects/project-main/labels/{lid}")).await.status, 404);
        // a label id reached through the wrong project in the path is "not found" as well
        assert_eq!(alice.delete(&format!("/projects/project-team-work/labels/{lid}")).await.status, 404);
        assert_eq!(count(&p, "SELECT count(*) FROM labels").await, 1);
        // Dave's own project page does not show Alice's labels
        let page = dave.get("/projects/project-other").await.props();
        assert_eq!(page["labels"], json!([]));
    });
}

#[tokio::test]
#[serial]
async fn attaching_labels_is_project_scoped_idempotent_and_does_not_touch_updated_at() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        label(&alice, "project-main", "バグ", "#d73a4a").await;
        label(&alice, "project-main", "機能", "#1d76db").await;
        label(&alice, "project-team-work", "他所のラベル", "#0e8a16").await;
        let (bug, feat) = (label_id(&p, "project-main", "バグ").await, label_id(&p, "project-main", "機能").await);
        let foreign = label_id(&p, "project-team-work", "他所のラベル").await;
        sqlx::query("UPDATE issues SET updated_at = '2026-01-01T00:00:00Z' WHERE id='issue-001'").execute(&p).await.unwrap();
        let edit = |labels: Vec<&str>| json!({"title": "認証フローのログイン画面を作る", "description": "認証フローとセッションを実装する", "status": "Open", "assignee_id": "bob", "label_ids": labels});

        // a label of another project can neither be attached nor reached
        let r = alice.post("/projects/project-main/issues/issue-001/edit", edit(vec![&foreign])).await;
        assert_eq!(r.status, 200);
        assert!(r.errors().get("label_ids").is_some());
        let r = alice.post("/projects/project-main/issues/new", json!({"title": "x", "label_ids": [foreign.clone()]})).await;
        assert!(r.errors().get("label_ids").is_some());
        assert!(alice.post("/projects/project-main/issues/issue-001/edit", edit(vec!["no-such-label"])).await.errors().get("label_ids").is_some());
        assert_eq!(count(&p, "SELECT count(*) FROM issue_labels").await, 0);
        // even a direct database write cannot cross projects
        let cross = sqlx::query("INSERT INTO issue_labels (issue_id, label_id, project_id) VALUES ('issue-001', $1, 'project-main')").bind(&foreign).execute(&p).await;
        assert!(cross.is_err());

        // attach two, then one, then none (and repeating is harmless)
        for (sel, n) in [(vec![&bug, &feat], 2), (vec![&bug, &bug], 1), (vec![&bug], 1), (vec![], 0)] {
            let r = alice.post("/projects/project-main/issues/issue-001/edit", edit(sel.iter().map(|s| s.as_str()).collect())).await;
            assert_eq!(r.status, 303, "{}", r.body);
            assert_eq!(count1(&p, "SELECT count(*) FROM issue_labels WHERE issue_id = $1", "issue-001").await, n);
        }
        // label-only changes leave updated_at and the status history alone
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE id='issue-001' AND updated_at = '2026-01-01T00:00:00Z'").await, 1);
        assert_eq!(count(&p, "SELECT count(*) FROM issue_status_history").await, 0);

        // creation with labels, shown on detail and in the list
        let r = alice.post("/projects/project-main/issues/new", json!({"title": "with labels", "label_ids": [bug.clone(), feat.clone()]})).await;
        let loc = r.location.unwrap();
        let detail = alice.get(&loc).await.props();
        let names: Vec<_> = detail["issue"]["labels"].as_array().unwrap().iter().map(|l| l["name"].as_str().unwrap()).collect();
        assert_eq!(names, vec!["バグ", "機能"]);
        assert_eq!(detail["issue"]["labels"][0]["color_hex"], "#d73a4a");
        let list = alice.get("/projects/project-main").await.props();
        assert_eq!(list["issues"][0]["labels"].as_array().unwrap().len(), 2);

        // deleting a label detaches it everywhere; the issues stay
        let del = alice.delete(&format!("/projects/project-main/labels/{bug}")).await;
        assert!(del.is_redirect_to("/projects/project-main/labels"));
        assert_eq!(count(&p, "SELECT count(*) FROM issue_labels").await, 1);
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE title = 'with labels'").await, 1);
        // deleting an issue removes its label links but not the label
        alice.delete(&loc).await;
        assert_eq!(count(&p, "SELECT count(*) FROM issue_labels").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM labels WHERE project_id = 'project-main'").await, 1);
        // deleting the project removes its labels
        alice.delete("/projects/project-main").await;
        assert_eq!(count(&p, "SELECT count(*) FROM labels WHERE project_id = 'project-main'").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM labels").await, 1);
    });
}

#[tokio::test]
#[serial]
async fn status_changes_are_recorded_with_actor_and_time_newest_first() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let bob = Client::logged_in(&server, "bob").await;
        let url = "/projects/project-main/issues/issue-001/edit";
        let body = |status: &str, title: &str| json!({"title": title, "description": "認証フローとセッションを実装する", "status": status, "assignee_id": "bob"});

        assert_eq!(alice.get("/projects/project-main/issues/issue-001").await.props()["history"], json!([]));
        // same status -> no history, even when another field changes
        alice.post(url, body("Open", "認証フローのログイン画面を作る")).await;
        alice.post(url, body("Open", "改題")).await;
        assert_eq!(count(&p, "SELECT count(*) FROM issue_status_history").await, 0);

        alice.post(url, body("Closed", "改題")).await;
        bob.post(url, body("Open", "改題")).await;
        alice.post(url, body("Closed", "改題")).await;
        // a failed (invalid) update records nothing
        alice.post(url, json!({"title": "", "status": "Open"})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM issue_status_history").await, 3);

        let h = alice.get("/projects/project-main/issues/issue-001").await.props()["history"].clone();
        let h = h.as_array().unwrap();
        let pairs: Vec<_> = h.iter().map(|e| format!("{}>{}:{}", e["from_status"].as_str().unwrap(), e["to_status"].as_str().unwrap(), e["changed_by_name"].as_str().unwrap())).collect();
        assert_eq!(pairs, vec!["Open>Closed:Alice", "Closed>Open:Bob", "Open>Closed:Alice"]); // newest first
        assert!(h[0]["changed_at"].as_str().unwrap().len() == 16);
        // the issue and its history agree
        let st: String = sqlx::query_scalar("SELECT status FROM issues WHERE id='issue-001'").fetch_one(&p).await.unwrap();
        assert_eq!(st, "Closed");

        // creating an issue (even as Closed) is not a status "change"
        alice.post("/projects/project-main/issues/new", json!({"title": "c", "status": "Closed"})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM issue_status_history").await, 3);

        // after Bob leaves, his change is shown as "元メンバー"; history survives
        alice.delete("/projects/project-main/members/bob").await;
        let h = alice.get("/projects/project-main/issues/issue-001").await.props()["history"].clone();
        assert_eq!(h[1]["changed_by_name"], Value::Null);
        assert_eq!(h.as_array().unwrap().len(), 3);

        // deleting the issue removes the history
        alice.delete("/projects/project-main/issues/issue-001").await;
        assert_eq!(count(&p, "SELECT count(*) FROM issue_status_history").await, 0);
    });
}

#[tokio::test]
#[serial]
async fn comments_notify_the_assignee_exactly_once_and_never_for_self_or_unassigned() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let bob = Client::logged_in(&server, "bob").await;
        let charlie = Client::logged_in(&server, "charlie").await;
        let cnt = |who: &str| {
            let p = p.clone();
            let who = who.to_string();
            async move { count1(&p, "SELECT count(*) FROM notifications WHERE recipient_id = $1", &who).await }
        };

        // issue-001 is assigned to Bob
        alice.post("/projects/project-main/issues/issue-001", json!({"body": "from Alice"})).await;
        assert_eq!(cnt("bob").await, 1);
        charlie.post("/projects/project-main/issues/issue-001", json!({"body": "from Charlie"})).await;
        assert_eq!(cnt("bob").await, 2); // one per comment
        bob.post("/projects/project-main/issues/issue-001", json!({"body": "my own comment"})).await;
        assert_eq!(cnt("bob").await, 2); // self-comment: nothing
        // issue-005 has no assignee
        alice.post("/projects/project-main/issues/issue-005", json!({"body": "nobody to tell"})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM notifications").await, 2);
        // invalid comment: nothing
        alice.post("/projects/project-main/issues/issue-001", json!({"body": "  "})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM notifications").await, 2);
        // nobody else is notified
        assert_eq!(cnt("alice").await + cnt("charlie").await + cnt("dave").await, 0);

        // reassigning does not rewrite old notifications, and new comments go to the new assignee
        alice.post("/projects/project-main/issues/issue-001/edit", json!({"title": "認証フローのログイン画面を作る", "description": "認証フローとセッションを実装する", "status": "Open", "assignee_id": "charlie"})).await;
        assert_eq!(cnt("bob").await, 2);
        alice.post("/projects/project-main/issues/issue-001", json!({"body": "after reassignment"})).await;
        assert_eq!((cnt("bob").await, cnt("charlie").await), (2, 1));
        // the notification points at the comment that caused it
        let (actor, body): (String, String) = sqlx::query_as(
            "SELECT n.actor_id, c.body FROM notifications n JOIN comments c ON c.id = n.comment_id WHERE n.recipient_id = 'charlie'",
        ).fetch_one(&p).await.unwrap();
        assert_eq!((actor.as_str(), body.as_str()), ("alice", "after reassignment"));

        // deleting the issue removes its notifications; the project removes the rest
        alice.delete("/projects/project-main/issues/issue-001").await;
        assert_eq!(count(&p, "SELECT count(*) FROM notifications").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM comments WHERE issue_id = 'issue-001'").await, 0);
        let _ = bob;
    });
}

#[tokio::test]
#[serial]
async fn notifications_are_private_openable_and_marked_read() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let bob = Client::logged_in(&server, "bob").await;
        let charlie = Client::logged_in(&server, "charlie").await;
        let dave = Client::logged_in(&server, "dave").await;
        alice.post("/projects/project-main/issues/issue-001", json!({"body": "ping 1"})).await;
        alice.post("/projects/project-main/issues/issue-003", json!({"body": "ping 2"})).await; // also Bob's
        alice.post("/projects/project-main/issues/issue-002", json!({"body": "for Charlie"})).await;

        let list = bob.get("/notifications").await;
        assert_eq!(list.component(), "Notifications/Index");
        let items = list.props()["notifications"].clone();
        let items = items.as_array().unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0]["issue_id"], "issue-003"); // newest first
        assert_eq!(items[0]["read"], false);
        assert_eq!(items[0]["actor_name"], "Alice");
        assert_eq!(items[1]["issue_title"], "認証フローのログイン画面を作る");
        let first = items[0]["id"].as_str().unwrap().to_string();
        let second = items[1]["id"].as_str().unwrap().to_string();

        // others see only their own, and cannot open / read someone else's
        assert_eq!(charlie.get("/notifications").await.props()["notifications"].as_array().unwrap().len(), 1);
        assert_eq!(dave.get("/notifications").await.props()["notifications"], json!([]));
        assert!(!charlie.get("/notifications").await.body.contains("ping"));
        for who in [&charlie, &dave, &alice] {
            assert_eq!(who.post(&format!("/notifications/{first}/open"), json!({})).await.status, 404);
            assert_eq!(who.post(&format!("/notifications/{first}/read"), json!({})).await.status, 404);
        }
        assert_eq!(count(&p, "SELECT count(*) FROM notifications WHERE read_at IS NOT NULL").await, 0);
        assert_eq!(bob.post("/notifications/does-not-exist/open", json!({})).await.status, 404);

        // opening goes to the issue and marks it read (once)
        let open = bob.post(&format!("/notifications/{first}/open"), json!({})).await;
        assert!(open.is_redirect_to("/projects/project-main/issues/issue-003"), "{:?}", open.location);
        let t1: String = sqlx::query_scalar("SELECT read_at::text FROM notifications WHERE id = $1").bind(&first).fetch_one(&p).await.unwrap();
        bob.post(&format!("/notifications/{first}/open"), json!({})).await;
        let t2: String = sqlx::query_scalar("SELECT read_at::text FROM notifications WHERE id = $1").bind(&first).fetch_one(&p).await.unwrap();
        assert_eq!(t1, t2);
        // "mark as read" works without navigating
        let r = bob.post(&format!("/notifications/{second}/read"), json!({})).await;
        assert!(r.is_redirect_to("/notifications"));
        let list = bob.get("/notifications").await.props()["notifications"].clone();
        assert!(list.as_array().unwrap().iter().all(|n| n["read"] == true));
        assert_eq!(count(&p, "SELECT count(*) FROM notifications WHERE read_at IS NULL AND recipient_id = 'charlie'").await, 1);

        // unauthenticated access is refused
        let anon = Client::new(&server).await;
        assert_eq!(anon.get("/notifications").await.status, 303);
        assert_eq!(anon.post(&format!("/notifications/{first}/open"), json!({})).await.status, 303);
    });
}

#[tokio::test]
#[serial]
async fn a_removed_member_keeps_only_a_detail_free_notification_history() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let bob = Client::logged_in(&server, "bob").await;
        alice.post("/projects/project-main/issues/issue-001", json!({"body": "secret comment"})).await;
        alice.delete("/projects/project-main/members/bob").await;
        // the row is retained for Bob ...
        assert_eq!(count1(&p, "SELECT count(*) FROM notifications WHERE recipient_id = $1", "bob").await, 1);
        let list = bob.get("/notifications").await;
        let n = &list.props()["notifications"][0];
        assert_eq!(n["accessible"], false);
        // ... but nothing about the project, issue or commenter is disclosed any more
        for leaked in ["認証フローのログイン画面を作る", "Issue Tracker開発", "Alice", "secret comment"] {
            assert!(!list.body.contains(leaked), "leaked {leaked}");
        }
        assert_eq!(n["issue_title"], Value::Null);
        // opening it marks it read and does not lead into the project
        let id = n["id"].as_str().unwrap();
        let open = bob.post(&format!("/notifications/{id}/open"), json!({})).await;
        assert!(open.is_redirect_to("/notifications"));
        assert_eq!(bob.get("/projects/project-main/issues/issue-001").await.status, 404);
    });
}

#[tokio::test]
#[serial]
async fn composite_search_ands_every_condition_and_supports_unassigned() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        label(&alice, "project-main", "バグ", "#d73a4a").await;
        label(&alice, "project-team-work", "他所", "#d73a4a").await;
        let bug = label_id(&p, "project-main", "バグ").await;
        let foreign = label_id(&p, "project-team-work", "他所").await;
        // バグ on 001 (Bob, Open), 002 (Charlie, Open), 004 (Charlie, Closed), 020 (nobody, Closed)
        for i in ["issue-001", "issue-002", "issue-004", "issue-020"] {
            sqlx::query("INSERT INTO issue_labels (issue_id, label_id, project_id) VALUES ($1,$2,'project-main')").bind(i).bind(&bug).execute(&p).await.unwrap();
        }
        let search = |qs: String| {
            let alice = &alice;
            async move {
                let page = alice.get(&format!("/projects/project-main?{qs}")).await;
                assert_eq!(page.status, 200, "{qs}");
                let mut v = ids(&page.props());
                v.sort();
                (v, page.props())
            }
        };
        let (v, _) = search("status=Closed".into()).await;
        assert_eq!(v, ["issue-004", "issue-008", "issue-012", "issue-016", "issue-020", "issue-024"]);
        assert_eq!(search("assignee=bob".into()).await.0.len(), 10);
        assert_eq!(search("assignee=bob&status=Closed".into()).await.0, Vec::<String>::new());
        assert_eq!(search("assignee=charlie&status=Closed".into()).await.0.len(), 5);
        let (v, props) = search("unassigned=1".into()).await;
        assert_eq!(v, ["issue-005", "issue-010", "issue-015", "issue-020", "issue-025"]);
        assert_eq!(props["filters"]["unassigned"], true);
        assert_eq!(search("unassigned=1&status=Closed".into()).await.0, ["issue-020"]);
        assert_eq!(search("unassigned=1&status=Open".into()).await.0.len(), 4);
        // "unassigned" wins over an assignee given at the same time
        assert_eq!(search("unassigned=1&assignee=bob".into()).await.0.len(), 5);
        assert_eq!(search(format!("label={bug}")).await.0, ["issue-001", "issue-002", "issue-004", "issue-020"]);
        assert_eq!(search(format!("label={bug}&assignee=charlie")).await.0, ["issue-002", "issue-004"]);
        assert_eq!(search(format!("label={bug}&assignee=charlie&status=Closed")).await.0, ["issue-004"]);
        assert_eq!(search(format!("label={bug}&unassigned=1")).await.0, ["issue-020"]);
        assert_eq!(search(format!("label={bug}&q=%E8%AA%8D%E8%A8%BC%E3%83%95%E3%83%AD%E3%83%BC")).await.0, ["issue-001", "issue-002"]);
        assert_eq!(search(format!("label={bug}&q=%E3%82%B5%E3%83%B3%E3%83%97%E3%83%AB&status=Open")).await.0, Vec::<String>::new());
        // a label of another project matches nothing (and leaks nothing)
        assert_eq!(search(format!("label={foreign}")).await.0, Vec::<String>::new());
        assert_eq!(search("label=%27%20OR%201%3D1%20--".into()).await.0, Vec::<String>::new());
        // unknown / empty values are ignored, never an error
        assert_eq!(search("status=Done".into()).await.0.len(), 20);
        assert_eq!(search("status=&assignee=&label=&unassigned=".into()).await.1["pagination"]["total"], 25);
        // an assignee who is not in the project simply matches nothing
        assert_eq!(search("assignee=dave".into()).await.0, Vec::<String>::new());

        // the filters survive paging
        for i in 0..30 {
            sqlx::query("INSERT INTO issues (id, project_id, title, created_by, assignee_id) VALUES ($1,'project-main',$2,'alice','bob')")
                .bind(format!("extra-{i}")).bind(format!("extra {i}")).execute(&p).await.unwrap();
        }
        let first = alice.get("/projects/project-main?assignee=bob&status=Open").await.props();
        assert_eq!(first["pagination"], json!({"page": 1, "per_page": 20, "total": 40, "total_pages": 2}));
        let second = alice.get("/projects/project-main?assignee=bob&status=Open&page=2").await.props();
        assert_eq!(ids(&second).len(), 20);
        let mut all: Vec<_> = ids(&first);
        all.extend(ids(&second));
        all.sort();
        all.dedup();
        assert_eq!(all.len(), 40);

        // non-participants get nothing, whatever they filter by
        let dave = Client::logged_in(&server, "dave").await;
        assert_eq!(dave.get(&format!("/projects/project-main?label={bug}&unassigned=1")).await.status, 404);
    });
}

#[tokio::test]
#[serial]
async fn earlier_phase_behaviour_still_holds_after_the_extension() {
    app_test!(2, |server, ctx| {
        let p = pool(&ctx);
        let alice = Client::logged_in(&server, "alice").await;
        let bob = Client::logged_in(&server, "bob").await;
        // owner-only management, project boundary, comment without updated_at change
        assert_eq!(bob.post("/projects/project-main/edit", json!({"name": "x"})).await.status, 403);
        let dave = Client::logged_in(&server, "dave").await;
        assert_eq!(dave.get("/projects/project-main/issues/issue-001").await.status, 404);
        sqlx::query("UPDATE issues SET updated_at = '2026-01-01T00:00:00Z' WHERE id='issue-001'").execute(&p).await.unwrap();
        bob.post("/projects/project-main/issues/issue-001", json!({"body": "hi"})).await;
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE id='issue-001' AND updated_at = '2026-01-01T00:00:00Z'").await, 1);
        // paging and ordering
        let page = alice.get("/projects/project-main").await.props();
        assert_eq!(page["pagination"]["total"], 25);
        assert_eq!(ids(&page)[0], "issue-025");
        // member removal still unassigns and keeps authors
        alice.delete("/projects/project-main/members/charlie").await;
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE assignee_id = 'charlie'").await, 0);
        assert_eq!(count(&p, "SELECT count(*) FROM issues WHERE created_by = 'charlie'").await, 8);
    });
}
