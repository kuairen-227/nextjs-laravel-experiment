use laravel::model::{BelongsTo, HasMany, create, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::{Issue, User};

#[model]
pub struct Project {
    pub id: u64,
    pub name: String,
    pub description: Option<String>,
    pub owner_id: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub owner: BelongsTo<User>,
    #[has_many]
    pub issues: HasMany<Issue>,
    #[has_many]
    pub memberships: HasMany<ProjectMembership>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Owner,
    Member,
}

#[model]
pub struct ProjectMembership {
    pub id: u64,
    pub project_id: u64,
    pub user_id: u64,
    pub role: Role,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub project: BelongsTo<Project>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}

impl Project {
    /// Creates a project together with its owner membership.
    pub async fn create_owned_by(
        owner: &User,
        name: &str,
        description: Option<&str>,
    ) -> laravel::Result<Project> {
        let project = create!(Project {
            name,
            description,
            owner_id: owner.id,
        })
        .await?;

        create!(ProjectMembership {
            project_id: project.id,
            user_id: owner.id,
            role: Role::Owner,
        })
        .await?;

        Ok(project)
    }

    /// Finds a project the user participates in; anything else is a plain "not found".
    pub async fn find_for(user: &User, id: u64) -> laravel::Result<Project> {
        let project = Project::query()
            .with(Project::owner)
            .filter(Project::id.eq(id))
            .first()
            .await?
            .or_abort(404)?;

        laravel::abort_unless(project.has_participant(user.id).await?, 404)?;

        Ok(project)
    }

    /// Finds a project the user owns; participants who are not the owner get "not found" too.
    pub async fn find_owned_by(user: &User, id: u64) -> laravel::Result<Project> {
        let project = Project::find_for(user, id).await?;

        laravel::abort_unless(project.owner_id == user.id, 404)?;

        Ok(project)
    }

    pub async fn has_participant(&self, user_id: u64) -> laravel::Result<bool> {
        ProjectMembership::query()
            .filter(ProjectMembership::project_id.eq(self.id))
            .filter(ProjectMembership::user_id.eq(user_id))
            .exists()
            .await
    }

    pub async fn participant_ids(&self) -> laravel::Result<Vec<u64>> {
        ProjectMembership::query()
            .filter(ProjectMembership::project_id.eq(self.id))
            .pluck(ProjectMembership::user_id)
            .await
    }

    pub fn role_of(&self, user: &User) -> Role {
        if self.owner_id == user.id { Role::Owner } else { Role::Member }
    }
}
