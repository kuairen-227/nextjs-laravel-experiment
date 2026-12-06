package issues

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

type IssueForm struct {
	Title       string  `json:"title"`
	Description *string `json:"description"`
	Status      string  `json:"status"`
	AssigneeID  *int64  `json:"assignee_id"`
}

func (f *IssueForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rules.Required, rules.Max(200)).Label("タイトル"),
		rule.Field(&f.Description, rules.Max(5000)).Label("説明"),
		rule.Field(&f.Status, rules.Required, rule.In(models.StatusOpen, models.StatusClosed).Message("状態が正しくありません。")).Label("状態"),
	)
}

func Create(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	return renderForm(r, project, nil)
}

func Store(r *web.Request) *web.Response {
	user := models.CurrentUser(r)

	project, _, err := models.FindForUser(r, user.ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[IssueForm]()
	if err != nil {
		return web.Fail(err)
	}
	if invalid := checkAssignee(r, project.ID, form.AssigneeID); invalid != nil {
		return invalid
	}

	issue := models.Issue{
		ProjectID: project.ID, Title: form.Title, Description: form.Description,
		Status: form.Status, CreatedBy: user.ID, AssigneeID: form.AssigneeID,
	}
	if err := model.Create(r, &issue); err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("issues.show", "project", project.ID, "issue", issue.ID)
}

func Show(r *web.Request) *web.Response {
	project, member, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	issue, err := models.FindIssue(r, project.ID, r.PathValue("issue"))
	if err != nil {
		return web.Fail(err)
	}

	comments, err := model.Query[models.Comment]().WhereEq("issue_id", issue.ID).OrderBy("id").Get(r)
	if err != nil {
		return web.Fail(err)
	}

	history, err := model.Query[models.IssueStatusHistory]().WhereEq("issue_id", issue.ID).
		OrderByDesc("id").Get(r)
	if err != nil {
		return web.Fail(err)
	}

	projectLabels, err := model.Query[models.Label]().WhereEq("project_id", project.ID).OrderBy("id").Get(r)
	if err != nil {
		return web.Fail(err)
	}

	assigned, err := model.Query[models.IssueLabel]().WhereEq("issue_id", issue.ID).Pluck[int64](r, "label_id")
	if err != nil {
		return web.Fail(err)
	}

	ids := []int64{issue.CreatedBy}
	for _, h := range history {
		ids = append(ids, h.ChangedBy)
	}
	if issue.AssigneeID != nil {
		ids = append(ids, *issue.AssigneeID)
	}
	for _, c := range comments {
		ids = append(ids, c.UserID)
	}

	names, err := models.DisplayNames(r, project.ID, ids)
	if err != nil {
		return web.Fail(err)
	}

	commentItems := make([]inertia.Props, 0, len(comments))
	for _, c := range comments {
		commentItems = append(commentItems, inertia.Props{
			"id": c.ID, "body": c.Body, "author": names[c.UserID], "createdAt": models.FormatJST(c.CreatedAt),
		})
	}

	var assignee any
	if issue.AssigneeID != nil {
		assignee = names[*issue.AssigneeID]
	}

	historyItems := make([]inertia.Props, 0, len(history))
	for _, h := range history {
		historyItems = append(historyItems, inertia.Props{
			"id": h.ID, "from": h.FromStatus, "to": h.ToStatus, "by": names[h.ChangedBy], "at": models.FormatJST(h.CreatedAt),
		})
	}

	return inertia.Render("Issues/Show", inertia.Props{
		"labels":   projectLabels,
		"labelIds": assigned,
		"history":  historyItems,
		"project":  inertia.Props{"id": project.ID, "name": project.Name},
		"issue": inertia.Props{
			"id": issue.ID, "title": issue.Title, "description": issue.Description, "status": issue.Status,
			"author": names[issue.CreatedBy], "assignee": assignee,
			"createdAt": models.FormatJST(issue.CreatedAt), "updatedAt": models.FormatJST(issue.UpdatedAt),
		},
		"comments": commentItems,
		"role":     member.Role,
	})
}

func Edit(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	issue, err := models.FindIssue(r, project.ID, r.PathValue("issue"))
	if err != nil {
		return web.Fail(err)
	}

	return renderForm(r, project, &issue)
}

func Update(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	issue, err := models.FindIssue(r, project.ID, r.PathValue("issue"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[IssueForm]()
	if err != nil {
		return web.Fail(err)
	}
	if invalid := checkAssignee(r, project.ID, form.AssigneeID); invalid != nil {
		return invalid
	}

	changed := issue.Title != form.Title || issue.Status != form.Status ||
		!equalStrings(issue.Description, form.Description) || !equalInts(issue.AssigneeID, form.AssigneeID)

	if changed {
		err = db.Transaction(r, func(ctx context.Context) error {
			previous := issue.Status

			err := model.Update(ctx, &issue, db.Values{
				"title": form.Title, "description": form.Description, "status": form.Status,
				"assignee_id": form.AssigneeID, "updated_at": time.Now(),
			})
			if err != nil || previous == form.Status {
				return err
			}

			return model.Create(ctx, &models.IssueStatusHistory{
				IssueID: issue.ID, FromStatus: previous, ToStatus: form.Status, ChangedBy: models.CurrentUser(ctx).ID,
			})
		})
		if err != nil {
			return web.Fail(err)
		}
	}

	return web.RedirectRoute("issues.show", "project", project.ID, "issue", issue.ID)
}

func Destroy(r *web.Request) *web.Response {
	project, _, err := models.FindForUser(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	issue, err := models.FindIssue(r, project.ID, r.PathValue("issue"))
	if err != nil {
		return web.Fail(err)
	}

	if err := model.Delete(r, &issue); err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("projects.show", "project", project.ID)
}

func renderForm(r *web.Request, project models.Project, issue *models.Issue) *web.Response {
	users, err := models.MemberUsers(r, project.ID)
	if err != nil {
		return web.Fail(err)
	}

	members := make([]inertia.Props, 0, len(users))
	for _, u := range users {
		members = append(members, inertia.Props{"id": u.ID, "name": u.Name})
	}

	props := inertia.Props{
		"project": inertia.Props{"id": project.ID, "name": project.Name},
		"members": members,
	}
	if issue != nil {
		props["issue"] = inertia.Props{
			"id": issue.ID, "title": issue.Title, "description": issue.Description,
			"status": issue.Status, "assigneeId": issue.AssigneeID,
		}
	}

	return inertia.Render("Issues/Form", props)
}

func checkAssignee(ctx context.Context, projectID int64, assigneeID *int64) *web.Response {
	if assigneeID == nil {
		return nil
	}

	ok, err := model.Query[models.ProjectMember]().WhereEq("project_id", projectID).WhereEq("user_id", *assigneeID).Exists(ctx)
	if err != nil {
		return web.Fail(err)
	}
	if !ok {
		return web.Invalid("assignee_id", "担当者はプロジェクトのメンバーから選択してください。")
	}

	return nil
}

func equalStrings(a, b *string) bool {
	if a == nil || b == nil {
		return a == b
	}

	return *a == *b
}

func equalInts(a, b *int64) bool {
	if a == nil || b == nil {
		return a == b
	}

	return *a == *b
}
