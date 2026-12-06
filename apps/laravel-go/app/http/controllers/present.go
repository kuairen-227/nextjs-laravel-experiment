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

const formerMember = "元メンバー"

func displayName(name string, former bool) string {
	if former {
		return formerMember
	}
	return name
}

func issueDTO(i *models.Issue) map[string]any {
	assigneeID, assigneeName := "", ""
	if i.AssigneeID != nil {
		assigneeID = *i.AssigneeID
		if i.AssigneeName != nil {
			assigneeName = *i.AssigneeName
		}
	}
	return map[string]any{
		"assigneeId":   assigneeID,
		"assigneeName": assigneeName,
		"id":           i.ID,
		"projectId":    i.ProjectID,
		"title":        i.Title,
		"description":  i.Description,
		"status":       i.Status,
		"creatorName":  displayName(i.CreatorName, i.CreatorFormer),
		"createdAt":    support.FormatJST(i.CreatedAt),
		"updatedAt":    support.FormatJST(i.UpdatedAt),
	}
}

// projectView wraps a project loaded for the current user.
type projectView struct{ *models.Project }

func (p *projectView) IsOwner() bool { return p.Role == models.RoleOwner }

func memberDTO(m *models.Member, viewerID string) map[string]any {
	return map[string]any{
		"id":        m.UserID,
		"name":      m.Name,
		"email":     m.Email,
		"role":      m.Role,
		"roleLabel": roleLabel(m.Role),
		"isOwner":   m.Role == models.RoleOwner,
		"joinedAt":  support.FormatJST(m.JoinedAt),
		"isSelf":    m.UserID == viewerID,
	}
}

func commentDTO(c *models.Comment) map[string]any {
	return map[string]any{
		"id":         c.ID,
		"body":       c.Body,
		"authorName": displayName(c.AuthorName, c.AuthorFormer),
		"createdAt":  support.FormatJST(c.CreatedAt),
	}
}

func memberOptions(ms []models.Member) []map[string]any {
	out := make([]map[string]any, 0, len(ms))
	for _, m := range ms {
		out = append(out, map[string]any{"id": m.UserID, "name": m.Name})
	}
	return out
}
