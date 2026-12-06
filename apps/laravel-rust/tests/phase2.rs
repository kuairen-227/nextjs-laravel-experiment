use app::models::{Comment, Issue, IssueStatus, Project, ProjectMembership, Role, User};
use laravel::model::create;
use laravel::testing::prelude::*;

async fn user(name: &str) -> laravel::Result<User> {
    create!(User { name, email: format!("{}@example.test", name.to_lowercase()), password: "DemoPass123!" }).await
}

async fn join(project: &Project, user: &User) -> laravel::Result<ProjectMembership> {
    create!(ProjectMembership { project_id: project.id, user_id: user.id, role: Role::Member }).await
}

async fn issue(project: &Project, author: &User, title: &str) -> laravel::Result<Issue> {
    create!(Issue { project_id: project.id, title, status: IssueStatus::Open, created_by_id: author.id }).await
}

#[laravel::test]
async fn only_the_owner_manages_members(app: Application) -> laravel::Result<()> {
    let alice = user("Alice").await?;
    let bob = user("Bob").await?;
    let project = Project::create_owned_by(&alice, "P", None).await?;
    let url = format!("/projects/{}/members", project.id);

    app.post(&url).acting_as(&alice).form([("email", "BOB@example.test")]).await.assert_redirect();
    assert!(project.has_participant(bob.id).await?);

    app.post(&url).acting_as(&alice).form([("email", "bob@example.test")]).await.assert_redirect();
    app.post(&url).acting_as(&alice).form([("email", "nobody@example.test")]).await.assert_redirect();
    assert_eq!(ProjectMembership::query().count().await?, 2);

    app.post(&url).acting_as(&bob).form([("email", "alice@example.test")]).await.assert_not_found();
    app.get(&url).acting_as(&bob).await.assert_not_found();

    let owner = ProjectMembership::first_where(ProjectMembership::user_id.eq(alice.id)).await?.unwrap();
    app.delete(format!("{url}/{}", owner.id)).acting_as(&alice).await.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn removing_a_member_unassigns_but_keeps_their_work(app: Application) -> laravel::Result<()> {
    let alice = user("Alice").await?;
    let bob = user("Bob").await?;
    let project = Project::create_owned_by(&alice, "P", None).await?;
    let membership = join(&project, &bob).await?;
    let mut issue = issue(&project, &bob, "Bob's").await?;
    laravel::model::update!(issue { assignee_id: Some(bob.id) }).await?;
    create!(Comment { issue_id: issue.id, user_id: bob.id, body: "hi" }).await?;

    app.delete(format!("/projects/{}/members/{}", project.id, membership.id))
        .acting_as(&alice)
        .await
        .assert_redirect();

    let issue = Issue::find_or_fail(issue.id).await?;
    assert_eq!(issue.assignee_id, None);
    assert_eq!(issue.created_by_id, bob.id);
    assert_eq!(Comment::query().count().await?, 1);

    Ok(())
}

#[laravel::test]
async fn assignees_must_be_participants_and_comments_do_not_touch_the_issue(app: Application) -> laravel::Result<()> {
    let alice = user("Alice").await?;
    let bob = user("Bob").await?;
    let dave = user("Dave").await?;
    let project = Project::create_owned_by(&alice, "P", None).await?;
    join(&project, &bob).await?;
    let issue = issue(&project, &alice, "T").await?;
    let url = format!("/projects/{}/issues/{}", project.id, issue.id);
    let form = |assignee: String| [("title", "T".to_owned()), ("description", String::new()), ("status", "Open".to_owned()), ("assignee_id", assignee)];

    app.put(&url).acting_as(&alice).form(form(dave.id.to_string())).await.assert_redirect();
    assert_eq!(Issue::find_or_fail(issue.id).await?.assignee_id, None);

    app.put(&url).acting_as(&alice).form(form(bob.id.to_string())).await.assert_redirect();
    let assigned = Issue::find_or_fail(issue.id).await?;
    assert_eq!(assigned.assignee_id, Some(bob.id));

    app.post(format!("{url}/comments")).acting_as(&bob).form([("body", "hello")]).await.assert_redirect();
    app.post(format!("{url}/comments")).acting_as(&dave).form([("body", "no")]).await.assert_not_found();
    assert_eq!(Comment::query().count().await?, 1);
    assert_eq!(Issue::find_or_fail(issue.id).await?.updated_at, assigned.updated_at);

    Ok(())
}

#[laravel::test]
async fn search_is_scoped_to_the_project_and_paginated(app: Application) -> laravel::Result<()> {
    let alice = user("Alice").await?;
    let dave = user("Dave").await?;
    let project = Project::create_owned_by(&alice, "P", None).await?;
    let other = Project::create_owned_by(&dave, "Q", None).await?;
    for n in 0..25 {
        issue(&project, &alice, &format!("認証 {n}")).await?;
    }
    issue(&other, &dave, "認証 other").await?;

    let url = format!("/projects/{}", project.id);

    app.get(&url).acting_as(&alice).await.assert_inertia().component("Projects/Show").equals("issues.total", 25);
    app.get(format!("{url}?q=認証+24&page=1")).acting_as(&alice).await.assert_inertia().equals("issues.total", 1);
    for term in ["%25", "_", "%5C", "NO-MATCH-%5B", "認証+%25"] {
        app.get(format!("{url}?q={term}")).acting_as(&alice).await.assert_inertia().equals("issues.total", 0);
    }
    app.get(format!("{url}?q=zzz")).acting_as(&alice).await.assert_inertia().equals("issues.total", 0);
    app.get(format!("{url}?page=2")).acting_as(&alice).await.assert_inertia().equals("issues.current_page", 2);

    Ok(())
}
