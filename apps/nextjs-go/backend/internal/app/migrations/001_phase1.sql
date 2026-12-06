CREATE TABLE users (
    id            text PRIMARY KEY,
    name          text NOT NULL,
    email         text NOT NULL,
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE projects (
    id          text PRIMARY KEY,
    name        text NOT NULL,
    description text NOT NULL DEFAULT '',
    owner_id    text NOT NULL REFERENCES users(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE project_memberships (
    project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id    text NOT NULL REFERENCES users(id),
    role       text NOT NULL CHECK (role IN ('Owner', 'Member')),
    joined_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, user_id)
);
-- プロジェクトごとにオーナーは1人
CREATE UNIQUE INDEX project_memberships_one_owner ON project_memberships (project_id) WHERE role = 'Owner';
CREATE INDEX project_memberships_user_idx ON project_memberships (user_id);

CREATE TABLE issues (
    id          text PRIMARY KEY,
    project_id  text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title       text NOT NULL,
    description text NOT NULL DEFAULT '',
    status      text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
    created_by  text NOT NULL REFERENCES users(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issues_project_updated_idx ON issues (project_id, updated_at DESC, id DESC);
