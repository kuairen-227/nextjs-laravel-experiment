package projects

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
	"app/rules"
)

type ProjectForm struct {
	Name        string  `json:"name"`
	Description *string `json:"description"`
}

func (f *ProjectForm) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rules.Required, rules.Max(100)).Label("プロジェクト名"),
		rule.Field(&f.Description, rules.Max(1000)).Label("説明"),
	)
}

func Index(r *web.Request) *web.Response {
	user := models.CurrentUser(r)
	if user == nil {
		return inertia.Render("Welcome")
	}

	memberships, err := model.Query[models.ProjectMember]().WhereEq("user_id", user.ID).Get(r)
	if err != nil {
		return web.Fail(err)
	}

	ids := make([]int64, 0, len(memberships))
	roles := map[int64]string{}
	for _, m := range memberships {
		ids = append(ids, m.ProjectID)
		roles[m.ProjectID] = m.Role
	}

	projects := []models.Project{}
	if len(ids) > 0 {
		projects, err = model.Query[models.Project]().WhereIn("id", ids).OrderBy("id").Get(r)
		if err != nil {
			return web.Fail(err)
		}
	}

	items := make([]inertia.Props, 0, len(projects))
	for _, p := range projects {
		items = append(items, inertia.Props{"id": p.ID, "name": p.Name, "description": p.Description, "role": roles[p.ID]})
	}

	return inertia.Render("Projects/Index", inertia.Props{"projects": items})
}

func Create(r *web.Request) *web.Response {
	return inertia.Render("Projects/Form")
}

func Store(r *web.Request) *web.Response {
	form, err := r.Validate[ProjectForm]()
	if err != nil {
		return web.Fail(err)
	}

	user := models.CurrentUser(r)
	project := models.Project{Name: form.Name, Description: form.Description, OwnerID: user.ID}

	err = db.Transaction(r, func(ctx context.Context) error {
		if err := model.Create(ctx, &project); err != nil {
			return err
		}

		return model.Create(ctx, &models.ProjectMember{ProjectID: project.ID, UserID: user.ID, Role: models.RoleOwner})
	})
	if err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("projects.show", "project", project.ID)
}

func Edit(r *web.Request) *web.Response {
	project, err := models.OwnedProject(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	return inertia.Render("Projects/Form", inertia.Props{"project": inertia.Props{
		"id": project.ID, "name": project.Name, "description": project.Description,
	}})
}

func Update(r *web.Request) *web.Response {
	project, err := models.OwnedProject(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	form, err := r.Validate[ProjectForm]()
	if err != nil {
		return web.Fail(err)
	}

	if err := model.Update(r, &project, db.Values{"name": form.Name, "description": form.Description}); err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("projects.show", "project", project.ID)
}

func Destroy(r *web.Request) *web.Response {
	project, err := models.OwnedProject(r, models.CurrentUser(r).ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	if err := model.Delete(r, &project); err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("home")
}

type ShowQuery struct {
	Q          string `json:"q"`
	Status     string `json:"status"`
	Assignee   int64  `json:"assignee"`
	Unassigned bool   `json:"unassigned"`
	Label      int64  `json:"label"`
	Page       int    `json:"page"`
}

func Show(r *web.Request) *web.Response {
	user := models.CurrentUser(r)

	project, member, err := models.FindForUser(r, user.ID, r.PathValue("project"))
	if err != nil {
		return web.Fail(err)
	}

	query, err := r.Query[ShowQuery]()
	if err != nil {
		return web.Fail(err)
	}
	page := max(query.Page, 1)

	filters := models.IssueFilters{
		Q: query.Q, Status: query.Status, Assignee: query.Assignee, Unassigned: query.Unassigned, Label: query.Label,
	}

	issues, total, err := models.SearchIssues(r, project.ID, filters, page)
	if err != nil {
		return web.Fail(err)
	}

	assigneeIDs := []int64{}
	for _, issue := range issues {
		if issue.AssigneeID != nil {
			assigneeIDs = append(assigneeIDs, *issue.AssigneeID)
		}
	}

	names, err := models.DisplayNames(r, project.ID, assigneeIDs)
	if err != nil {
		return web.Fail(err)
	}

	labelsByIssue, err := models.IssueLabelNames(r, issues)
	if err != nil {
		return web.Fail(err)
	}

	items := make([]inertia.Props, 0, len(issues))
	for _, issue := range issues {
		item := inertia.Props{
			"id": issue.ID, "title": issue.Title, "status": issue.Status, "assignee": nil, "labels": labelsByIssue[issue.ID],
		}
		if issue.AssigneeID != nil {
			item["assignee"] = names[*issue.AssigneeID]
		}
		items = append(items, item)
	}

	owner, err := model.Find[models.User](r, project.OwnerID)
	if err != nil {
		return web.Fail(err)
	}

	users, err := models.MemberUsers(r, project.ID)
	if err != nil {
		return web.Fail(err)
	}

	projectLabels, err := model.Query[models.Label]().WhereEq("project_id", project.ID).OrderBy("id").Get(r)
	if err != nil {
		return web.Fail(err)
	}

	members := make([]inertia.Props, 0, len(users))
	for _, u := range users {
		members = append(members, inertia.Props{"id": u.ID, "name": u.Name})
	}

	return inertia.Render("Projects/Show", inertia.Props{
		"project":  inertia.Props{"id": project.ID, "name": project.Name, "description": project.Description, "owner": owner.Name},
		"role":     member.Role,
		"issues":   items,
		"total":    total,
		"page":     page,
		"lastPage": max((total+models.IssuesPerPage-1)/models.IssuesPerPage, 1),
		"members":  members,
		"labels":   projectLabels,
		"filters": inertia.Props{
			"q": query.Q, "status": query.Status, "assignee": query.Assignee,
			"unassigned": query.Unassigned, "label": query.Label,
		},
	})
}
