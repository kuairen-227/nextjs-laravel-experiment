use laravel::inertia::{self, Page, props};
use laravel::db;
use laravel::model::{create, update};
use laravel::prelude::*;

use laravel::validation::invalid;

use crate::http::resources::{CommentView, IssueView, LabelView, Paged, ProjectView, StatusChangeView, UserRef};
use crate::models::{Comment, Issue, IssueStatus, IssueStatusChange, Label, Project, ProjectMembership, User};

#[laravel::input(fills = Issue)]
#[validate(authenticated)]
pub struct IssueForm {
    #[validate(
        required.message("タイトルを入力してください"),
        max_length(200).message("タイトルは200文字以内で入力してください")
    )]
    title: String,
    #[validate(max_length(5000).message("説明は5000文字以内で入力してください"))]
    description: Option<String>,
    status: IssueStatus,
    assignee_id: Option<u64>,
}

#[laravel::query]
#[derive(serde::Serialize)]
pub struct IssueFilters {
    pub q: Option<String>,
    pub status: Option<IssueStatus>,
    pub assignee: Option<u64>,
    #[default]
    pub unassigned: bool,
    pub label: Option<u64>,
}

const PER_PAGE: u64 = 20;

pub async fn list(project: &Project, filters: &IssueFilters) -> laravel::Result<Paged<IssueView>> {
    let mut query = Issue::query()
        .filter(Issue::project_id.eq(project.id))
        .with((Issue::created_by, Issue::assignee, Issue::labels))
        .order_by(Issue::updated_at.desc())
        .order_by(Issue::id.desc());

    for term in filters.q.as_deref().unwrap_or_default().split_whitespace() {
        query = query.filter(Issue::title.contains(term) | Issue::description.contains(term));
    }

    if let Some(status) = filters.status {
        query = query.filter(Issue::status.eq(status));
    }

    if let Some(assignee) = filters.assignee {
        query = query.filter(Issue::assignee_id.eq(assignee));
    }

    if filters.unassigned {
        query = query.filter(Issue::assignee_id.is_null());
    }

    if let Some(label) = filters.label {
        query = query.has_where(Issue::labels, Label::id.eq(label));
    }

    let page = query.paginate(PER_PAGE).await?;

    Ok(Paged {
        current_page: page.current_page() as u32,
        last_page: page.last_page() as u32,
        total: page.total(),
        items: page.items().iter().map(|issue| IssueView::new(issue, &[])).collect(),
    })
}

pub async fn create(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;

    let members = members(&project).await?;

    Ok(inertia::render(
        "Issues/Form",
        props! { project => ProjectView::new(&project, project.role_of(&user)), members },
    ))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Params(project_id): Params<u64>,
    Valid(form): Valid<IssueForm>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    ensure_assignable(&project, form.assignee_id).await?;

    let issue = create!(Issue { project_id: project.id, created_by_id: user.id, ..form }).await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}

pub async fn show(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = find_with_author(&project, issue_id).await?;
    let participants = project.participant_ids().await?;
    let comments = Comment::query()
        .filter(Comment::issue_id.eq(issue.id))
        .with(Comment::user)
        .order_by(Comment::created_at)
        .order_by(Comment::id)
        .get()
        .await?;
    let comments: Vec<CommentView> = comments.iter().map(|comment| CommentView::new(comment, &participants)).collect();
    let status_changes: Vec<StatusChangeView> = IssueStatusChange::query()
        .filter(IssueStatusChange::issue_id.eq(issue.id))
        .with(IssueStatusChange::changed_by)
        .order_by(IssueStatusChange::id.desc())
        .get()
        .await?
        .iter()
        .map(StatusChangeView::new)
        .collect();
    let labels = project_labels(&project).await?;

    Ok(inertia::render(
        "Issues/Show",
        props! {
            project => ProjectView::new(&project, project.role_of(&user)),
            issue => IssueView::new(&issue, &participants),
            comments,
            status_changes,
            labels,
        },
    ))
}

pub async fn edit(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
) -> laravel::Result<Page> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = find_with_author(&project, issue_id).await?;
    let participants = project.participant_ids().await?;
    let members = members(&project).await?;

    Ok(inertia::render(
        "Issues/Form",
        props! {
            project => ProjectView::new(&project, project.role_of(&user)),
            issue => IssueView::new(&issue, &participants),
            members,
        },
    ))
}

pub async fn update(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
    Valid(form): Valid<IssueForm>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let mut issue = Issue::find_in(&project, issue_id).await?;
    ensure_assignable(&project, form.assignee_id).await?;

    let previous = issue.status;
    let next = form.status;

    db::transaction(async |_| {
        update!(issue { ..form }).await?;

        if previous != next {
            create!(IssueStatusChange {
                issue_id: issue.id,
                from_status: previous,
                to_status: next,
                changed_by_id: user.id,
            })
            .await?;
        }

        Ok(())
    })
    .await?;

    Ok(Redirect::to(format!("/projects/{}/issues/{}", project.id, issue.id)))
}

pub async fn destroy(
    Authenticated(user): Authenticated<User>,
    Params((project_id, issue_id)): Params<(u64, u64)>,
) -> laravel::Result<Redirect> {
    let project = Project::find_for(&user, project_id).await?;
    let issue = Issue::find_in(&project, issue_id).await?;

    issue.delete().await?;

    Ok(Redirect::to(format!("/projects/{}", project.id)))
}

async fn find_with_author(project: &Project, id: u64) -> laravel::Result<Issue> {
    Issue::query()
        .with((Issue::created_by, Issue::assignee, Issue::labels))
        .filter(Issue::id.eq(id) & Issue::project_id.eq(project.id))
        .first()
        .await?
        .or_abort(404)
}

async fn members(project: &Project) -> laravel::Result<Vec<UserRef>> {
    let memberships = ProjectMembership::query()
        .filter(ProjectMembership::project_id.eq(project.id))
        .with(ProjectMembership::user)
        .order_by(ProjectMembership::id)
        .get()
        .await?;

    Ok(memberships.iter().map(|membership| UserRef::from(&*membership.user)).collect())
}

async fn ensure_assignable(project: &Project, assignee_id: Option<u64>) -> laravel::Result<()> {
    if let Some(id) = assignee_id
        && !project.has_participant(id).await?
    {
        invalid!(assignee_id => "担当者にはプロジェクトの参加者を選択してください");
    }

    Ok(())
}

pub async fn project_labels(project: &Project) -> laravel::Result<Vec<LabelView>> {
    let labels = Label::query()
        .filter(Label::project_id.eq(project.id))
        .order_by(Label::name)
        .order_by(Label::id)
        .get()
        .await?;

    Ok(labels.iter().map(LabelView::from).collect())
}

pub async fn project_members(project: &Project) -> laravel::Result<Vec<UserRef>> {
    members(project).await
}
