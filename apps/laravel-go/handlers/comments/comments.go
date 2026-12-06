package comments

import (
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/rules"
)

type NewComment struct {
	Body string `json:"body"`
}

func (f *NewComment) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Body, rules.Required, rules.Max(2000)).Label("コメント"))
}

func Store(r *web.Request) *web.Response {
	user := models.CurrentUser(r)

	project, _, err := models.FindForUser(r, user.ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	issue, err := models.FindIssue(r, project.ID, r.PathValue("issue"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[NewComment]()
	if err != nil {
		return web.Fail(err)
	}

	if err := model.Create(r, &models.Comment{IssueID: issue.ID, UserID: user.ID, Body: form.Body}); err != nil {
		return web.Fail(err)
	}

	return web.Back()
}
