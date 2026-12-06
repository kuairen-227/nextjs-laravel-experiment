package controllers

import (
	"github.com/goravel/framework/contracts/http"

	"goravel/app/services"
)

type NotificationController struct{}

func NewNotificationController() *NotificationController { return &NotificationController{} }

// Index lists only the current user's notifications.
func (c *NotificationController) Index(ctx http.Context) http.Response {
	ns, err := services.ListNotifications(CurrentUser(ctx).ID)
	if err != nil {
		return NotFound(ctx)
	}
	items := make([]map[string]any, 0, len(ns))
	for i := range ns {
		items = append(items, notificationDTO(&ns[i]))
	}
	return Render(ctx, "Notifications/Index", map[string]any{"notifications": items})
}

// Open marks the notification read and moves to its issue.
func (c *NotificationController) Open(ctx http.Context) http.Response {
	uid := CurrentUser(ctx).ID
	n := services.GetNotification(uid, ctx.Request().Route("notification"))
	if n == nil {
		return NotFound(ctx)
	}
	services.MarkRead(uid, n.ID)
	if !n.CanOpen {
		return NotFound(ctx)
	}
	return Redirect(ctx, "/projects/"+n.ProjectID+"/issues/"+n.IssueID)
}

// Read marks one notification read without leaving the list.
func (c *NotificationController) Read(ctx http.Context) http.Response {
	if !services.MarkRead(CurrentUser(ctx).ID, ctx.Request().Route("notification")) {
		return NotFound(ctx)
	}
	return Redirect(ctx, "/notifications")
}
