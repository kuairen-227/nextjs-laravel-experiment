package feature_test

import (
	"net/url"
	"strconv"
	"testing"

	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func newUser(client *laraveltest.Client, name string) models.User {
	return client.Create(factories.User, func(u *models.User) {
		u.Name = name
		u.Email = name + "@example.test"
	})
}

func newProject(client *laraveltest.Client, owner models.User, members ...models.User) models.Project {
	project := models.Project{Name: "P-" + owner.Name, OwnerID: owner.ID}
	_ = model.Create(client.Context(), &project)
	_ = model.Create(client.Context(), &models.ProjectMember{ProjectID: project.ID, UserID: owner.ID, Role: models.RoleOwner})
	for _, m := range members {
		_ = model.Create(client.Context(), &models.ProjectMember{ProjectID: project.ID, UserID: m.ID, Role: models.RoleMember})
	}

	return project
}

func newIssue(client *laraveltest.Client, project models.Project, by models.User, title string) models.Issue {
	issue := models.Issue{ProjectID: project.ID, Title: title, Status: models.StatusOpen, CreatedBy: by.ID}
	_ = model.Create(client.Context(), &issue)

	return issue
}

func path(parts ...any) string {
	s := ""
	for _, p := range parts {
		switch v := p.(type) {
		case string:
			s += v
		case int64:
			s += strconv.FormatInt(v, 10)
		}
	}

	return s
}

func TestPhase1RegistrationRejectsDuplicateEmailCaseInsensitively(t *testing.T) {
	client := tests.New(t)
	form := url.Values{"name": {"Eve"}, "email": {"Eve@Example.test"}, "password": {"password1"}}

	client.Post("/register", form).AssertRedirect("/").AssertAuthenticated()
	client.NewBrowser().Post("/register", form).AssertInvalid("email")
}

func TestPhase1RegistrationValidatesTrimmedInput(t *testing.T) {
	client := tests.New(t)

	client.Post("/register", url.Values{"name": {"   "}, "email": {"x@example.test"}, "password": {"short"}}).
		AssertInvalid("name", "password")
	client.AssertDatabaseCount("users", 0)
}

func TestPhase1LoginFailureIsGeneric(t *testing.T) {
	client := tests.New(t)
	newUser(client, "alice")

	client.NewBrowser().Post("/login", url.Values{"email": {"alice@example.test"}, "password": {"wrong"}}).
		AssertInvalid("email").AssertGuest()
	client.NewBrowser().Post("/login", url.Values{"email": {"nobody@example.test"}, "password": {"wrong"}}).
		AssertInvalidMessage("email", "メールアドレスまたはパスワードが正しくありません。")
}

func TestPhase1GuestsAreSentToLogin(t *testing.T) {
	client := tests.New(t)
	user := newUser(client, "alice")
	project := newProject(client, user)

	client.Get(path("/projects/", project.ID)).AssertRedirect("/login")
}

func TestPhase1CreatingAProjectMakesTheCreatorOwner(t *testing.T) {
	client := tests.New(t)
	alice := newUser(client, "alice")

	client.ActingAs(&alice).Post("/projects", url.Values{"name": {" 開発 "}, "description": {""}}).AssertRedirectContains("/")
	client.AssertDatabaseHas("projects", db.Values{"name": "開発", "owner_id": alice.ID})
	client.AssertDatabaseHas("project_members", db.Values{"user_id": alice.ID, "role": "Owner"})

	client.ActingAs(&alice).Get("/").AssertInertia("Projects/Index").AssertProp("projects.0.role", "Owner")
}

func TestPhase1ProjectsAndIssuesAreInvisibleToOutsiders(t *testing.T) {
	client := tests.New(t)
	alice, dave := newUser(client, "alice"), newUser(client, "dave")
	project := newProject(client, alice)
	issue := newIssue(client, project, alice, "秘密")
	as := client.ActingAs(&dave)

	as.Get(path("/projects/", project.ID)).AssertNotFound()
	as.Get(path("/projects/", project.ID, "/issues/", issue.ID)).AssertNotFound()
	as.Put(path("/projects/", project.ID, "/issues/", issue.ID), url.Values{"title": {"x"}, "status": {"Open"}}).AssertNotFound()
	as.Delete(path("/projects/", project.ID, "/issues/", issue.ID)).AssertNotFound()
	as.Get("/projects/99999").AssertNotFound()
	client.AssertModelExists(&issue)
}

func TestPhase1IssueLifecycleAndUpdatedAt(t *testing.T) {
	client := tests.New(t)
	alice := newUser(client, "alice")
	project := newProject(client, alice)
	as := client.ActingAs(&alice)
	base := path("/projects/", project.ID, "/issues")

	as.Post(base, url.Values{"title": {"  "}, "status": {"Open"}}).AssertInvalid("title")
	client.AssertDatabaseCount("issues", 0)

	as.Post(base, url.Values{"title": {"バグ"}, "status": {"Open"}}).AssertRedirectContains("/")
	issue, _ := model.Query[models.Issue]().First(client.Context())

	as.Put(path(base, "/", issue.ID), url.Values{"title": {"バグ"}, "status": {"Closed"}}).AssertRedirectContains("/")
	closed, _ := model.Find[models.Issue](client.Context(), issue.ID)
	if closed.Status != "Closed" || !closed.UpdatedAt.After(issue.UpdatedAt) && !closed.UpdatedAt.Equal(issue.UpdatedAt) {
		t.Fatalf("unexpected issue after close: %+v", closed)
	}

	as.Put(path(base, "/", issue.ID), url.Values{"title": {"バグ"}, "status": {"Open"}}).AssertRedirectContains("/")
	client.AssertDatabaseHas("issues", db.Values{"id": issue.ID, "status": "Open"})

	as.Delete(path(base, "/", issue.ID)).AssertRedirectContains("/")
	client.AssertDatabaseCount("issues", 0)
}

func TestPhase1DeletingAProjectRemovesChildren(t *testing.T) {
	client := tests.New(t)
	alice := newUser(client, "alice")
	project := newProject(client, alice)
	issue := newIssue(client, project, alice, "x")
	_ = model.Create(client.Context(), &models.Comment{IssueID: issue.ID, UserID: alice.ID, Body: "c"})

	client.ActingAs(&alice).Delete(path("/projects/", project.ID)).AssertRedirect("/")
	client.AssertDatabaseEmpty("issues")
	client.AssertDatabaseEmpty("comments")
	client.AssertDatabaseEmpty("project_members")
}

func TestPhase2OnlyOwnersManageMembers(t *testing.T) {
	client := tests.New(t)
	alice, bob := newUser(client, "alice"), newUser(client, "bob")
	newUser(client, "charlie")
	project := newProject(client, alice, bob)
	members := path("/projects/", project.ID, "/members")

	client.ActingAs(&bob).Post(members, url.Values{"email": {"charlie@example.test"}}).AssertForbidden()
	client.ActingAs(&bob).Put(path("/projects/", project.ID), url.Values{"name": {"x"}}).AssertForbidden()
	client.ActingAs(&bob).Delete(path("/projects/", project.ID)).AssertForbidden()

	as := client.ActingAs(&alice)
	as.Post(members, url.Values{"email": {"CHARLIE@example.test"}}).AssertRedirectContains("/")
	as.Post(members, url.Values{"email": {"charlie@example.test"}}).AssertInvalid("email")
	as.Post(members, url.Values{"email": {"ghost@example.test"}}).AssertInvalid("email")
	client.AssertDatabaseCount("project_members", 3)
}

func TestPhase2RemovingAMemberKeepsWorkAndUnassigns(t *testing.T) {
	client := tests.New(t)
	alice, bob := newUser(client, "alice"), newUser(client, "bob")
	project := newProject(client, alice, bob)
	issue := newIssue(client, project, bob, "bobs")
	_ = model.Update(client.Context(), &issue, db.Values{"assignee_id": bob.ID})

	client.ActingAs(&alice).Delete(path("/projects/", project.ID, "/members/", bob.ID)).AssertRedirectContains("/")

	client.AssertDatabaseHas("issues", db.Values{"id": issue.ID, "assignee_id": nil, "created_by": bob.ID})
	client.ActingAs(&alice).Get(path("/projects/", project.ID, "/issues/", issue.ID)).
		AssertInertia("Issues/Show").AssertProp("issue.author", models.FormerMember)
	client.ActingAs(&alice).Delete(path("/projects/", project.ID, "/members/", alice.ID)).AssertInvalid("email")
}

func TestPhase2AssigneeMustBeAMember(t *testing.T) {
	client := tests.New(t)
	alice, dave := newUser(client, "alice"), newUser(client, "dave")
	project := newProject(client, alice)

	client.ActingAs(&alice).Post(path("/projects/", project.ID, "/issues"),
		url.Values{"title": {"t"}, "status": {"Open"}, "assignee_id": {strconv.FormatInt(dave.ID, 10)}}).AssertInvalid("assignee_id")
	client.AssertDatabaseEmpty("issues")
}

func TestPhase2CommentsDoNotTouchIssueUpdatedAt(t *testing.T) {
	client := tests.New(t)
	alice, dave := newUser(client, "alice"), newUser(client, "dave")
	project := newProject(client, alice)
	issue := newIssue(client, project, alice, "x")
	url := path("/projects/", project.ID, "/issues/", issue.ID, "/comments")

	client.ActingAs(&alice).Post(url, nil).AssertInvalid("body")
	client.ActingAs(&alice).Post(url, map[string][]string{"body": {"hello"}}).AssertRedirectContains("/")
	client.ActingAs(&dave).Post(url, map[string][]string{"body": {"hi"}}).AssertNotFound()

	after, _ := model.Find[models.Issue](client.Context(), issue.ID)
	if !after.UpdatedAt.Equal(issue.UpdatedAt) {
		t.Fatalf("comment changed updated_at: %v -> %v", issue.UpdatedAt, after.UpdatedAt)
	}
	client.AssertDatabaseCount("comments", 1)
}

func TestPhase2SearchIsScopedAndPaginated(t *testing.T) {
	client := tests.New(t)
	alice, dave := newUser(client, "alice"), newUser(client, "dave")
	project, other := newProject(client, alice), newProject(client, dave)
	for i := 0; i < 25; i++ {
		newIssue(client, project, alice, "認証 "+strconv.Itoa(i))
	}
	newIssue(client, other, dave, "認証 他")
	newIssue(client, project, alice, "100%_done")
	base := path("/projects/", project.ID)
	as := client.ActingAs(&alice)

	as.Get(base).AssertProp("total", 26).AssertProp("lastPage", 2)
	as.Get(base+"?q=認証&page=2").AssertProp("total", 25).AssertProp("page", 2)
	as.Get(base+"?q=%25_").AssertProp("total", 1)
	as.Get(base+"?q=存在しない").AssertProp("total", 0)
}
