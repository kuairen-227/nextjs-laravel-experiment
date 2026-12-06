package tests

import (
	"net/http"
	"strings"
	"testing"

	contractshttp "github.com/goravel/framework/contracts/testing/http"
	"github.com/stretchr/testify/suite"

	"goravel/app/models"
	"goravel/app/services"
	"goravel/app/store"
)

type Phase1Suite struct {
	suite.Suite
	TestCase
}

func TestPhase1Suite(t *testing.T) {
	ResetDB()
	suite.Run(t, new(Phase1Suite))
}

func (s *Phase1Suite) SetupTest() { Truncate() }

func (s *Phase1Suite) register(name, email string) *models.User {
	u, errs := services.Register(name, email, "Password123")
	s.Require().False(errs.Any(), "%v", errs)
	return u
}

func (s *Phase1Suite) TestRegisterValidation() {
	cases := map[string][3]string{
		"name":     {"   ", "a@example.test", "Password123"},
		"email":    {"A", "bad", "Password123"},
		"password": {"A", "a@example.test", "short"},
	}
	for field, c := range cases {
		_, errs := services.Register(c[0], c[1], c[2])
		s.Contains(errs, field, field)
	}
	_, errs := services.Register(strings.Repeat("あ", 51), "a@example.test", "Password123")
	s.Contains(errs, "name", "name is limited to 50 characters (runes)")
	_, errs = services.Register(strings.Repeat("あ", 50), "ok@example.test", "Password123")
	s.False(errs.Any(), "50 multibyte characters are accepted")
	_, errs = services.Register("A", "x@example.test", strings.Repeat("a", 129))
	s.Contains(errs, "password")
}

func (s *Phase1Suite) TestRegisterRejectsDuplicateEmailCaseInsensitively() {
	s.register("Eve", "eve@example.test")
	_, errs := services.Register("Eve2", " EVE@Example.test ", "Password123")
	s.Contains(errs, "email")
	var n []int
	s.Require().NoError(store.DB.Select(&n, `SELECT count(*) FROM users`))
	s.Equal(1, n[0])
}

func (s *Phase1Suite) TestPasswordIsHashedAndAuthenticates() {
	u := s.register("Eve", "eve@example.test")
	s.NotEqual("Password123", u.PasswordHash)
	s.NotNil(services.Authenticate("EVE@example.test", "Password123"))
	s.Nil(services.Authenticate("eve@example.test", "wrong"))
	s.Nil(services.Authenticate("nobody@example.test", "Password123"))
}

func (s *Phase1Suite) TestProjectOwnerMembershipAndBoundary() {
	alice := s.register("Alice", "alice@example.test")
	dave := s.register("Dave", "dave@example.test")
	p, errs := services.CreateProject(alice.ID, "  P1  ", "desc")
	s.Require().False(errs.Any())
	s.Equal("P1", p.Name)
	s.Equal(models.RoleOwner, p.Role)
	s.Equal("Alice", p.OwnerName)

	s.NotNil(services.GetProject(p.ID, alice.ID))
	s.Nil(services.GetProject(p.ID, dave.ID), "non-participants cannot load the project")
	s.Nil(services.GetProject("missing", alice.ID))

	daveProjects, err := services.ListProjects(dave.ID)
	s.NoError(err)
	s.Empty(daveProjects)

	_, errs = services.CreateProject(alice.ID, "   ", "")
	s.Contains(errs, "name")
	_, errs = services.CreateProject(alice.ID, "x", strings.Repeat("a", 1001))
	s.Contains(errs, "description")
	var rows []int
	s.Require().NoError(store.DB.Select(&rows, `SELECT count(*) FROM projects`))
	s.Equal(1, rows[0], "invalid input must not persist")

	var owners []int
	s.Require().NoError(store.DB.Select(&owners, `SELECT count(*) FROM project_memberships WHERE project_id = ? AND role = 'Owner'`, p.ID))
	s.Equal(1, owners[0])
}

func (s *Phase1Suite) TestIssueCrudAndScoping() {
	alice := s.register("Alice", "alice@example.test")
	p1, _ := services.CreateProject(alice.ID, "P1", "")
	p2, _ := services.CreateProject(alice.ID, "P2", "")

	i, errs := services.CreateIssue(p1.ID, alice.ID, " Title ", "", "", "")
	s.Require().False(errs.Any())
	s.Equal("Title", i.Title)
	s.Equal(models.StatusOpen, i.Status)
	s.Equal("Alice", i.CreatorName)

	s.Nil(services.GetIssue(p2.ID, i.ID), "issue is not reachable through another project")

	_, errs = services.CreateIssue(p1.ID, alice.ID, "   ", "", "Open", "")
	s.Contains(errs, "title")
	_, errs = services.CreateIssue(p1.ID, alice.ID, strings.Repeat("a", 201), "", "Open", "")
	s.Contains(errs, "title")
	_, errs = services.CreateIssue(p1.ID, alice.ID, "t", strings.Repeat("a", 5001), "Open", "")
	s.Contains(errs, "description")
	_, errs = services.CreateIssue(p1.ID, alice.ID, "t", "", "Weird", "")
	s.Contains(errs, "status")

	// Reopen: Open -> Closed -> Open, updated_at moves only on real change.
	before := i.UpdatedAt
	s.False(services.UpdateIssue(i, alice.ID, "Title", "", "Open", "").Any())
	s.Equal(before, services.GetIssue(p1.ID, i.ID).UpdatedAt, "no-op update keeps updated_at")
	s.False(services.UpdateIssue(i, alice.ID, "Title", "", "Closed", "").Any())
	closed := services.GetIssue(p1.ID, i.ID)
	s.Equal(models.StatusClosed, closed.Status)
	s.True(closed.UpdatedAt.After(before))
	s.False(services.UpdateIssue(closed, alice.ID, "Title", "", "Open", "").Any())
	s.Equal(models.StatusOpen, services.GetIssue(p1.ID, i.ID).Status)
	s.Contains(services.UpdateIssue(closed, alice.ID, " ", "", "Open", ""), "title")

	s.NoError(services.DeleteIssue(p2.ID, i.ID))
	s.NotNil(services.GetIssue(p1.ID, i.ID), "deleting through a different project is a no-op")
	s.NoError(services.DeleteIssue(p1.ID, i.ID))
	s.Nil(services.GetIssue(p1.ID, i.ID))
}

func (s *Phase1Suite) TestListOrderIsUpdatedDescWithDeterministicTiebreak() {
	alice := s.register("Alice", "alice@example.test")
	p, _ := services.CreateProject(alice.ID, "P", "")
	for _, id := range []string{"a", "c", "b"} {
		s.Require().NoError(store.DB.Insert(`INSERT INTO issues (id, project_id, title, status, created_by_id, created_at, updated_at) VALUES (?, ?, ?, 'Open', ?, '2026-01-01', '2026-01-01')`, id, p.ID, id, alice.ID))
	}
	list, _, _, err := services.ListIssues(p.ID, services.IssueFilter{Page: 1})
	s.NoError(err)
	ids := []string{}
	for _, i := range list {
		ids = append(ids, i.ID)
	}
	s.Equal([]string{"c", "b", "a"}, ids)
}

func (s *Phase1Suite) TestProjectDeleteRemovesChildren() {
	alice := s.register("Alice", "alice@example.test")
	p, _ := services.CreateProject(alice.ID, "P", "")
	_, _ = services.CreateIssue(p.ID, alice.ID, "t", "", "Open", "")
	s.Require().NoError(services.DeleteProject(p.ID))
	for _, table := range []string{"projects", "issues", "project_memberships"} {
		var n []int
		s.Require().NoError(store.DB.Select(&n, `SELECT count(*) FROM `+table))
		s.Equal(0, n[0], table)
	}
}

const testToken = "test-csrf-token"

// as returns a request authenticated as userID (session injected) carrying a valid CSRF token.
func (s *Phase1Suite) as(userID string) contractshttp.Request {
	return s.Http(s.T()).WithSession(map[string]any{"user_id": userID, "_token": testToken}).WithHeader("X-CSRF-TOKEN", testToken)
}

func (s *Phase1Suite) TestHTTPAccessControl() {
	alice := s.register("Alice", "alice@example.test")
	dave := s.register("Dave", "dave@example.test")
	p, _ := services.CreateProject(alice.ID, "P", "")
	i, _ := services.CreateIssue(p.ID, alice.ID, "secret title", "", "Open", "")

	// Guests are redirected to login and see nothing.
	resp, err := s.Http(s.T()).Get("/projects/" + p.ID)
	s.Require().NoError(err)
	resp.AssertStatus(http.StatusSeeOther)

	// Non-members get the same 404 for existing and missing targets, without leaking data.
	for _, url := range []string{"/projects/" + p.ID, "/projects/" + p.ID + "/issues/" + i.ID, "/projects/" + p.ID + "/edit", "/projects/missing", "/projects/" + p.ID + "/issues/missing"} {
		r, err := s.as(dave.ID).Get(url)
		s.Require().NoError(err, url)
		r.AssertStatus(http.StatusNotFound)
	}
	for _, c := range [][2]string{{"DELETE", "/projects/" + p.ID + "/issues/" + i.ID}, {"PUT", "/projects/" + p.ID}, {"DELETE", "/projects/" + p.ID}, {"POST", "/projects/" + p.ID + "/issues"}} {
		var r contractshttp.Response
		var err error
		switch c[0] {
		case "DELETE":
			r, err = s.as(dave.ID).Delete(c[1], nil)
		case "PUT":
			r, err = s.as(dave.ID).Put(c[1], strings.NewReader(`{"name":"x","title":"x"}`))
		default:
			r, err = s.as(dave.ID).Post(c[1], strings.NewReader(`{"title":"x"}`))
		}
		s.Require().NoError(err)
		r.AssertStatus(http.StatusNotFound)
	}
	s.NotNil(services.GetIssue(p.ID, i.ID))
	s.NotNil(services.GetProject(p.ID, alice.ID))
	s.Equal("P", services.GetProject(p.ID, alice.ID).Name)

	// The owner can read it.
	r, err := s.as(alice.ID).Get("/projects/" + p.ID)
	s.Require().NoError(err)
	r.AssertStatus(http.StatusOK)

	// CSRF: state changes without a token are refused (419).
	r2, err := s.Http(s.T()).WithSession(map[string]any{"user_id": alice.ID}).Delete("/projects/"+p.ID+"/issues/"+i.ID, nil)
	s.Require().NoError(err)
	r2.AssertStatus(419)
	s.NotNil(services.GetIssue(p.ID, i.ID))
}
