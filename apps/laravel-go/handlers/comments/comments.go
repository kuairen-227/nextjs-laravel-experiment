package comments

import (
	"context"

	"go.laravel.com/db"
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

	err = db.Transaction(r, func(ctx context.Context) error {
		comment := models.Comment{IssueID: issue.ID, UserID: user.ID, Body: form.Body}
		if err := model.Create(ctx, &comment); err != nil {
			return err
		}

		if issue.AssigneeID == nil || *issue.AssigneeID == user.ID {
			return nil
		}

		return model.Create(ctx, &models.Notification{
			UserID: *issue.AssigneeID, Kind: models.NotificationComment, IssueID: issue.ID, CommentID: comment.ID,
		})
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.Back()
}
