-- Phase 3: ラベル、状態履歴、通知
-- 複合外部キーで「IssueとLabelは同一Projectに属する」をDBでも保証する。
ALTER TABLE issues ADD CONSTRAINT issues_id_project_key UNIQUE (id, project_id);

CREATE TABLE labels (
    id         text PRIMARY KEY,
    project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name       text NOT NULL,
    color      text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT labels_id_project_key UNIQUE (id, project_id)
);
CREATE UNIQUE INDEX labels_project_name_key ON labels (project_id, lower(name));

CREATE TABLE issue_labels (
    issue_id   text NOT NULL,
    label_id   text NOT NULL,
    project_id text NOT NULL,
    PRIMARY KEY (issue_id, label_id),
    FOREIGN KEY (issue_id, project_id) REFERENCES issues (id, project_id) ON DELETE CASCADE,
    FOREIGN KEY (label_id, project_id) REFERENCES labels (id, project_id) ON DELETE CASCADE
);
CREATE INDEX issue_labels_label_idx ON issue_labels (label_id);

CREATE TABLE issue_status_history (
    id          text PRIMARY KEY,
    issue_id    text NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    from_status text NOT NULL CHECK (from_status IN ('Open', 'Closed')),
    to_status   text NOT NULL CHECK (to_status IN ('Open', 'Closed')),
    changed_by  text NOT NULL REFERENCES users(id),
    changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_status_history_issue_idx ON issue_status_history (issue_id, changed_at DESC, id DESC);

CREATE TABLE notifications (
    id           text PRIMARY KEY,
    recipient_id text NOT NULL REFERENCES users(id),
    kind         text NOT NULL CHECK (kind IN ('comment')),
    issue_id     text NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
    comment_id   text NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    read_at      timestamptz
);
CREATE INDEX notifications_recipient_idx ON notifications (recipient_id, created_at DESC, id DESC);
