//! Phase 3: labels, status history and notifications. Additive only: no
//! existing table is rewritten and no history is generated retroactively.
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared(
                r#"
-- composite keys let issue_labels prove "issue and label share one project" in the database
ALTER TABLE issues ADD CONSTRAINT issues_id_project_key UNIQUE (id, project_id);

CREATE TABLE labels (
    id         TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    color      TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT labels_id_project_key UNIQUE (id, project_id)
);
CREATE UNIQUE INDEX labels_project_name_key ON labels (project_id, lower(name));

CREATE TABLE issue_labels (
    issue_id   TEXT NOT NULL,
    label_id   TEXT NOT NULL,
    project_id TEXT NOT NULL,
    PRIMARY KEY (issue_id, label_id),
    FOREIGN KEY (issue_id, project_id) REFERENCES issues (id, project_id) ON DELETE CASCADE,
    FOREIGN KEY (label_id, project_id) REFERENCES labels (id, project_id) ON DELETE CASCADE
);
CREATE INDEX issue_labels_label_idx ON issue_labels (label_id);

CREATE TABLE issue_status_history (
    id          TEXT PRIMARY KEY,
    seq         BIGSERIAL NOT NULL,
    issue_id    TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    from_status TEXT NOT NULL CHECK (from_status IN ('Open', 'Closed')),
    to_status   TEXT NOT NULL CHECK (to_status IN ('Open', 'Closed')),
    changed_by  TEXT NOT NULL REFERENCES users(id),
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (from_status <> to_status)
);
CREATE INDEX issue_status_history_issue_idx ON issue_status_history (issue_id, changed_at DESC, seq DESC);

CREATE TABLE notifications (
    id           TEXT PRIMARY KEY,
    seq          BIGSERIAL NOT NULL,
    recipient_id TEXT NOT NULL REFERENCES users(id),
    kind         TEXT NOT NULL DEFAULT 'comment',
    project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    issue_id     TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    comment_id   TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    actor_id     TEXT NOT NULL REFERENCES users(id),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at      TIMESTAMPTZ
);
CREATE INDEX notifications_recipient_idx ON notifications (recipient_id, created_at DESC, seq DESC);
"#,
            )
            .await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared(
                "DROP TABLE IF EXISTS notifications, issue_status_history, issue_labels, labels CASCADE;
                 ALTER TABLE issues DROP CONSTRAINT IF EXISTS issues_id_project_key;",
            )
            .await?;
        Ok(())
    }
}
