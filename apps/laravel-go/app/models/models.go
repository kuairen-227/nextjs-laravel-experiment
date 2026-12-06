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

type Label struct {
	ID        string `db:"id"`
	ProjectID string `db:"project_id"`
	Name      string `db:"name"`
	Color     string `db:"color"`
}

// IssueLabel is a label attached to an issue (used when listing).
type IssueLabel struct {
	IssueID string `db:"issue_id"`
	Label
}

type StatusHistory struct {
	ID            string    `db:"id"`
	FromStatus    string    `db:"from_status"`
	ToStatus      string    `db:"to_status"`
	ChangedByID   string    `db:"changed_by_id"`
	ChangerName   string    `db:"changer_name"`
	ChangerFormer bool      `db:"changer_former"`
	ChangedAt     time.Time `db:"changed_at"`
}

type Notification struct {
	ID              string     `db:"id"`
	IssueID         string     `db:"issue_id"`
	ProjectID       string     `db:"project_id"`
	IssueTitle      string     `db:"issue_title"`
	CommenterName   *string    `db:"commenter_name"`
	CommenterFormer bool       `db:"commenter_former"`
	CanOpen         bool       `db:"can_open"` // recipient still participates in the project
	CreatedAt       time.Time  `db:"created_at"`
	ReadAt          *time.Time `db:"read_at"`
}
