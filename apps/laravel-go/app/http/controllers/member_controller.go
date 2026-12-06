package controllers

import (
	"github.com/goravel/framework/contracts/http"

	"goravel/app/services"
)

type MemberController struct{}

func NewMemberController() *MemberController { return &MemberController{} }

// Index lists participants. Everyone in the project may view; only the owner sees controls.
func (c *MemberController) Index(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	ms, err := services.ListMembers(p.ID)
	if err != nil {
		return NotFound(ctx)
	}
	uid := CurrentUser(ctx).ID
	items := make([]map[string]any, 0, len(ms))
	for i := range ms {
		items = append(items, memberDTO(&ms[i], uid))
	}
	return Render(ctx, "Members/Index", map[string]any{"project": projectDTO(p.Project), "members": items})
}

func (c *MemberController) Store(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil || !p.IsOwner() {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/members"
	if errs := services.AddMember(p.ID, Input(ctx, "email")); errs.Any() {
		return RedirectWithErrors(ctx, base, errs)
	}
	ctx.Request().Session().Flash("success", "メンバーを追加しました。")
	return Redirect(ctx, base)
}

func (c *MemberController) Destroy(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil || !p.IsOwner() {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/members"
	if errs := services.RemoveMember(p.ID, ctx.Request().Route("user")); errs.Any() {
		return RedirectWithErrors(ctx, base, errs)
	}
	ctx.Request().Session().Flash("success", "メンバーを削除しました。")
	return Redirect(ctx, base)
}
