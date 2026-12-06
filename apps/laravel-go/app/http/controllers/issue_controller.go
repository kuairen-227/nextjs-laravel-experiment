package controllers

import (
	"github.com/goravel/framework/contracts/http"

	"goravel/app/models"
	"goravel/app/services"
)

type IssueController struct{}

func NewIssueController() *IssueController { return &IssueController{} }

// load returns the project and issue for the route, both scoped to the user's projects.
func load(ctx http.Context) (*projectView, *models.Issue) {
	p := project(ctx)
	if p == nil {
		return nil, nil
	}
	i := services.GetIssue(p.ID, ctx.Request().Route("issue"))
	if i == nil {
		return p, nil
	}
	return p, i
}

func (c *IssueController) Create(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	return Render(ctx, "Issues/Form", map[string]any{"project": projectDTO(p.Project), "issue": nil, "members": participants(p.ID)})
}

func (c *IssueController) Store(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	i, errs := services.CreateIssue(p.ID, CurrentUser(ctx).ID, Input(ctx, "title"), Input(ctx, "description"), Input(ctx, "status"), Input(ctx, "assignee"))
	if errs.Any() {
		return RedirectWithErrors(ctx, "/projects/"+p.ID+"/issues/new", errs)
	}
	ctx.Request().Session().Flash("success", "Issueを作成しました。")
	return Redirect(ctx, "/projects/"+p.ID+"/issues/"+i.ID)
}

func (c *IssueController) Show(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	cs, err := services.ListComments(i.ID)
	if err != nil {
		return NotFound(ctx)
	}
	comments := make([]map[string]any, 0, len(cs))
	for k := range cs {
		comments = append(comments, commentDTO(&cs[k]))
	}
	hs, _ := services.ListStatusHistory(i.ID)
	history := make([]map[string]any, 0, len(hs))
	for k := range hs {
		history = append(history, historyDTO(&hs[k]))
	}
	attached, _ := services.IssueLabels([]string{i.ID})
	all, _ := services.ListLabels(p.ID)
	return Render(ctx, "Issues/Show", map[string]any{
		"project": projectDTO(p.Project), "issue": issueDTO(i), "comments": comments, "history": history,
		"labels": labelDTOs(attached[i.ID]), "availableLabels": labelDTOs(all),
	})
}

func (c *IssueController) Edit(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	return Render(ctx, "Issues/Form", map[string]any{"project": projectDTO(p.Project), "issue": issueDTO(i), "members": participants(p.ID)})
}

func (c *IssueController) Update(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/issues/" + i.ID
	if errs := services.UpdateIssue(i, CurrentUser(ctx).ID, Input(ctx, "title"), Input(ctx, "description"), Input(ctx, "status"), Input(ctx, "assignee")); errs.Any() {
		return RedirectWithErrors(ctx, base+"/edit", errs)
	}
	ctx.Request().Session().Flash("success", "Issueを更新しました。")
	return Redirect(ctx, base)
}

func (c *IssueController) Destroy(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	if err := services.DeleteIssue(p.ID, i.ID); err != nil {
		return NotFound(ctx)
	}
	ctx.Request().Session().Flash("success", "Issueを削除しました。")
	return Redirect(ctx, "/projects/"+p.ID)
}

func participants(projectID string) []map[string]any {
	ms, _ := services.ListMembers(projectID)
	return memberOptions(ms)
}

// StoreComment posts a comment on the issue (participants only).
func (c *IssueController) StoreComment(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/issues/" + i.ID
	if _, errs := services.AddComment(i, CurrentUser(ctx).ID, Input(ctx, "body")); errs.Any() {
		return RedirectWithErrors(ctx, base, errs)
	}
	ctx.Request().Session().Flash("success", "コメントを投稿しました。")
	return Redirect(ctx, base)
}

// AttachLabel attaches a project label to the issue.
func (c *IssueController) AttachLabel(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/issues/" + i.ID
	if errs := services.AttachLabel(i, Input(ctx, "label")); errs.Any() {
		return RedirectWithErrors(ctx, base, errs)
	}
	return Redirect(ctx, base)
}

// DetachLabel removes a label from the issue.
func (c *IssueController) DetachLabel(ctx http.Context) http.Response {
	p, i := load(ctx)
	if i == nil {
		return NotFound(ctx)
	}
	_ = services.DetachLabel(i, ctx.Request().Route("label"))
	return Redirect(ctx, "/projects/"+p.ID+"/issues/"+i.ID)
}
