package migrations

import "goravel/app/facades"

type M20260101000001CreateCoreTables struct{}

func (r *M20260101000001CreateCoreTables) Signature() string {
	return "20260101000001_create_core_tables"
}

// Up creates the Phase 1 tables: users, projects, project_memberships, issues.
func (r *M20260101000001CreateCoreTables) Up() error {
	return facades.Schema().Sql(`
CREATE TABLE users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

CREATE TABLE projects (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  owner_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE project_memberships (
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('Owner','Member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
CREATE UNIQUE INDEX project_one_owner_uq ON project_memberships (project_id) WHERE role = 'Owner';
CREATE INDEX project_memberships_user_idx ON project_memberships (user_id);

CREATE TABLE issues (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('Open','Closed')),
  created_by_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issues_project_updated_idx ON issues (project_id, updated_at DESC, id DESC);
`)
}

func (r *M20260101000001CreateCoreTables) Down() error {
	return facades.Schema().Sql(`DROP TABLE IF EXISTS issues, project_memberships, projects, users CASCADE;`)
}
