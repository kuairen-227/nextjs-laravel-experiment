-- Phase 2: 担当者・コメント
ALTER TABLE issues ADD COLUMN assignee_id text REFERENCES users (id);
CREATE INDEX issues_assignee_idx ON issues (assignee_id);

CREATE TABLE comments (
    id         text PRIMARY KEY,
    issue_id   text NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    author_id  text NOT NULL REFERENCES users (id),
    body       text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_issue_idx ON comments (issue_id, created_at, id);
