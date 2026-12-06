package migrations

import "goravel/app/facades"

type M20260103000001Phase3LabelsHistoryNotifications struct{}

func (r *M20260103000001Phase3LabelsHistoryNotifications) Signature() string {
	return "20260103000001_phase3_labels_history_notifications"
}

// Up adds labels, status history and notifications (Phase 3). Existing issues get no backfilled history.
func (r *M20260103000001Phase3LabelsHistoryNotifications) Up() error {
	return facades.Schema().Sql(`
CREATE TABLE labels (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX labels_project_name_uq ON labels (project_id, lower(name));

CREATE TABLE issue_labels (
  issue_id text NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  label_id text NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (issue_id, label_id)
);
CREATE INDEX issue_labels_label_idx ON issue_labels (label_id);

CREATE TABLE issue_status_histories (
  id text PRIMARY KEY,
  seq bigserial NOT NULL,
  issue_id text NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  from_status text NOT NULL CHECK (from_status IN ('Open','Closed')),
  to_status text NOT NULL CHECK (to_status IN ('Open','Closed')),
  changed_by_id text NOT NULL REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_status_histories_issue_idx ON issue_status_histories (issue_id, seq DESC);

CREATE TABLE notifications (
  id text PRIMARY KEY,
  seq bigserial NOT NULL,
  recipient_id text NOT NULL REFERENCES users(id),
  kind text NOT NULL DEFAULT 'comment',
  issue_id text NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  comment_id text NULL REFERENCES comments(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz NULL
);
CREATE INDEX notifications_recipient_idx ON notifications (recipient_id, seq DESC);
`)
}

func (r *M20260103000001Phase3LabelsHistoryNotifications) Down() error {
	return facades.Schema().Sql(`DROP TABLE IF EXISTS notifications, issue_status_histories, issue_labels, labels CASCADE;`)
}
