// Package models defines the row structs scanned from PostgreSQL (sqlx `db` tags).
package models

import "time"

const (
	RoleOwner  = "Owner"
	RoleMember = "Member"

	StatusOpen   = "Open"
	StatusClosed = "Closed"
)

type User struct {
	ID           string    `db:"id"`
	Name         string    `db:"name"`
	Email        string    `db:"email"`
	PasswordHash string    `db:"password_hash"`
	CreatedAt    time.Time `db:"created_at"`
}

type Project struct {
	ID          string    `db:"id"`
	Name        string    `db:"name"`
	Description string    `db:"description"`
	OwnerID     string    `db:"owner_id"`
	OwnerName   string    `db:"owner_name"`
	Role        string    `db:"role"` // role of the viewing user (only set by list/get-for-user queries)
	CreatedAt   time.Time `db:"created_at"`
	UpdatedAt   time.Time `db:"updated_at"`
}

type Issue struct {
	ID          string `db:"id"`
	ProjectID   string `db:"project_id"`
	Title       string `db:"title"`
	Description string `db:"description"`
	Status      string `db:"status"`
	CreatedByID string `db:"created_by_id"`
	CreatorName string `db:"creator_name"`
	// CreatorFormer is true when the author no longer participates in the project (shown as 元メンバー).
	CreatorFormer bool      `db:"creator_former"`
	AssigneeID    *string   `db:"assignee_id"`
	AssigneeName  *string   `db:"assignee_name"`
	CreatedAt     time.Time `db:"created_at"`
	UpdatedAt     time.Time `db:"updated_at"`
}

// Member is a project participant.
type Member struct {
	UserID   string    `db:"user_id"`
	Name     string    `db:"name"`
	Email    string    `db:"email"`
	Role     string    `db:"role"`
	JoinedAt time.Time `db:"joined_at"`
}

type Comment struct {
	ID           string    `db:"id"`
	IssueID      string    `db:"issue_id"`
	AuthorID     string    `db:"author_id"`
	AuthorName   string    `db:"author_name"`
	AuthorFormer bool      `db:"author_former"`
	Body         string    `db:"body"`
	CreatedAt    time.Time `db:"created_at"`
}
