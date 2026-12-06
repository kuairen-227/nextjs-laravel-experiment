package tests

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/suite"

	"goravel/app/models"
	"goravel/app/services"
	"goravel/app/store"
)

type Phase3Suite struct {
	suite.Suite
	TestCase
}

func TestPhase3Suite(t *testing.T) {
	ResetDB()
	suite.Run(t, new(Phase3Suite))
}

func (s *Phase3Suite) SetupTest() { Truncate() }

func (s *Phase3Suite) user(name string) *models.User {
	u, errs := services.Register(name, strings.ToLower(name)+"@example.test", "Password123")
	s.Require().False(errs.Any(), "%v", errs)
	return u
}

func (s *Phase3Suite) project(owner *models.User, members ...*models.User) *models.Project {
	p, errs := services.CreateProject(owner.ID, "P", "")
	s.Require().False(errs.Any())
	for _, m := range members {
		s.Require().False(services.AddMember(p.ID, m.Email).Any())
	}
	return p
}

func (s *Phase3Suite) issue(p *models.Project, by *models.User, title, assignee string) *models.Issue {
	i, errs := services.CreateIssue(p.ID, by.ID, title, "", "Open", assignee)
	s.Require().False(errs.Any(), "%v", errs)
	return i
}

func (s *Phase3Suite) count(q string, args ...any) int {
	var n []int
	s.Require().NoError(store.DB.Select(&n, q, args...))
	return n[0]
}

func (s *Phase3Suite) TestLabelRules() {
	alice, dave := s.user("Alice"), s.user("Dave")
	p, p2 := s.project(alice), s.project(dave)
	s.False(services.CreateLabel(p.ID, "  Bug ", "#d73a4a").Any())
	s.Contains(services.CreateLabel(p.ID, "bug", "#e99695"), "name", "case-insensitive duplicate within a project")
	s.False(services.CreateLabel(p2.ID, "bug", "#e99695").Any(), "same name is fine in another project")
	s.Contains(services.CreateLabel(p.ID, "   ", ""), "name")
	s.Contains(services.CreateLabel(p.ID, strings.Repeat("あ", 51), ""), "name")
	s.False(services.CreateLabel(p.ID, strings.Repeat("あ", 50), "#1d76db").Any())
	s.Contains(services.CreateLabel(p.ID, "x", "#ff0000"), "color", "colour must come from the fixed palette")
	ls, _ := services.ListLabels(p.ID)
	s.Len(ls, 2)
}

func (s *Phase3Suite) TestAttachRulesAndCascade() {
	alice, dave := s.user("Alice"), s.user("Dave")
	p, p2 := s.project(alice), s.project(dave)
	i := s.issue(p, alice, "t", "")
	s.Require().False(services.CreateLabel(p.ID, "A", "").Any())
	s.Require().False(services.CreateLabel(p2.ID, "Foreign", "").Any())
	own, _ := services.ListLabels(p.ID)
	foreign, _ := services.ListLabels(p2.ID)

	s.False(services.AttachLabel(i, own[0].ID).Any())
	s.False(services.AttachLabel(i, own[0].ID).Any(), "attaching twice does not duplicate")
	s.Contains(services.AttachLabel(i, foreign[0].ID), "label", "labels of other projects cannot be attached")
	s.Equal(1, s.count(`SELECT count(*) FROM issue_labels`))

	m, _ := services.IssueLabels([]string{i.ID})
	s.Len(m[i.ID], 1)
	s.NoError(services.DetachLabel(i, own[0].ID))
	s.Equal(0, s.count(`SELECT count(*) FROM issue_labels`))

	s.False(services.AttachLabel(i, own[0].ID).Any())
	s.NoError(services.DeleteLabel(p.ID, own[0].ID))
	s.Equal(0, s.count(`SELECT count(*) FROM issue_labels`), "deleting a label removes its attachments")
	s.NotNil(services.GetIssue(p.ID, i.ID))
}

func (s *Phase3Suite) TestStatusHistory() {
	alice, bob := s.user("Alice"), s.user("Bob")
	p := s.project(alice, bob)
	i := s.issue(p, alice, "t", "")
	h, _ := services.ListStatusHistory(i.ID)
	s.Empty(h, "creating an issue records no history")

	s.False(services.UpdateIssue(i, alice.ID, "t", "", "Open", "").Any())
	h, _ = services.ListStatusHistory(i.ID)
	s.Empty(h, "same status → no history")
	s.False(services.UpdateIssue(i, alice.ID, "renamed", "", "Open", "").Any())
	h, _ = services.ListStatusHistory(i.ID)
	s.Empty(h, "non-status edits → no history")

	s.False(services.UpdateIssue(i, alice.ID, "renamed", "", "Closed", "").Any())
	cur := services.GetIssue(p.ID, i.ID)
	s.False(services.UpdateIssue(cur, bob.ID, "renamed", "", "Open", "").Any())
	h, _ = services.ListStatusHistory(i.ID)
	s.Require().Len(h, 2)
	s.Equal([]string{"Closed", "Open", "Bob"}, []string{h[0].FromStatus, h[0].ToStatus, h[0].ChangerName}, "newest first")
	s.Equal([]string{"Open", "Closed", "Alice"}, []string{h[1].FromStatus, h[1].ToStatus, h[1].ChangerName})

	// A failed validation changes neither the issue nor the history.
	cur = services.GetIssue(p.ID, i.ID)
	s.Contains(services.UpdateIssue(cur, alice.ID, "  ", "", "Closed", ""), "title")
	h, _ = services.ListStatusHistory(i.ID)
	s.Len(h, 2)
	s.Equal(models.StatusOpen, services.GetIssue(p.ID, i.ID).Status)

	// Removing the changer keeps the history, shown as a former member.
	s.False(services.RemoveMember(p.ID, bob.ID).Any())
	h, _ = services.ListStatusHistory(i.ID)
	s.True(h[0].ChangerFormer)
	s.NoError(services.DeleteIssue(p.ID, i.ID))
	s.Equal(0, s.count(`SELECT count(*) FROM issue_status_histories`))
}

func (s *Phase3Suite) TestNotificationRules() {
	alice, bob, charlie := s.user("Alice"), s.user("Bob"), s.user("Charlie")
	p := s.project(alice, bob, charlie)
	assigned := s.issue(p, alice, "assigned to bob", bob.ID)
	unassigned := s.issue(p, alice, "nobody", "")

	_, errs := services.AddComment(assigned, bob.ID, "my own comment")
	s.Require().False(errs.Any())
	_, errs = services.AddComment(unassigned, charlie.ID, "no assignee")
	s.Require().False(errs.Any())
	s.Equal(0, s.count(`SELECT count(*) FROM notifications`), "self comments and unassigned issues create nothing")

	_, errs = services.AddComment(assigned, charlie.ID, "one")
	s.Require().False(errs.Any())
	_, errs = services.AddComment(assigned, alice.ID, "two")
	s.Require().False(errs.Any())
	ns, _ := services.ListNotifications(bob.ID)
	s.Require().Len(ns, 2, "one notification per comment, newest first")
	s.Equal("Alice", *ns[0].CommenterName)
	s.Nil(ns[0].ReadAt)
	s.True(ns[0].CanOpen)
	for _, u := range []*models.User{alice, charlie} {
		other, _ := services.ListNotifications(u.ID)
		s.Empty(other, "notifications are private to the recipient")
	}

	// Only the recipient can read/open.
	s.Nil(services.GetNotification(charlie.ID, ns[0].ID))
	s.False(services.MarkRead(charlie.ID, ns[0].ID))
	s.True(services.MarkRead(bob.ID, ns[0].ID))
	got := services.GetNotification(bob.ID, ns[0].ID)
	s.NotNil(got.ReadAt)

	// Later reassignment does not move old notifications.
	s.False(services.UpdateIssue(assigned, alice.ID, "assigned to bob", "", "Open", charlie.ID).Any())
	again, _ := services.ListNotifications(bob.ID)
	s.Len(again, 2)
	cur := services.GetIssue(p.ID, assigned.ID)
	_, _ = services.AddComment(cur, alice.ID, "three")
	forCharlie, _ := services.ListNotifications(charlie.ID)
	s.Len(forCharlie, 1)

	// Removed members keep their notification but cannot open the issue.
	s.False(services.RemoveMember(p.ID, bob.ID).Any())
	kept, _ := services.ListNotifications(bob.ID)
	s.Len(kept, 2)
	s.False(kept[0].CanOpen)

	// Deleting the issue removes its notifications and comments.
	s.NoError(services.DeleteIssue(p.ID, assigned.ID))
	s.Equal(0, s.count(`SELECT count(*) FROM notifications`))
	s.Equal(0, s.count(`SELECT count(*) FROM comments WHERE issue_id = ?`, assigned.ID))
}

func (s *Phase3Suite) TestCompositeFilters() {
	alice, bob := s.user("Alice"), s.user("Bob")
	p := s.project(alice, bob)
	s.Require().False(services.CreateLabel(p.ID, "bug", "#e99695").Any())
	s.Require().False(services.CreateLabel(p.ID, "ui", "").Any())
	ls, _ := services.ListLabels(p.ID)
	bug, ui := ls[0].ID, ls[1].ID

	a := s.issue(p, alice, "login bug", bob.ID)
	b := s.issue(p, alice, "login page", "")
	c := s.issue(p, alice, "logout bug", bob.ID)
	d := s.issue(p, alice, "other", "")
	s.False(services.UpdateIssue(c, alice.ID, "logout bug", "", "Closed", bob.ID).Any())
	for _, x := range []struct {
		i *models.Issue
		l string
	}{{a, bug}, {c, bug}, {b, ui}, {a, ui}} {
		s.Require().False(services.AttachLabel(x.i, x.l).Any())
	}
	_ = d

	titles := func(f services.IssueFilter) []string {
		f.Page = 1
		is, total, _, err := services.ListIssues(p.ID, f)
		s.Require().NoError(err)
		s.Equal(len(is), total)
		out := []string{}
		for _, i := range is {
			out = append(out, i.Title)
		}
		return out
	}
	s.ElementsMatch([]string{"login bug", "logout bug"}, titles(services.IssueFilter{LabelID: bug}))
	s.ElementsMatch([]string{"login bug"}, titles(services.IssueFilter{LabelID: bug, Status: "Open"}), "label AND status")
	s.ElementsMatch([]string{"login bug"}, titles(services.IssueFilter{Query: "login", AssigneeID: bob.ID}), "keyword AND assignee")
	s.ElementsMatch([]string{"login bug"}, titles(services.IssueFilter{Query: "login", LabelID: bug, AssigneeID: bob.ID, Status: "Open"}), "all four")
	s.ElementsMatch([]string{"login page", "other"}, titles(services.IssueFilter{Unassigned: true}), "担当者なし")
	s.ElementsMatch([]string{"login page"}, titles(services.IssueFilter{Unassigned: true, LabelID: ui}))
	s.ElementsMatch([]string{"login page", "other"}, titles(services.IssueFilter{Unassigned: true, AssigneeID: bob.ID}), "unassigned wins over a named assignee")
	s.Empty(titles(services.IssueFilter{Status: "Closed", LabelID: ui}))
	s.Len(titles(services.IssueFilter{Status: "bogus"}), 4, "unknown status values are ignored")
	s.Empty(titles(services.IssueFilter{LabelID: "no-such-label"}))
}

func (s *Phase3Suite) TestProjectDeleteRemovesEverything() {
	alice, bob := s.user("Alice"), s.user("Bob")
	p := s.project(alice, bob)
	i := s.issue(p, alice, "t", bob.ID)
	s.Require().False(services.CreateLabel(p.ID, "L", "").Any())
	ls, _ := services.ListLabels(p.ID)
	s.Require().False(services.AttachLabel(i, ls[0].ID).Any())
	_, errs := services.AddComment(i, alice.ID, "hi")
	s.Require().False(errs.Any())
	s.False(services.UpdateIssue(i, alice.ID, "t", "", "Closed", bob.ID).Any())
	s.NoError(services.DeleteProject(p.ID))
	for _, t := range []string{"projects", "project_memberships", "issues", "comments", "labels", "issue_labels", "issue_status_histories", "notifications"} {
		s.Equal(0, s.count(`SELECT count(*) FROM `+t), t)
	}
	s.Equal(2, s.count(`SELECT count(*) FROM users`), "users are never deleted")
}
