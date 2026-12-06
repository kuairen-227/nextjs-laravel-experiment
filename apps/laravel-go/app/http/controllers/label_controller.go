package controllers

import (
	"github.com/goravel/framework/contracts/http"

	"goravel/app/services"
)

type LabelController struct{}

func NewLabelController() *LabelController { return &LabelController{} }

// Index lists the project's labels (any participant can view and manage them).
func (c *LabelController) Index(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	ls, err := services.ListLabels(p.ID)
	if err != nil {
		return NotFound(ctx)
	}
	return Render(ctx, "Labels/Index", map[string]any{"project": projectDTO(p.Project), "labels": labelDTOs(ls), "palette": paletteDTO()})
}

func (c *LabelController) Store(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/labels"
	if errs := services.CreateLabel(p.ID, Input(ctx, "name"), Input(ctx, "color")); errs.Any() {
		return RedirectWithErrors(ctx, base, errs)
	}
	ctx.Request().Session().Flash("success", "ラベルを作成しました。")
	return Redirect(ctx, base)
}

func (c *LabelController) Destroy(ctx http.Context) http.Response {
	p := project(ctx)
	if p == nil {
		return NotFound(ctx)
	}
	base := "/projects/" + p.ID + "/labels"
	if services.GetLabel(p.ID, ctx.Request().Route("label")) == nil {
		return NotFound(ctx)
	}
	if err := services.DeleteLabel(p.ID, ctx.Request().Route("label")); err != nil {
		return NotFound(ctx)
	}
	ctx.Request().Session().Flash("success", "ラベルを削除しました。")
	return Redirect(ctx, base)
}
