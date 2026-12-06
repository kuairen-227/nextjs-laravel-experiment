use app::models::{Comment, Issue, IssueStatus, IssueStatusChange, Label, Notification, Project, ProjectMembership, Role, User};
use laravel::model::{create, update};
use laravel::testing::prelude::*;

async fn user(name: &str) -> laravel::Result<User> {
    create!(User { name, email: format!("{}@example.test", name.to_lowercase()), password: "DemoPass123!" }).await
}

struct World {
    alice: User,
    bob: User,
    project: Project,
    issue: Issue,
}

async fn world() -> laravel::Result<World> {
    let alice = user("Alice").await?;
    let bob = user("Bob").await?;
    let project = Project::create_owned_by(&alice, "P", None).await?;
    create!(ProjectMembership { project_id: project.id, user_id: bob.id, role: Role::Member }).await?;
    let mut issue = create!(Issue {
        project_id: project.id,
        title: "Auth flow",
        status: IssueStatus::Open,
        created_by_id: alice.id,
    })
    .await?;
    update!(issue { assignee_id: Some(bob.id) }).await?;

    Ok(World { alice, bob, project, issue })
}

#[laravel::test]
async fn labels_are_unique_per_project_and_attach_to_issues(app: Application) -> laravel::Result<()> {
    let World { alice, project, issue, .. } = world().await?;
    let url = format!("/projects/{}/labels", project.id);

    app.post(&url).acting_as(&alice).form([("name", "Bug"), ("color", "#d73a4a")]).await.assert_redirect();
    app.post(&url).acting_as(&alice).form([("name", "bug"), ("color", "#d73a4a")]).await.assert_redirect();
    app.post(&url).acting_as(&alice).form([("name", "Odd"), ("color", "#000000")]).await.assert_redirect();
    assert_eq!(Label::query().count().await?, 1);

    let label = Label::query().first().await?.unwrap();
    let issue_url = format!("/projects/{}/issues/{}/labels", project.id, issue.id);
    app.put(&issue_url).acting_as(&alice).form([("label_ids[]", label.id.to_string())]).await.assert_redirect();
    assert_eq!(issue.labels().count().await?, 1);

    app.delete(format!("{url}/{}", label.id)).acting_as(&alice).await.assert_redirect();
    assert_eq!(issue.labels().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn labels_of_other_projects_cannot_be_attached(app: Application) -> laravel::Result<()> {
    let World { alice, project, issue, .. } = world().await?;
    let dave = user("Dave").await?;
    let other = Project::create_owned_by(&dave, "Q", None).await?;
    let foreign = create!(Label { project_id: other.id, name: "x", color: "#d73a4a" }).await?;

    app.put(format!("/projects/{}/issues/{}/labels", project.id, issue.id))
        .acting_as(&alice)
        .form([("label_ids[]", foreign.id.to_string())])
        .await
        .assert_redirect();
    assert_eq!(issue.labels().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn status_changes_are_recorded_once_per_change(app: Application) -> laravel::Result<()> {
    let World { alice, project, issue, .. } = world().await?;
    let url = format!("/projects/{}/issues/{}", project.id, issue.id);
    let form = |status: &str| [("title", "Auth flow"), ("description", ""), ("status", status), ("assignee_id", "")].map(|(k, v)| (k.to_owned(), v.to_owned()));

    app.put(&url).acting_as(&alice).form(form("Open")).await.assert_redirect();
    assert_eq!(IssueStatusChange::query().count().await?, 0);

    app.put(&url).acting_as(&alice).form(form("Closed")).await.assert_redirect();
    app.put(&url).acting_as(&alice).form(form("Open")).await.assert_redirect();

    app.get(&url)
        .acting_as(&alice)
        .await
        .assert_inertia()
        .has_count("status_changes", 2)
        .equals("status_changes.0.to", "Open");

    Ok(())
}

#[laravel::test]
async fn comments_notify_the_assignee_only(app: Application) -> laravel::Result<()> {
    let World { alice, bob, project, issue } = world().await?;
    let url = format!("/projects/{}/issues/{}/comments", project.id, issue.id);

    app.post(&url).acting_as(&bob).form([("body", "self")]).await.assert_redirect();
    assert_eq!(Notification::query().count().await?, 0);

    app.post(&url).acting_as(&alice).form([("body", "hello")]).await.assert_redirect();
    let notification = Notification::query().first().await?.unwrap();
    assert_eq!(notification.user_id, bob.id);
    assert!(notification.read_at.is_none());
    assert_eq!(Comment::query().count().await?, 2);

    app.get("/notifications").acting_as(&alice).await.assert_inertia().has_count("notifications", 0);
    app.get(format!("/notifications/{}", notification.id)).acting_as(&alice).await.assert_not_found();

    app.get(format!("/notifications/{}", notification.id)).acting_as(&bob).await.assert_redirect();
    assert!(Notification::find_or_fail(notification.id).await?.read_at.is_some());

    Ok(())
}

#[laravel::test]
async fn filters_combine_with_and_and_find_unassigned(app: Application) -> laravel::Result<()> {
    let World { alice, bob, project, issue } = world().await?;
    let mut closed = create!(Issue {
        project_id: project.id,
        title: "Auth docs",
        status: IssueStatus::Closed,
        created_by_id: alice.id,
    })
    .await?;
    update!(closed { assignee_id: Some(bob.id) }).await?;
    let label = create!(Label { project_id: project.id, name: "Bug", color: "#d73a4a" }).await?;
    issue.labels().attach(&label).await?;
    create!(Issue { project_id: project.id, title: "Nobody", status: IssueStatus::Open, created_by_id: alice.id }).await?;

    let base = format!("/projects/{}", project.id);
    let total = async |query: String| -> u64 {
        let page = app.get(format!("{base}?{query}")).acting_as(&alice).await;
        let mut count = 0;
        page.assert_inertia().satisfies("issues.total", |total: u64| {
            count = total;
            true
        });
        count
    };

    assert_eq!(total(format!("assignee={}", bob.id)).await, 2);
    assert_eq!(total(format!("assignee={}&status=Open", bob.id)).await, 1);
    assert_eq!(total("unassigned=1".to_owned()).await, 1);
    assert_eq!(total(format!("label={}&q=auth&status=Open", label.id)).await, 1);
    assert_eq!(total(format!("label={}&status=Closed", label.id)).await, 0);

    Ok(())
}
