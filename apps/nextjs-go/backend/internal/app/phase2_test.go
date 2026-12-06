package app

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func itemsOf(r result) []map[string]any {
	raw, _ := r.body["items"].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, x := range raw {
		out = append(out, x.(map[string]any))
	}
	return out
}

func idsOf(r result) []string {
	var ids []string
	for _, it := range itemsOf(r) {
		ids = append(ids, str(it, "id"))
	}
	return ids
}

func TestOwnerAddsAndRemovesMembers(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	// Phase 2 fixture: Bob と Charlie は既にメンバー。Dave を追加して外す。
	add := alice.do("POST", "/api/projects/project-main/members", map[string]string{"email": "  DAVE@example.test "})
	if add.status != 201 || str(add.body, "role") != "Member" {
		t.Fatalf("add: %d %s", add.status, add.raw)
	}
	dave := e.loginAs("dave@example.test")
	if r := dave.do("GET", "/api/projects/project-main/issues", nil); r.status != 200 {
		t.Fatalf("new member cannot use project: %d", r.status)
	}
	if r := alice.do("DELETE", "/api/projects/project-main/members/dave", nil); r.status != 200 {
		t.Fatalf("remove: %d %s", r.status, r.raw)
	}
	if r := dave.do("GET", "/api/projects/project-main/issues", nil); r.status != 404 {
		t.Fatalf("removed member still has access: %d", r.status)
	}
	list := alice.do("GET", "/api/projects/project-main/members", nil)
	if len(list.list) != 3 || str(list.list[0], "role") != "Owner" || str(list.list[0], "id") != "alice" {
		t.Fatalf("member list: %s", list.raw)
	}
}

func TestAddMemberRejections(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	for name, email := range map[string]string{"unregistered": "ghost@example.test", "duplicate": "bob@example.test", "duplicate case": "BOB@Example.Test", "owner itself": "alice@example.test", "empty": "  "} {
		r := alice.do("POST", "/api/projects/project-main/members", map[string]string{"email": email})
		if r.status != 422 {
			t.Errorf("%s: want 422 got %d %s", name, r.status, r.raw)
		}
	}
	if e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-main'`) != 3 {
		t.Fatal("rejected add changed memberships")
	}
}

func TestOwnerCannotBeRemoved(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	if r := alice.do("DELETE", "/api/projects/project-main/members/alice", nil); r.status != 422 {
		t.Fatalf("want 422 got %d %s", r.status, r.raw)
	}
	if e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-main' AND role='Owner'`) != 1 {
		t.Fatal("owner missing")
	}
}

func TestMemberCannotManageOrEditProject(t *testing.T) {
	e := newEnv(t, 2)
	bob := e.loginAs("bob@example.test")
	if r := bob.do("POST", "/api/projects/project-main/members", map[string]string{"email": "dave@example.test"}); r.status != 403 {
		t.Errorf("member add: %d", r.status)
	}
	if r := bob.do("DELETE", "/api/projects/project-main/members/charlie", nil); r.status != 403 {
		t.Errorf("member remove: %d", r.status)
	}
	if r := bob.do("PUT", "/api/projects/project-main", map[string]string{"name": "乗っ取り"}); r.status != 403 {
		t.Errorf("member edit project: %d", r.status)
	}
	if r := bob.do("DELETE", "/api/projects/project-main", nil); r.status != 403 {
		t.Errorf("member delete project: %d", r.status)
	}
	if e.count(`SELECT count(*) FROM projects WHERE id='project-main' AND name='Issue Tracker開発'`) != 1 ||
		e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-main'`) != 3 {
		t.Fatal("member changed owner-only data")
	}
	// メンバーも一覧は閲覧できる
	if r := bob.do("GET", "/api/projects/project-main/members", nil); r.status != 200 || len(r.list) != 3 {
		t.Errorf("member list for member: %d %s", r.status, r.raw)
	}
}

func TestNonMemberCannotTouchMembers(t *testing.T) {
	e := newEnv(t, 2)
	dave := e.loginAs("dave@example.test")
	for _, c := range []struct{ m, p string }{
		{"GET", "/api/projects/project-main/members"},
		{"POST", "/api/projects/project-main/members"},
		{"DELETE", "/api/projects/project-main/members/bob"},
	} {
		var body any
		if c.m == "POST" {
			body = map[string]string{"email": "dave@example.test"}
		}
		if r := dave.do(c.m, c.p, body); r.status != 404 {
			t.Errorf("%s %s: want 404 got %d", c.m, c.p, r.status)
		}
	}
	if e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-main'`) != 3 {
		t.Fatal("non-member changed memberships")
	}
}

func TestBobCreatesUpdatesDeletesIssuesAndBoundary(t *testing.T) {
	e := newEnv(t, 2)
	bob := e.loginAs("bob@example.test")
	r := bob.do("POST", "/api/projects/project-main/issues", map[string]any{"title": "Bobの課題", "assigneeId": "charlie"})
	if r.status != 201 {
		t.Fatalf("create: %d %s", r.status, r.raw)
	}
	if cb, _ := r.body["createdBy"].(map[string]any); str(cb, "id") != "bob" {
		t.Fatalf("createdBy: %s", r.raw)
	}
	id := str(r.body, "id")
	if u := bob.do("PUT", "/api/projects/project-main/issues/"+id, map[string]any{"title": "Bobの課題2", "status": "Closed", "assigneeId": "bob"}); u.status != 200 {
		t.Fatalf("update: %d %s", u.status, u.raw)
	}
	if d := bob.do("DELETE", "/api/projects/project-main/issues/"+id, nil); d.status != 200 {
		t.Fatalf("delete: %d", d.status)
	}
	// 別プロジェクト(Dave所有)にはアクセスできない
	if g := bob.do("GET", "/api/projects/project-other/issues/other-001", nil); g.status != 404 {
		t.Errorf("cross project issue: %d", g.status)
	}
	if g := bob.do("GET", "/api/projects/project-other/issues", nil); g.status != 404 {
		t.Errorf("cross project list: %d", g.status)
	}
	// Bob は複数プロジェクトに参加できる
	list := bob.do("GET", "/api/projects", nil)
	if len(list.list) != 2 {
		t.Fatalf("bob projects: %s", list.raw)
	}
	// 所属は他プロジェクトのアクセス権を与えない（team-work 参加でも project-other は不可）
	if g := bob.do("GET", "/api/projects/project-team-work/issues", nil); g.status != 200 {
		t.Errorf("bob should access team-work: %d", g.status)
	}
}

func TestAssigneeMustBeProjectMember(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	before := e.count(`SELECT count(*) FROM issues`)
	r := alice.do("POST", "/api/projects/project-main/issues", map[string]any{"title": "x", "assigneeId": "dave"})
	if r.status != 422 {
		t.Fatalf("non-member assignee on create: %d %s", r.status, r.raw)
	}
	if e.count(`SELECT count(*) FROM issues`) != before {
		t.Fatal("rejected create changed data")
	}
	u := alice.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "サンプルIssue 005", "status": "Open", "assigneeId": "dave"})
	if u.status != 422 {
		t.Fatalf("non-member assignee on update: %d", u.status)
	}
	var a *string
	_ = e.pool.QueryRow(context.Background(), `SELECT assignee_id FROM issues WHERE id='issue-005'`).Scan(&a)
	if a != nil {
		t.Fatalf("assignee changed: %v", *a)
	}
	if ok := alice.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "サンプルIssue 005", "status": "Open", "assigneeId": "charlie"}); ok.status != 200 {
		t.Fatalf("member assignee: %d %s", ok.status, ok.raw)
	}
	// 解除
	un := alice.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "サンプルIssue 005", "status": "Open", "assigneeId": nil})
	if un.status != 200 || un.body["assignee"] != nil {
		t.Fatalf("unassign: %d %s", un.status, un.raw)
	}
}

func TestRemovingMemberKeepsWorkAndUnassigns(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	bob := e.loginAs("bob@example.test")
	c := bob.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "Bobのコメント"})
	if c.status != 201 {
		t.Fatalf("comment: %d %s", c.status, c.raw)
	}
	assigned := e.count(`SELECT count(*) FROM issues WHERE project_id='project-main' AND assignee_id='bob'`)
	if assigned == 0 {
		t.Fatal("fixture should have Bob-assigned issues")
	}
	created := e.count(`SELECT count(*) FROM issues WHERE project_id='project-main' AND created_by='bob'`)
	if r := alice.do("DELETE", "/api/projects/project-main/members/bob", nil); r.status != 200 {
		t.Fatalf("remove: %d", r.status)
	}
	if e.count(`SELECT count(*) FROM issues WHERE project_id='project-main' AND assignee_id='bob'`) != 0 {
		t.Fatal("assigned issues were not unassigned")
	}
	if e.count(`SELECT count(*) FROM issues WHERE project_id='project-main' AND created_by='bob'`) != created {
		t.Fatal("issues authored by removed member were deleted")
	}
	g := alice.do("GET", "/api/projects/project-main/issues/issue-001", nil)
	if cb, _ := g.body["createdBy"].(map[string]any); cb["former"] != true || g.body["assignee"] != nil {
		t.Fatalf("former/unassigned not reflected: %s", g.raw)
	}
	cl := alice.do("GET", "/api/projects/project-main/issues/issue-001/comments", nil)
	if len(cl.list) != 1 {
		t.Fatalf("comments: %s", cl.raw)
	}
	if au, _ := cl.list[0]["author"].(map[string]any); au["former"] != true || au["name"] != "Bob" {
		t.Fatalf("comment author not shown as former: %s", cl.raw)
	}
	// 他プロジェクト(team-work)のメンバーシップは残る
	if e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-team-work' AND user_id='bob'`) != 1 {
		t.Fatal("other membership removed")
	}
}

func TestComments(t *testing.T) {
	e := newEnv(t, 2)
	bob := e.loginAs("bob@example.test")
	charlie := e.loginAs("charlie@example.test")
	dave := e.loginAs("dave@example.test")
	var before time.Time
	_ = e.pool.QueryRow(context.Background(), `SELECT updated_at FROM issues WHERE id='issue-001'`).Scan(&before)

	r := bob.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "  最初のコメント  "})
	if r.status != 201 || str(r.body, "body") != "最初のコメント" {
		t.Fatalf("post: %d %s", r.status, r.raw)
	}
	var after time.Time
	_ = e.pool.QueryRow(context.Background(), `SELECT updated_at FROM issues WHERE id='issue-001'`).Scan(&after)
	if !before.Equal(after) {
		t.Fatal("posting a comment must not change the issue's updated_at")
	}
	l := charlie.do("GET", "/api/projects/project-main/issues/issue-001/comments", nil)
	if l.status != 200 || len(l.list) != 1 || str(l.list[0], "body") != "最初のコメント" {
		t.Fatalf("other member list: %d %s", l.status, l.raw)
	}
	// 非メンバーは閲覧・投稿不可で、存在しないものと同じ404
	for _, m := range []string{"GET", "POST"} {
		var body any
		if m == "POST" {
			body = map[string]string{"body": "侵入"}
		}
		if x := dave.do(m, "/api/projects/project-main/issues/issue-001/comments", body); x.status != 404 || strings.Contains(x.raw, "コメント") && strings.Contains(x.raw, "最初") {
			t.Errorf("non-member %s: %d %s", m, x.status, x.raw)
		}
	}
	// 他プロジェクトのIssueIDを自分のプロジェクト経由で指定
	if x := bob.do("POST", "/api/projects/project-team-work/issues/issue-001/comments", map[string]string{"body": "x"}); x.status != 404 {
		t.Errorf("cross-project comment: %d", x.status)
	}
	if x := bob.do("GET", "/api/projects/project-main/issues/no-such/comments", nil); x.status != 404 {
		t.Errorf("missing issue comments: %d", x.status)
	}
	// 検証
	n := e.count(`SELECT count(*) FROM comments`)
	for name, body := range map[string]string{"empty": "", "whitespace": " 　 ", "2001": strings.Repeat("あ", 2001)} {
		if x := bob.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": body}); x.status != 422 {
			t.Errorf("%s: %d", name, x.status)
		}
	}
	if e.count(`SELECT count(*) FROM comments`) != n {
		t.Fatal("invalid comment saved")
	}
	if x := bob.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": strings.Repeat("あ", 2000)}); x.status != 201 {
		t.Errorf("2000 chars: %d", x.status)
	}
	// 本文は生のまま保存・返却（XSSは表示側でエスケープ）
	x := bob.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "<script>alert(1)</script>"})
	if x.status != 201 || str(x.body, "body") != "<script>alert(1)</script>" {
		t.Errorf("raw body: %s", x.raw)
	}
}

func TestSearchKeywordAndBoundary(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	// 「認証フロー」は project-main の2件 + 別プロジェクト1件に存在。別プロジェクトは混入しない。
	r := alice.do("GET", "/api/projects/project-main/issues?q="+urlq("認証フロー"), nil)
	ids := idsOf(r)
	if len(ids) != 2 || ids[0] != "issue-002" || ids[1] != "issue-001" {
		t.Fatalf("search: %v %s", ids, r.raw)
	}
	for _, it := range itemsOf(r) {
		if str(it, "projectId") != "project-main" {
			t.Fatalf("leaked other project's issue: %v", it)
		}
	}
	// 説明のみに含まれる語
	if ids := idsOf(alice.do("GET", "/api/projects/project-main/issues?q="+urlq("セッション"), nil)); len(ids) != 1 || ids[0] != "issue-001" {
		t.Errorf("description search: %v", ids)
	}
	// 大文字小文字を区別しない
	if x := alice.do("GET", "/api/projects/project-main/issues?q="+urlq("ISSUE 003"), nil); len(idsOf(x)) != 1 {
		t.Errorf("case-insensitive: %s", x.raw)
	}
	// 複数語はAND
	if ids := idsOf(alice.do("GET", "/api/projects/project-main/issues?q="+urlq("認証フロー エラー"), nil)); len(ids) != 1 || ids[0] != "issue-002" {
		t.Errorf("AND: %v", ids)
	}
	if ids := idsOf(alice.do("GET", "/api/projects/project-main/issues?q="+urlq("認証フロー 存在しない語"), nil)); len(ids) != 0 {
		t.Errorf("AND no match: %v", ids)
	}
	// コメント本文は検索対象外
	alice.do("POST", "/api/projects/project-main/issues/issue-010/comments", map[string]string{"body": "コメント専用ユニーク語"})
	if x := alice.do("GET", "/api/projects/project-main/issues?q="+urlq("コメント専用ユニーク語"), nil); len(idsOf(x)) != 0 {
		t.Errorf("comments must not be searched: %s", x.raw)
	}
	// 0件
	x := alice.do("GET", "/api/projects/project-main/issues?q="+urlq("zzzz存在しない"), nil)
	if x.status != 200 || len(idsOf(x)) != 0 || x.body["total"].(float64) != 0 {
		t.Errorf("zero results: %s", x.raw)
	}
	// 空の検索語は絞り込まない
	if x := alice.do("GET", "/api/projects/project-main/issues?q=%20%20", nil); x.body["total"].(float64) != 25 {
		t.Errorf("blank q: %s", x.raw)
	}
}

func urlq(s string) string {
	return strings.NewReplacer(" ", "%20", "%", "%25", "_", "%5F", "\\", "%5C", "&", "%26", "#", "%23", "+", "%2B").Replace(s)
}

func TestSearchSymbolsAreLiteral(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	for _, title := range []string{"100% 完了", "foo_bar", "fooXbar", `back\slash`, "a+b (c)"} {
		if r := alice.do("POST", "/api/projects/project-main/issues", map[string]any{"title": title}); r.status != 201 {
			t.Fatal(r.raw)
		}
	}
	cases := map[string]int{"100%": 1, "%": 1, "foo_bar": 1, "_": 1, `\`: 1, "+b": 1, "(c)": 1, "fooXbar": 1}
	for q, want := range cases {
		x := alice.do("GET", "/api/projects/project-main/issues?q="+urlq(q), nil)
		if int(x.body["total"].(float64)) != want {
			t.Errorf("q=%q: total=%v want %d (%v)", q, x.body["total"], want, idsOf(x))
		}
	}
}

func TestPaginationAndDeterministicOrder(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	p1 := alice.do("GET", "/api/projects/project-main/issues", nil)
	p2 := alice.do("GET", "/api/projects/project-main/issues?page=2", nil)
	if len(idsOf(p1)) != 20 || len(idsOf(p2)) != 5 || p1.body["total"].(float64) != 25 || p1.body["totalPages"].(float64) != 2 {
		t.Fatalf("pages: %d/%d %s", len(idsOf(p1)), len(idsOf(p2)), p1.raw[:200])
	}
	seen := map[string]bool{}
	for _, id := range append(idsOf(p1), idsOf(p2)...) {
		if seen[id] {
			t.Fatalf("duplicate across pages: %s", id)
		}
		seen[id] = true
	}
	if len(seen) != 25 {
		t.Fatalf("missing issues: %d", len(seen))
	}
	if idsOf(p1)[0] != "issue-025" || idsOf(p2)[4] != "issue-001" {
		t.Fatalf("order (updated desc): %v %v", idsOf(p1), idsOf(p2))
	}
	// 検索条件はページを跨いで維持される（ISSUE を含むのは 003〜025 の23件 → 20 + 3）
	s1 := alice.do("GET", "/api/projects/project-main/issues?q=issue&page=1", nil)
	s2 := alice.do("GET", "/api/projects/project-main/issues?q=issue&page=2", nil)
	if len(idsOf(s1)) != 20 || len(idsOf(s2)) != 3 || s2.body["q"] != "issue" {
		t.Fatalf("search paging: %d %d %v", len(idsOf(s1)), len(idsOf(s2)), s2.body["q"])
	}
	// 範囲外ページは最終ページに丸める
	if x := alice.do("GET", "/api/projects/project-main/issues?page=99", nil); x.body["page"].(float64) != 2 {
		t.Errorf("clamp: %v", x.body["page"])
	}
	if x := alice.do("GET", "/api/projects/project-main/issues?page=abc", nil); x.body["page"].(float64) != 1 {
		t.Errorf("invalid page: %v", x.body["page"])
	}
}

func TestSameUpdatedAtUsesStableSecondaryKey(t *testing.T) {
	e := newEnv(t, 2)
	if _, err := e.pool.Exec(context.Background(), `UPDATE issues SET updated_at='2026-12-02T00:00:00Z' WHERE project_id='project-main'`); err != nil {
		t.Fatal(err)
	}
	alice := e.loginAs("alice@example.test")
	var all []string
	for p := 1; p <= 2; p++ {
		all = append(all, idsOf(alice.do("GET", fmt.Sprintf("/api/projects/project-main/issues?page=%d", p), nil))...)
	}
	if len(all) != 25 {
		t.Fatalf("len %d", len(all))
	}
	for i := 1; i < len(all); i++ {
		if all[i-1] <= all[i] {
			t.Fatalf("not strictly ordered by secondary key desc: %v", all)
		}
	}
}

func TestNonMemberSearchLeaksNothing(t *testing.T) {
	e := newEnv(t, 2)
	dave := e.loginAs("dave@example.test")
	for _, p := range []string{
		"/api/projects/project-main/issues",
		"/api/projects/project-main/issues?q=" + urlq("認証フロー"),
		"/api/projects/project-main/issues/issue-001",
		"/api/projects/project-main/issues/issue-001/comments",
	} {
		r := dave.do("GET", p, nil)
		if r.status != 404 || strings.Contains(r.raw, "認証フロー") || strings.Contains(r.raw, "issue-0") {
			t.Errorf("%s leaks: %d %s", p, r.status, r.raw)
		}
	}
	// Dave自身のプロジェクト内検索は自分のIssueだけ
	r := dave.do("GET", "/api/projects/project-other/issues?q="+urlq("認証フロー"), nil)
	if ids := idsOf(r); len(ids) != 1 || ids[0] != "other-001" {
		t.Errorf("dave search: %v", ids)
	}
}

func TestUpdatedAtChangesOnAssigneeChangeOnly(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	read := func() time.Time {
		var ts time.Time
		_ = e.pool.QueryRow(context.Background(), `SELECT updated_at FROM issues WHERE id='issue-005'`).Scan(&ts)
		return ts
	}
	t0 := read()
	// 同一内容（担当者なしのまま）→ 変わらない
	alice.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "サンプルIssue 005", "description": "比較用データ 005", "status": "Open", "assigneeId": nil})
	if !read().Equal(t0) {
		t.Fatal("updated_at changed without change")
	}
	alice.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "サンプルIssue 005", "description": "比較用データ 005", "status": "Open", "assigneeId": "bob"})
	if !read().After(t0) {
		t.Fatal("updated_at not changed on assignee change")
	}
}

func TestProjectDeleteCascadesComments(t *testing.T) {
	e := newEnv(t, 2)
	alice := e.loginAs("alice@example.test")
	alice.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "c"})
	if r := alice.do("DELETE", "/api/projects/project-main", nil); r.status != 200 {
		t.Fatal(r.raw)
	}
	if e.count(`SELECT count(*) FROM comments`) != 0 || e.count(`SELECT count(*) FROM issues WHERE project_id='project-main'`) != 0 || e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-main'`) != 0 {
		t.Fatal("orphans remain")
	}
	// 他プロジェクトは残る
	if e.count(`SELECT count(*) FROM projects`) != 2 {
		t.Fatal("other projects removed")
	}
}

func TestIssueDeleteRemovesComments(t *testing.T) {
	e := newEnv(t, 2)
	bob := e.loginAs("bob@example.test")
	bob.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "c"})
	if r := bob.do("DELETE", "/api/projects/project-main/issues/issue-001", nil); r.status != http.StatusOK {
		t.Fatal(r.raw)
	}
	if e.count(`SELECT count(*) FROM comments`) != 0 {
		t.Fatal("comments remain after issue delete")
	}
}
