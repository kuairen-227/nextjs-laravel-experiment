package feature_test

import (
	"net/url"
	"strconv"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
	"app/tests"
)

func id(v int64) string { return strconv.FormatInt(v, 10) }

func TestPhase3LabelsAreUniquePerProjectIgnoringCase(t *testing.T) {
	client := tests.New(t)
	alice, dave := newUser(client, "alice"), newUser(client, "dave")
	project, other := newProject(client, alice), newProject(client, dave)
	form := url.Values{"name": {"Bug"}, "color": {"#d73a4a"}}

	client.ActingAs(&alice).Post(path("/projects/", project.ID, "/labels"), form).AssertRedirectContains("/")
	client.ActingAs(&alice).Post(path("/projects/", project.ID, "/labels"), url.Values{"name": {" bug "}, "color": {"#0e8a16"}}).AssertInvalid("name")
	client.ActingAs(&alice).Post(path("/projects/", project.ID, "/labels"), url.Values{"name": {"x"}, "color": {"#000000"}}).AssertInvalid("color")
	client.ActingAs(&dave).Post(path("/projects/", other.ID, "/labels"), form).AssertRedirectContains("/")
	client.AssertDatabaseCount("labels", 2)
}

func TestPhase3LabelsCannotCrossProjects(t *testing.T) {
	client := tests.New(t)
	alice, dave := newUser(client, "alice"), newUser(client, "dave")
	project, other := newProject(client, alice), newProject(client, dave)
	issue := newIssue(client, project, alice, "x")
	foreign := models.Label{ProjectID: other.ID, Name: "他", Color: "#d73a4a"}
	_ = model.Create(client.Context(), &foreign)
	mine := models.Label{ProjectID: project.ID, Name: "自", Color: "#d73a4a"}
	_ = model.Create(client.Context(), &mine)
	sync := path("/projects/", project.ID, "/issues/", issue.ID, "/labels")

	client.ActingAs(&alice).PutJSON(sync, map[string]any{"label_ids": []int64{foreign.ID}}).AssertStatus(422)
	client.AssertDatabaseEmpty("issue_labels")

	client.ActingAs(&alice).PutJSON(sync, map[string]any{"label_ids": []int64{mine.ID}}).AssertStatus(200)
	client.AssertDatabaseCount("issue_labels", 1)

	client.ActingAs(&alice).Delete(path("/projects/", project.ID, "/labels/", mine.ID)).AssertRedirectContains("/")
	client.AssertDatabaseEmpty("issue_labels")
	client.AssertModelExists(&issue)
}

func TestPhase3StatusHistoryRecordsOnlyRealChanges(t *testing.T) {
	client := tests.New(t)
	alice := newUser(client, "alice")
	project := newProject(client, alice)
	issue := newIssue(client, project, alice, "x")
	update := path("/projects/", project.ID, "/issues/", issue.ID)
	as := client.ActingAs(&alice)

	as.Put(update, url.Values{"title": {"x"}, "status": {"Open"}}).AssertRedirectContains("/")
	client.AssertDatabaseEmpty("issue_status_histories")

	as.Put(update, url.Values{"title": {"x"}, "status": {"Closed"}}).AssertRedirectContains("/")
	as.Put(update, url.Values{"title": {"y"}, "status": {"Closed"}}).AssertRedirectContains("/")
	as.Put(update, url.Values{"title": {"y"}, "status": {"Open"}}).AssertRedirectContains("/")
	client.AssertDatabaseCount("issue_status_histories", 2)

	as.Get(update).AssertInertia("Issues/Show").
		AssertProp("history.0.from", "Closed").AssertProp("history.0.to", "Open").
		AssertProp("history.1.from", "Open").AssertProp("history.1.to", "Closed")
	client.AssertDatabaseHas("issue_status_histories", db.Values{"issue_id": issue.ID, "changed_by": alice.ID})
}

func TestPhase3CommentsNotifyTheAssigneeOnly(t *testing.T) {
	client := tests.New(t)
	alice, bob, dave := newUser(client, "alice"), newUser(client, "bob"), newUser(client, "dave")
	project := newProject(client, alice, bob)
	issue := newIssue(client, project, alice, "x")
	comments := path("/projects/", project.ID, "/issues/", issue.ID, "/comments")
	body := url.Values{"body": {"やあ"}}

	client.ActingAs(&alice).Post(comments, body).AssertRedirectContains("/")
	client.AssertDatabaseEmpty("notifications")

	_ = model.Update(client.Context(), &issue, db.Values{"assignee_id": bob.ID})
	client.ActingAs(&bob).Post(comments, body).AssertRedirectContains("/")
	client.AssertDatabaseEmpty("notifications")

	client.ActingAs(&alice).Post(comments, body).AssertRedirectContains("/")
	client.ActingAs(&alice).Post(comments, body).AssertRedirectContains("/")
	client.AssertDatabaseCount("notifications", 2)
	client.AssertDatabaseHas("notifications", db.Values{"user_id": bob.ID, "issue_id": issue.ID, "read_at": nil})

	_ = model.Update(client.Context(), &issue, db.Values{"assignee_id": alice.ID})
	client.AssertDatabaseCount("notifications", 2)

	client.ActingAs(&dave).Get("/notifications").AssertProp("notifications", []any{})
}

func TestPhase3OpeningANotificationMarksItReadAndIsPrivate(t *testing.T) {
	client := tests.New(t)
	alice, bob, dave := newUser(client, "alice"), newUser(client, "bob"), newUser(client, "dave")
	project := newProject(client, alice, bob)
	issue := newIssue(client, project, alice, "x")
	_ = model.Update(client.Context(), &issue, db.Values{"assignee_id": bob.ID})
	client.ActingAs(&alice).Post(path("/projects/", project.ID, "/issues/", issue.ID, "/comments"), url.Values{"body": {"c"}})

	n, _ := model.Query[models.Notification]().First(client.Context())
	open := path("/notifications/", n.ID)

	client.ActingAs(&dave).Get(open).AssertNotFound()
	client.AssertDatabaseHas("notifications", db.Values{"id": n.ID, "read_at": nil})

	client.ActingAs(&bob).Get(open).AssertRedirect(path("/projects/", project.ID, "/issues/", issue.ID))
	client.ActingAs(&bob).Get("/notifications").AssertProp("notifications.0.read", true)
}

func TestPhase3DeletingAnIssueRemovesItsNotificationsLabelsAndHistory(t *testing.T) {
	client := tests.New(t)
	alice, bob := newUser(client, "alice"), newUser(client, "bob")
	project := newProject(client, alice, bob)
	issue := newIssue(client, project, alice, "x")
	base := path("/projects/", project.ID, "/issues/", issue.ID)
	label := models.Label{ProjectID: project.ID, Name: "L", Color: "#d73a4a"}
	_ = model.Create(client.Context(), &label)
	_ = model.Update(client.Context(), &issue, db.Values{"assignee_id": bob.ID})
	client.ActingAs(&alice).Post(base+"/comments", url.Values{"body": {"c"}})
	client.ActingAs(&alice).Put(base, url.Values{"title": {"x"}, "status": {"Closed"}, "assignee_id": {id(bob.ID)}})
	client.ActingAs(&alice).PutJSON(base+"/labels", map[string]any{"label_ids": []int64{label.ID}})

	client.ActingAs(&alice).Delete(base).AssertRedirectContains("/")

	for _, table := range []string{"comments", "notifications", "issue_labels", "issue_status_histories"} {
		client.AssertDatabaseEmpty(table)
	}
	client.AssertDatabaseCount("labels", 1)
}

func TestPhase3CombinedFiltersAreAnded(t *testing.T) {
	client := tests.New(t)
	alice, bob := newUser(client, "alice"), newUser(client, "bob")
	project := newProject(client, alice, bob)
	bug := models.Label{ProjectID: project.ID, Name: "bug", Color: "#d73a4a"}
	_ = model.Create(client.Context(), &bug)

	a := newIssue(client, project, alice, "認証 ログイン")
	b := newIssue(client, project, alice, "認証 表示")
	c := newIssue(client, project, alice, "別件")
	_ = model.Update(client.Context(), &a, db.Values{"assignee_id": bob.ID, "status": "Closed"})
	_ = model.Update(client.Context(), &b, db.Values{"assignee_id": bob.ID})
	_ = model.Create(client.Context(), &models.IssueLabel{IssueID: a.ID, LabelID: bug.ID})
	_ = model.Create(client.Context(), &models.IssueLabel{IssueID: c.ID, LabelID: bug.ID})
	as := client.ActingAs(&alice)
	base := path("/projects/", project.ID, "?")

	as.Get(base+"q=認証").AssertProp("total", 2)
	as.Get(base+"q=認証&status=Closed").AssertProp("total", 1)
	as.Get(base+"q=認証&assignee="+id(bob.ID)+"&status=Open").AssertProp("total", 1)
	as.Get(base+"label="+id(bug.ID)).AssertProp("total", 2)
	as.Get(base+"label="+id(bug.ID)+"&unassigned=1").AssertProp("total", 1).AssertProp("issues.0.title", "別件")
	as.Get(base+"unassigned=1&assignee="+id(bob.ID)).AssertProp("total", 0)
}
