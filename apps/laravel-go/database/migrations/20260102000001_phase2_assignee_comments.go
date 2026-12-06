package migrations

import "goravel/app/facades"

type M20260102000001Phase2AssigneeComments struct{}

func (r *M20260102000001Phase2AssigneeComments) Signature() string {
	return "20260102000001_phase2_assignee_comments"
}

// Up adds issue assignees and comments (Phase 2).
func (r *M20260102000001Phase2AssigneeComments) Up() error {
	return facades.Schema().Sql(`
ALTER TABLE issues ADD COLUMN assignee_id text NULL REFERENCES users(id);
CREATE INDEX issues_assignee_idx ON issues (assignee_id);

CREATE TABLE comments (
  id text PRIMARY KEY,
  issue_id text NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_issue_idx ON comments (issue_id, created_at, id);
`)
}

func (r *M20260102000001Phase2AssigneeComments) Down() error {
	return facades.Schema().Sql(`DROP TABLE IF EXISTS comments; ALTER TABLE issues DROP COLUMN IF EXISTS assignee_id;`)
}
