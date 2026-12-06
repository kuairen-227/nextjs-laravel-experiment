package members

import (
	"context"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/rules"
)

type AddMember struct {
	Email string `json:"email" transform:"lowercase"`
}

func (f *AddMember) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Email, rules.Required, rules.Max(254)).Label("メールアドレス"))
}

func Index(r *web.Request) *web.Response {
	project, member, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	users, err := models.MemberUsers(r, project.ID)
	if err != nil {
		return web.Fail(err)
	}

	items := make([]inertia.Props, 0, len(users))
	for _, u := range users {
		items = append(items, inertia.Props{"id": u.ID, "name": u.Name, "email": u.Email, "isOwner": u.ID == project.OwnerID})
	}

	return inertia.Render("Members/Index", inertia.Props{
		"project":   inertia.Props{"id": project.ID, "name": project.Name},
		"members":   items,
		"canManage": member.IsOwner(),
	})
}

func Store(r *web.Request) *web.Response {
	project, err := models.OwnedProject(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[AddMember]()
	if err != nil {
		return web.Fail(err)
	}

	user, err := model.Query[models.User]().WhereEq("email", form.Email).First(r)
	if err != nil {
		if db.IsNotFound(err) {
			return web.Invalid("email", "そのメールアドレスのユーザーは登録されていません。")
		}

		return web.Fail(err)
	}

	exists, err := model.Query[models.ProjectMember]().WhereEq("project_id", project.ID).WhereEq("user_id", user.ID).Exists(r)
	if err != nil {
		return web.Fail(err)
	}
	if exists {
		return web.Invalid("email", "このユーザーは既にメンバーです。")
	}

	err = model.Create(r, &models.ProjectMember{ProjectID: project.ID, UserID: user.ID, Role: models.RoleMember})
	if err != nil {
		return web.Fail(err)
	}

	return web.Back()
}

func Destroy(r *web.Request) *web.Response {
	project, err := models.OwnedProject(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	member, err := model.Query[models.ProjectMember]().
		WhereEq("project_id", project.ID).WhereEq("user_id", r.PathValue("user")).First(r)
	if err != nil {
		return web.Fail(err)
	}
	if member.IsOwner() {
		return web.Invalid("email", "オーナーはメンバーから削除できません。")
	}

	err = db.Transaction(r, func(ctx context.Context) error {
		_, err := model.Query[models.Issue]().WhereEq("project_id", project.ID).WhereEq("assignee_id", member.UserID).
			Update(ctx, db.Values{"assignee_id": nil, "updated_at": time.Now()})
		if err != nil {
			return err
		}

		return model.Delete(ctx, &member)
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.Back()
}
