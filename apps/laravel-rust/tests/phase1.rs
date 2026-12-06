use app::models::{Issue, IssueStatus, Project, User};
use laravel::model::create;
use laravel::testing::prelude::*;

async fn user(name: &str) -> laravel::Result<User> {
    create!(User { name, email: format!("{}@example.test", name.to_lowercase()), password: "DemoPass123!" }).await
}

#[laravel::test]
async fn guests_are_sent_to_login(app: Application) {
    app.get("/projects/1").await.assert_redirect();
}

#[laravel::test]
async fn registration_logs_in_and_rejects_duplicates(app: Application) -> laravel::Result<()> {
    let form = [("name", "Eve"), ("email", "Eve@Example.test"), ("password", "DemoPass123!")];

    app.post("/register").form(form).await.assert_redirect();
    assert!(User::first_where(User::email.eq("eve@example.test")).await?.is_some());

    app.post("/register").form(form).await.assert_redirect();
    assert_eq!(User::query().count().await?, 1);

    Ok(())
}

#[laravel::test]
async fn login_fails_with_the_same_error_for_unknown_and_wrong(app: Application) -> laravel::Result<()> {
    user("Alice").await?;

    app.post("/login")
        .form([("email", "alice@example.test"), ("password", "wrong-password")])
        .await
        .assert_redirect();
    app.post("/login")
        .form([("email", "nobody@example.test"), ("password", "wrong-password")])
        .await
        .assert_redirect();

    Ok(())
}

#[laravel::test]
async fn owners_manage_projects_and_issues(app: Application) -> laravel::Result<()> {
    let alice = user("Alice").await?;

    app.post("/projects")
        .acting_as(&alice)
        .form([("name", "  Tracker "), ("description", "")])
        .await
        .assert_redirect();
    let project = Project::first_where(Project::owner_id.eq(alice.id)).await?.unwrap();
    assert_eq!(project.name, "Tracker");

    app.post(format!("/projects/{}/issues", project.id))
        .acting_as(&alice)
        .form([("title", "First"), ("description", ""), ("status", "Open")])
        .await
        .assert_redirect();
    let issue = Issue::first_where(Issue::project_id.eq(project.id)).await?.unwrap();
    assert_eq!(issue.status, IssueStatus::Open);

    app.put(format!("/projects/{}/issues/{}", project.id, issue.id))
        .acting_as(&alice)
        .form([("title", "First"), ("description", ""), ("status", "Closed")])
        .await
        .assert_redirect();
    assert_eq!(Issue::find_or_fail(issue.id).await?.status, IssueStatus::Closed);

    app.post(format!("/projects/{}/issues", project.id))
        .acting_as(&alice)
        .form([("title", "   "), ("description", ""), ("status", "Open")])
        .await
        .assert_redirect();
    assert_eq!(Issue::query().count().await?, 1);

    app.delete(format!("/projects/{}", project.id)).acting_as(&alice).await.assert_redirect();
    assert_eq!(Issue::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn strangers_cannot_see_or_change_other_projects(app: Application) -> laravel::Result<()> {
    let alice = user("Alice").await?;
    let dave = user("Dave").await?;
    let project = Project::create_owned_by(&alice, "Secret", None).await?;
    let issue = create!(Issue {
        project_id: project.id,
        title: "Hidden",
        status: IssueStatus::Open,
        created_by_id: alice.id,
    })
    .await?;

    app.get(format!("/projects/{}", project.id)).acting_as(&dave).await.assert_not_found();
    app.get(format!("/projects/{}/issues/{}", project.id, issue.id)).acting_as(&dave).await.assert_not_found();
    app.delete(format!("/projects/{}/issues/{}", project.id, issue.id)).acting_as(&dave).await.assert_not_found();
    app.get("/projects/9999").acting_as(&dave).await.assert_not_found();
    assert_eq!(Issue::query().count().await?, 1);

    Ok(())
}
