package controllers

import (
	"strconv"
	"strings"

	"github.com/goravel/framework/contracts/http"

	"goravel/app/services"
)

type ProjectController struct{}

func NewProjectController() *ProjectController { return &ProjectController{} }

// project loads the project for the current user, or nil (→ 404).
func project(ctx http.Context) *projectView {
	u := CurrentUser(ctx)
	p := services.GetProject(ctx.Request().Route("project"), u.ID)
	if p == nil {
		return nil
	}
	return &projectView{p}
}

func (c *ProjectController) Index(ctx http.Context) http.Response {
	ps, err := services.ListProjects(CurrentUser(ctx).ID)
	if err != nil {
		return NotFound(ctx)
	}
	items := make([]map[string]any, 0, len(ps))
	for i := range ps {
		items = append(items, projectDTO(&ps[i]))
	}
	return Render(ctx, "Projects/Index", map[string]any{"projects": items})
}

func (c *ProjectController) Create(ctx http.Context) http.Response {
	return Render(ctx, "Projects/Form", map[string]any{"project": nil})
}

func (c *ProjectController) Store(ctx http.Context) http.Response {
	p, errs := services.CreateProject(CurrentUser(ctx).ID, Input(ctx, "name"), Input(ctx, "description"))
	if errs.Any() {
		return RedirectWithErrors(ctx, "/projects/new", errs)
	}
	ctx.Request().Session().Flash("success", "プロジェクトを作成しました。")
	return Redirect(ctx, "/projects/"+p.ID)
}

func (c *ProjectController) Show(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	q := strings.TrimSpace(ctx.Request().Query("q", ""))
	page, _ := strconv.Atoi(ctx.Request().Query("page", "1"))
	filter := services.IssueFilter{
		Query:      q,
		Status:     ctx.Request().Query("status", ""),
		AssigneeID: ctx.Request().Query("assignee", ""),
		Unassigned: ctx.Request().Query("unassigned", "") == "1",
		LabelID:    ctx.Request().Query("label", ""),
		Page:       page,
	}
	issues, total, page, err := services.ListIssues(p.ID, filter)
	if err != nil {
		return NotFound(ctx)
	}
	ids := make([]string, 0, len(issues))
	for i := range issues {
		ids = append(ids, issues[i].ID)
	}
	labelsByIssue, _ := services.IssueLabels(ids)
	items := make([]map[string]any, 0, len(issues))
	for i := range issues {
		dto := issueDTO(&issues[i])
		dto["labels"] = labelDTOs(labelsByIssue[issues[i].ID])
		items = append(items, dto)
	}
	members, _ := services.ListMembers(p.ID)
	allLabels, _ := services.ListLabels(p.ID)
	totalPages := (total + services.PageSize - 1) / services.PageSize
	if totalPages < 1 {
		totalPages = 1
	}
	return Render(ctx, "Projects/Show", map[string]any{
		"project": projectDTO(p.Project),
		"issues":  items,
		"query":   q,
		"filters": map[string]any{
			"status": filter.Status, "assignee": filter.AssigneeID, "unassigned": filter.Unassigned, "label": filter.LabelID,
		},
		"members": memberOptions(members),
		"labels":  labelDTOs(allLabels),
		"pagination": map[string]any{
			"page": page, "perPage": services.PageSize, "total": total, "totalPages": totalPages,
		},
	})
}

func (c *ProjectController) Edit(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil || !p.IsOwner() {
		return NotFound(ctx)
	}
	return Render(ctx, "Projects/Form", map[string]any{"project": projectDTO(p.Project)})
}

func (c *ProjectController) Update(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil || !p.IsOwner() {
		return NotFound(ctx)
	}
	if errs := services.UpdateProject(p.ID, Input(ctx, "name"), Input(ctx, "description")); errs.Any() {
		return RedirectWithErrors(ctx, "/projects/"+p.ID+"/edit", errs)
	}
	ctx.Request().Session().Flash("success", "プロジェクトを更新しました。")
	return Redirect(ctx, "/projects/"+p.ID)
}

func (c *ProjectController) Destroy(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil || !p.IsOwner() {
		return NotFound(ctx)
	}
	if err := services.DeleteProject(p.ID); err != nil {
		return NotFound(ctx)
	}
	ctx.Request().Session().Flash("success", "プロジェクトを削除しました。")
	return Redirect(ctx, "/projects")
}
