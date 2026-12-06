use std::collections::HashMap;
use std::path::PathBuf;

use laravel::console::{Console, command};
use laravel::model::create;
use serde::Deserialize;

use crate::models::{Issue, IssueStatus, Project, ProjectMembership, Role, User};
use crate::support::password;

#[derive(Deserialize)]
struct Fixture {
    users: Vec<FixtureUser>,
    projects: Vec<FixtureProject>,
}

#[derive(Deserialize)]
struct FixtureUser {
    id: String,
    name: String,
    email: String,
    password: String,
}

#[derive(Deserialize)]
struct FixtureProject {
    name: String,
    description: Option<String>,
    owner: String,
    members: Vec<String>,
    issues: Vec<FixtureIssue>,
}

#[derive(Deserialize)]
struct FixtureIssue {
    title: String,
    description: Option<String>,
    status: IssueStatus,
    #[serde(rename = "createdBy")]
    created_by: Option<String>,
    assignee: Option<String>,
}

/// Load the shared comparison fixture for a phase into an empty database.
#[command("fixture:load")]
pub async fn load(
    /// The phase whose fixture to load (1-3; phase 3 starts from the phase 2 data).
    phase: u8,
    /// The shared seed-data.json file.
    #[arg(long, default_value = "../../docs/spec/seed-data.json")]
    file: PathBuf,
    console: &mut Console,
) -> laravel::Result<()> {
    let key = format!("phase{}", phase.min(2));
    let document: serde_json::Value = serde_json::from_slice(&tokio::fs::read(&file).await?)?;
    let fixture: Fixture = serde_json::from_value(document[&key].clone())?;

    let mut users = HashMap::new();

    for fixture_user in &fixture.users {
        let user = create!(User {
            name: &fixture_user.name,
            email: &fixture_user.email,
            password: &password::for_bcrypt(&fixture_user.password),
        })
        .await?;

        users.insert(fixture_user.id.clone(), user);
    }

    for fixture_project in &fixture.projects {
        let owner = &users[&fixture_project.owner];
        let project =
            Project::create_owned_by(owner, &fixture_project.name, fixture_project.description.as_deref()).await?;

        for member in fixture_project.members.iter().filter(|member| **member != fixture_project.owner) {
            create!(ProjectMembership { project_id: project.id, user_id: users[member].id, role: Role::Member }).await?;
        }

        for fixture_issue in &fixture_project.issues {
            let author = fixture_issue.created_by.as_ref().unwrap_or(&fixture_project.owner);

            create!(Issue {
                project_id: project.id,
                title: &fixture_issue.title,
                description: fixture_issue.description.as_deref(),
                status: fixture_issue.status,
                created_by_id: users[author].id,
                assignee_id: fixture_issue.assignee.as_ref().map(|assignee| users[assignee].id),
            })
            .await?;
        }
    }

    console.success(format!("Loaded the {key} fixture."));

    Ok(())
}
