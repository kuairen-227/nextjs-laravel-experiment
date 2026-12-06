package tests

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/suite"

	"goravel/app/models"
	"goravel/app/services"
	"goravel/app/store"
)

type Phase2Suite struct {
	suite.Suite
	TestCase
}

func TestPhase2Suite(t *testing.T) {
	ResetDB()
	suite.Run(t, new(Phase2Suite))
}

func (s *Phase2Suite) SetupTest() { Truncate() }

func (s *Phase2Suite) user(name string) *models.User {
	u, errs := services.Register(name, strings.ToLower(name)+"@example.test", "Password123")
	s.Require().False(errs.Any(), "%v", errs)
	return u
}

func (s *Phase2Suite) project(owner *models.User, members ...*models.User) *models.Project {
	p, errs := services.CreateProject(owner.ID, "P", "")
	s.Require().False(errs.Any())
	for _, m := range members {
		s.Require().False(services.AddMember(p.ID, m.Email).Any())
	}
	return p
}

func (s *Phase2Suite) TestAddMemberRules() {
	alice, bob := s.user("Alice"), s.user("Bob")
	p := s.project(alice)
	s.Contains(services.AddMember(p.ID, "nobody@example.test"), "email", "unregistered email")
	s.Contains(services.AddMember(p.ID, "  "), "email")
	s.False(services.AddMember(p.ID, " BOB@Example.test ").Any(), "case-insensitive lookup")
	s.Contains(services.AddMember(p.ID, "bob@example.test"), "email", "duplicate")
	s.Contains(services.AddMember(p.ID, "alice@example.test"), "email", "owner is already a participant")
	s.True(services.IsParticipant(p.ID, bob.ID))
	ms, _ := services.ListMembers(p.ID)
	s.Require().Len(ms, 2)
	s.Equal(models.RoleOwner, ms[0].Role)
}

func (s *Phase2Suite) TestOwnerCannotBeRemoved() {
	alice := s.user("Alice")
	p := s.project(alice)
	s.Contains(services.RemoveMember(p.ID, alice.ID), "form")
	s.True(services.IsParticipant(p.ID, alice.ID))
}

func (s *Phase2Suite) TestAssigneeMustBeParticipant() {
	alice, bob, dave := s.user("Alice"), s.user("Bob"), s.user("Dave")
	p := s.project(alice, bob)
	i, errs := services.CreateIssue(p.ID, alice.ID, "t", "", "Open", bob.ID)
	s.Require().False(errs.Any())
	s.Equal("Bob", *i.AssigneeName)
	_, errs = services.CreateIssue(p.ID, alice.ID, "t", "", "Open", dave.ID)
	s.Contains(errs, "assignee")
	s.Contains(services.UpdateIssue(i, alice.ID, "t", "", "Open", dave.ID), "assignee")
	s.Equal(bob.ID, *services.GetIssue(p.ID, i.ID).AssigneeID, "failed validation leaves data unchanged")
	before := services.GetIssue(p.ID, i.ID).UpdatedAt
	s.False(services.UpdateIssue(i, alice.ID, "t", "", "Open", "").Any())
	after := services.GetIssue(p.ID, i.ID)
	s.Nil(after.AssigneeID)
	s.True(after.UpdatedAt.After(before), "assignee change updates updated_at")
}

func (s *Phase2Suite) TestRemovingMemberUnassignsAndKeepsAuthoredContent() {
	alice, bob := s.user("Alice"), s.user("Bob")
	p := s.project(alice, bob)
	i, _ := services.CreateIssue(p.ID, bob.ID, "bobs", "", "Open", bob.ID)
	_, errs := services.AddComment(i, bob.ID, "hello")
	s.Require().False(errs.Any())

	s.False(services.RemoveMember(p.ID, bob.ID).Any())
	got := services.GetIssue(p.ID, i.ID)
	s.Nil(got.AssigneeID, "assigned issues return to unassigned")
	s.True(got.CreatorFormer, "author is kept and flagged as a former member")
	cs, _ := services.ListComments(i.ID)
	s.Require().Len(cs, 1)
	s.True(cs[0].AuthorFormer)
	s.Equal("hello", cs[0].Body)
	_, errs = services.AddComment(got, bob.ID, "again")
	s.Contains(errs, "form", "former members cannot comment")
}

func (s *Phase2Suite) TestCommentsValidationAndIssueUpdatedAtUnchanged() {
	alice := s.user("Alice")
	p := s.project(alice)
	i, _ := services.CreateIssue(p.ID, alice.ID, "t", "", "Open", "")
	_, errs := services.AddComment(i, alice.ID, "   ")
	s.Contains(errs, "body")
	_, errs = services.AddComment(i, alice.ID, strings.Repeat("あ", 2001))
	s.Contains(errs, "body")
	_, errs = services.AddComment(i, alice.ID, strings.Repeat("あ", 2000))
	s.False(errs.Any())
	s.Equal(i.UpdatedAt, services.GetIssue(p.ID, i.ID).UpdatedAt)
	// Issue deletion removes comments.
	s.NoError(services.DeleteIssue(p.ID, i.ID))
	var n []int
	s.Require().NoError(store.DB.Select(&n, `SELECT count(*) FROM comments`))
	s.Equal(0, n[0])
}

func (s *Phase2Suite) seedIssues(p *models.Project, u *models.User, n int, titleFmt string) {
	for k := 1; k <= n; k++ {
		s.Require().NoError(store.DB.Insert(`INSERT INTO issues (id, project_id, title, description, status, created_by_id, created_at, updated_at) VALUES (?, ?, ?, '', 'Open', ?, '2026-01-01', '2026-01-01')`,
			fmt.Sprintf("%s-%03d", p.ID[:4], k), p.ID, fmt.Sprintf(titleFmt, k), u.ID))
	}
}

func (s *Phase2Suite) TestSearchScopeAndSemantics() {
	alice, dave := s.user("Alice"), s.user("Dave")
	p1, p2 := s.project(alice), s.project(dave)
	mk := func(p *models.Project, u *models.User, title, desc string) {
		_, errs := services.CreateIssue(p.ID, u.ID, title, desc, "Open", "")
		s.Require().False(errs.Any())
	}
	mk(p1, alice, "認証フロー", "ログイン")
	mk(p1, alice, "Report 100%", "under_score")
	mk(p1, alice, "Other", "Mixed CASE text")
	mk(p2, dave, "認証フロー", "別プロジェクト")

	titles := func(q string) []string {
		is, total, _, err := services.ListIssues(p1.ID, services.IssueFilter{Query: q, Page: 1})
		s.Require().NoError(err)
		s.Equal(len(is), total)
		out := []string{}
		for _, i := range is {
			out = append(out, i.Title)
		}
		return out
	}
	s.Equal([]string{"認証フロー"}, titles("認証"), "other project's hit never leaks")
	s.Equal([]string{"Other"}, titles("mixed case"), "case-insensitive AND")
	s.Equal([]string{"Other"}, titles("CASE   mixed"), "word order and spacing are irrelevant")
	s.Empty(titles("認証 Other"), "all words must match")
	s.Equal([]string{"Report 100%"}, titles("100%"), "% is literal")
	s.Equal([]string{"Report 100%"}, titles("under_score"), "_ is literal")
	s.Equal([]string{"Report 100%"}, titles("%"), "'%' matches only titles containing a percent sign")
	s.Equal([]string{"Report 100%"}, titles("_"), "'_' matches only text containing an underscore")
	s.Len(titles("   "), 3, "blank query does not filter")
	s.Empty(titles("存在しない"))
}

func (s *Phase2Suite) TestPaginationIsStableAndClamped() {
	alice := s.user("Alice")
	p := s.project(alice)
	s.seedIssues(p, alice, 45, "Same time %02d") // identical updated_at -> id tiebreak
	seen := map[string]bool{}
	for page := 1; page <= 3; page++ {
		is, total, got, err := services.ListIssues(p.ID, services.IssueFilter{Page: page})
		s.Require().NoError(err)
		s.Equal(45, total)
		s.Equal(page, got)
		want := services.PageSize
		if page == 3 {
			want = 5
		}
		s.Len(is, want)
		for _, i := range is {
			s.False(seen[i.ID], "no duplicates across pages")
			seen[i.ID] = true
		}
	}
	s.Len(seen, 45)
	_, _, got, _ := services.ListIssues(p.ID, services.IssueFilter{Page: 99})
	s.Equal(3, got, "out-of-range pages clamp to the last page")
	_, _, got, _ = services.ListIssues(p.ID, services.IssueFilter{Page: -4})
	s.Equal(1, got)
	_, total, got, _ := services.ListIssues(p.ID, services.IssueFilter{Query: "zzz", Page: 5})
	s.Equal(0, total)
	s.Equal(1, got)
}

func (s *Phase2Suite) TestHTTPMemberAdminRequiresOwner() {
	alice, bob, dave := s.user("Alice"), s.user("Bob"), s.user("Dave")
	p := s.project(alice, bob)
	// Bob (member) and Dave (outsider) cannot add members: nothing changes.
	for _, id := range []string{bob.ID, dave.ID} {
		r, err := s.Http(s.T()).WithSession(map[string]any{"user_id": id, "_token": testToken}).WithHeader("X-CSRF-TOKEN", testToken).Post("/projects/"+p.ID+"/members", strings.NewReader(`{"email":"dave@example.test"}`))
		s.Require().NoError(err)
		r.AssertStatus(http.StatusNotFound)
	}
	s.False(services.IsParticipant(p.ID, dave.ID))
	r, err := s.Http(s.T()).WithSession(map[string]any{"user_id": bob.ID, "_token": testToken}).WithHeader("X-CSRF-TOKEN", testToken).Delete("/projects/"+p.ID+"/members/"+bob.ID, nil)
	s.Require().NoError(err)
	r.AssertStatus(http.StatusNotFound)
	s.True(services.IsParticipant(p.ID, bob.ID))

	// Owner can.
	r, err = s.Http(s.T()).WithSession(map[string]any{"user_id": alice.ID, "_token": testToken}).WithHeader("X-CSRF-TOKEN", testToken).Post("/projects/"+p.ID+"/members", strings.NewReader(`{"email":"dave@example.test"}`))
	s.Require().NoError(err)
	r.AssertStatus(http.StatusFound)
	s.True(services.IsParticipant(p.ID, dave.ID))
}
