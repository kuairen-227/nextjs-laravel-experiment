package labels

import (
	"context"
	"slices"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/rules"
)

type NewLabel struct {
	Name  string `json:"name"`
	Color string `json:"color"`
}

func (f *NewLabel) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rules.Required, rules.Max(50)).Label("ラベル名"),
		rule.Field(&f.Color, rules.Required, rule.In(models.LabelColors...).Message("色を選択してください。")).Label("色"),
	)
}

func Index(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	labels, err := model.Query[models.Label]().WhereEq("project_id", project.ID).OrderBy("id").Get(r)
	if err != nil {
		return web.Fail(err)
	}

	return inertia.Render("Labels/Index", inertia.Props{
		"project": inertia.Props{"id": project.ID, "name": project.Name},
		"labels":  labels,
		"colors":  models.LabelColors,
	})
}

func Store(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[NewLabel]()
	if err != nil {
		return web.Fail(err)
	}

	taken, err := model.Query[models.Label]().WhereEq("project_id", project.ID).
		WhereRaw("lower(name) = lower(?)", form.Name).Exists(r)
	if err != nil {
		return web.Fail(err)
	}
	if taken {
		return web.Invalid("name", "同じ名前のラベルが既に存在します。")
	}

	if err := model.Create(r, &models.Label{ProjectID: project.ID, Name: form.Name, Color: form.Color}); err != nil {
		return web.Fail(err)
	}

	return web.Back()
}

func Destroy(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	label, err := model.Query[models.Label]().WhereEq("project_id", project.ID).Find(r, r.PathValue("label"))
	if err != nil {
		return web.Fail(err)
	}

	if err := model.Delete(r, &label); err != nil {
		return web.Fail(err)
	}

	return web.Back()
}

type SyncLabels struct {
	LabelIDs []int64 `json:"label_ids"`
}

func (f *SyncLabels) Rules() validation.Rules {
	return validation.For(f)
}

// Sync replaces an issue's labels with the submitted set.
func Sync(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	issue, err := models.FindIssue(r, project.ID, r.PathValue("issue"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[SyncLabels]()
	if err != nil {
		return web.Fail(err)
	}

	wanted := slices.Compact(slices.Sorted(slices.Values(form.LabelIDs)))
	if len(wanted) > 0 {
		valid, err := model.Query[models.Label]().WhereEq("project_id", project.ID).WhereIn("id", wanted).Count(r)
		if err != nil {
			return web.Fail(err)
		}
		if valid != len(wanted) {
			return web.Invalid("label_ids", "このプロジェクトに存在しないラベルは付与できません。")
		}
	}

	err = db.Transaction(r, func(ctx context.Context) error {
		if _, err := model.Query[models.IssueLabel]().WhereEq("issue_id", issue.ID).Delete(ctx); err != nil {
			return err
		}

		for _, id := range wanted {
			if err := model.Create(ctx, &models.IssueLabel{IssueID: issue.ID, LabelID: id}); err != nil {
				return err
			}
		}

		return nil
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.Back()
}
