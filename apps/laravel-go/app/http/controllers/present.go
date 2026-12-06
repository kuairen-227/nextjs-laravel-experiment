package controllers

import (
	"goravel/app/models"
	"goravel/app/support"
)

func roleLabel(role string) string {
	if role == models.RoleOwner {
		return "オーナー"
	}
	return "メンバー"
}

func projectDTO(p *models.Project) map[string]any {
	return map[string]any{
		"id":          p.ID,
		"name":        p.Name,
		"description": p.Description,
		"ownerId":     p.OwnerID,
		"ownerName":   p.OwnerName,
		"role":        p.Role,
		"roleLabel":   roleLabel(p.Role),
		"isOwner":     p.Role == models.RoleOwner,
		"createdAt":   support.FormatJST(p.CreatedAt),
		"updatedAt":   support.FormatJST(p.UpdatedAt),
	}
}

func issueDTO(i *models.Issue) map[string]any {
	return map[string]any{
		"id":          i.ID,
		"projectId":   i.ProjectID,
		"title":       i.Title,
		"description": i.Description,
		"status":      i.Status,
		"creatorName": i.CreatorName,
		"createdAt":   support.FormatJST(i.CreatedAt),
		"updatedAt":   support.FormatJST(i.UpdatedAt),
	}
}

// projectView wraps a project loaded for the current user.
type projectView struct{ *models.Project }

func (p *projectView) IsOwner() bool { return p.Role == models.RoleOwner }
