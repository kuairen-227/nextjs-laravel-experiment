package models

import (
	"context"
	"strconv"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"
)

const (
	RoleOwner  = "Owner"
	RoleMember = "Member"
)

type Project struct {
	ID          int64     `json:"id"`
	Name        string    `json:"name"`
	Description *string   `json:"description"`
	OwnerID     int64     `json:"owner_id"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type ProjectMember struct {
	ID        int64     `json:"id"`
	ProjectID int64     `json:"project_id"`
	UserID    int64     `json:"user_id"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (m ProjectMember) IsOwner() bool { return m.Role == RoleOwner }

// FindForUser loads a project the user participates in. Missing projects and
// projects of other users give the same &db.NotFoundError{}-style result.
func FindForUser(ctx context.Context, userID int64, id string) (Project, ProjectMember, error) {
	var project Project
	var member ProjectMember

	key, err := strconv.ParseInt(id, 10, 64)
	if err != nil {
		return project, member, &db.NotFoundError{}
	}

	member, err = model.Query[ProjectMember]().WhereEq("project_id", key).WhereEq("user_id", userID).First(ctx)
	if err != nil {
		return project, member, err
	}

	project, err = model.Find[Project](ctx, key)

	return project, member, err
}

func MemberUsers(ctx context.Context, projectID int64) ([]User, error) {
	return model.Query[User]().
		WhereRaw("id IN (SELECT user_id FROM project_members WHERE project_id = ?)", projectID).
		OrderBy("id").
		Get(ctx)
}

const FormerMember = "元メンバー"

// DisplayNames maps user IDs to names, showing FormerMember for users who no
// longer participate in the project.
func DisplayNames(ctx context.Context, projectID int64, ids []int64) (map[int64]string, error) {
	names := map[int64]string{}
	if len(ids) == 0 {
		return names, nil
	}

	users, err := model.Query[User]().WhereIn("id", ids).Get(ctx)
	if err != nil {
		return nil, err
	}

	members, err := model.Query[ProjectMember]().WhereEq("project_id", projectID).Pluck[int64](ctx, "user_id")
	if err != nil {
		return nil, err
	}

	current := map[int64]bool{}
	for _, id := range members {
		current[id] = true
	}

	for _, u := range users {
		if current[u.ID] {
			names[u.ID] = u.Name
		} else {
			names[u.ID] = FormerMember
		}
	}

	return names, nil
}

func OwnedProject(ctx context.Context, userID int64, id string) (Project, error) {
	project, member, err := FindForUser(ctx, userID, id)
	if err != nil {
		return project, err
	}
	if !member.IsOwner() {
		return project, &web.Error{Status: 403, Message: "この操作を行う権限がありません。"}
	}

	return project, nil
}
