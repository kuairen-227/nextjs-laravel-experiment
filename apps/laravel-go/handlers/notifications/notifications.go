package notifications

import (
	"strconv"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/models"
)

func Index(r *web.Request) *web.Response {
	user := models.CurrentUser(r)

	notifications, err := model.Query[models.Notification]().WhereEq("user_id", user.ID).
		OrderByDesc("id").Limit(100).Get(r)
	if err != nil {
		return web.Fail(err)
	}

	items := make([]inertia.Props, 0, len(notifications))
	for _, n := range notifications {
		item := inertia.Props{"id": n.ID, "read": n.ReadAt != nil, "createdAt": models.FormatJST(n.CreatedAt), "title": nil}

		// Titles are shown only while the user still participates in the issue's project.
		if issue, err := model.Find[models.Issue](r, n.IssueID); err == nil {
			if _, _, err := models.FindForUser(r, user.ID, strconv.FormatInt(issue.ProjectID, 10)); err == nil {
				item["title"] = issue.Title
			}
		}

		items = append(items, item)
	}

	return inertia.Render("Notifications/Index", inertia.Props{"notifications": items})
}

// Open marks the notification as read and sends its recipient to the issue.
func Open(r *web.Request) *web.Response {
	user := models.CurrentUser(r)

	notification, err := model.Query[models.Notification]().WhereEq("user_id", user.ID).Find(r, r.PathValue("notification"))
	if err != nil {
		return web.Fail(err)
	}

	if notification.ReadAt == nil {
		if err := model.Update(r, &notification, db.Values{"read_at": time.Now()}); err != nil {
			return web.Fail(err)
		}
	}

	issue, err := model.Find[models.Issue](r, notification.IssueID)
	if err != nil {
		return web.Fail(err)
	}

	return web.RedirectRoute("issues.show", "project", issue.ProjectID, "issue", issue.ID)
}
