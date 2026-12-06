package app

import (
	"context"
	"strings"
	"testing"
)

func mustLabel(t *testing.T, c *client, pid, name, color string) string {
	t.Helper()
	r := c.do("POST", "/api/projects/"+pid+"/labels", map[string]string{"name": name, "color": color})
	if r.status != 201 {
		t.Fatalf("create label %q: %d %s", name, r.status, r.raw)
	}
	return str(r.body, "id")
}

func attach(c *client, pid, iid, lid string) result {
	return c.do("POST", "/api/projects/"+pid+"/issues/"+iid+"/labels", map[string]string{"labelId": lid})
}

func TestLabelCreateValidationAndUniqueness(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	r := alice.do("POST", "/api/projects/project-main/labels", map[string]string{"name": "  バグ  ", "color": LabelPalette[0]})
	if r.status != 201 || str(r.body, "name") != "バグ" || str(r.body, "color") != LabelPalette[0] {
		t.Fatalf("create: %d %s", r.status, r.raw)
	}
	for name, in := range map[string]map[string]string{
		"duplicate":        {"name": "バグ", "color": ""},
		"case-insensitive": {"name": "Bug", "color": ""},
		"empty":            {"name": "", "color": ""},
		"whitespace":       {"name": "  　", "color": ""},
		"51 chars":         {"name": strings.Repeat("a", 51), "color": ""},
		"bad color":        {"name": "色違い", "color": "#123456"},
	} {
		if name == "case-insensitive" {
			if x := alice.do("POST", "/api/projects/project-main/labels", map[string]string{"name": "Bug"}); x.status != 201 {
				t.Fatalf("setup: %s", x.raw)
			}
			in = map[string]string{"name": "bUG"}
		}
		if x := alice.do("POST", "/api/projects/project-main/labels", in); x.status != 422 {
			t.Errorf("%s: want 422 got %d %s", name, x.status, x.raw)
		}
	}
	// 同名でも別プロジェクトなら作成できる
	bob := e.loginAs("bob@example.test")
	if x := bob.do("POST", "/api/projects/project-team-work/labels", map[string]string{"name": "バグ"}); x.status != 201 {
		t.Errorf("same name in other project: %d %s", x.status, x.raw)
	}
	if e.count(`SELECT count(*) FROM labels WHERE project_id='project-main'`) != 2 {
		t.Fatal("invalid labels were saved")
	}
	if x := alice.do("POST", "/api/projects/project-main/labels", map[string]string{"name": strings.Repeat("あ", 50)}); x.status != 201 {
		t.Errorf("50 chars: %d", x.status)
	}
}

func TestLabelAttachDetachAndProjectBoundary(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	dave := e.loginAs("dave@example.test")
	lid := mustLabel(t, alice, "project-main", "重要", LabelPalette[1])
	foreign := mustLabel(t, dave, "project-other", "他所", LabelPalette[2])

	r := attach(alice, "project-main", "issue-001", lid)
	labels, _ := r.body["labels"].([]any)
	if r.status != 200 || len(labels) != 1 {
		t.Fatalf("attach: %d %s", r.status, r.raw)
	}
	// 二重付与しても重複しない
	attach(alice, "project-main", "issue-001", lid)
	if e.count(`SELECT count(*) FROM issue_labels WHERE issue_id='issue-001'`) != 1 {
		t.Fatal("duplicate attachment")
	}
	// 他プロジェクトのラベルは付与できない
	if x := attach(alice, "project-main", "issue-001", foreign); x.status != 422 {
		t.Fatalf("foreign label: %d %s", x.status, x.raw)
	}
	if e.count(`SELECT count(*) FROM issue_labels WHERE label_id=$1`, foreign) != 0 {
		t.Fatal("foreign label attached")
	}
	// DB制約でも同一プロジェクトを保証（アプリを経由しない直接INSERTも拒否される）
	_, err := e.pool.Exec(context.Background(), `INSERT INTO issue_labels (issue_id, label_id, project_id) VALUES ('issue-001', $1, 'project-main')`, foreign)
	if err == nil {
		t.Fatal("DB allowed cross-project label attachment")
	}
	// 非メンバーは他プロジェクトのIssueにラベルを付けられない
	if x := attach(dave, "project-main", "issue-001", foreign); x.status != 404 {
		t.Fatalf("non-member attach: %d", x.status)
	}
	if x := dave.do("GET", "/api/projects/project-main/labels", nil); x.status != 404 {
		t.Fatalf("non-member list labels: %d", x.status)
	}
	// 付与はIssueの更新日時を変えない
	// 解除
	d := alice.do("DELETE", "/api/projects/project-main/issues/issue-001/labels/"+lid, nil)
	if l, _ := d.body["labels"].([]any); d.status != 200 || len(l) != 0 {
		t.Fatalf("detach: %d %s", d.status, d.raw)
	}
}

func TestLabelAttachDoesNotChangeUpdatedAt(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	lid := mustLabel(t, alice, "project-main", "x", "")
	var before, after string
	_ = e.pool.QueryRow(context.Background(), `SELECT updated_at::text FROM issues WHERE id='issue-001'`).Scan(&before)
	attach(alice, "project-main", "issue-001", lid)
	_ = e.pool.QueryRow(context.Background(), `SELECT updated_at::text FROM issues WHERE id='issue-001'`).Scan(&after)
	if before != after {
		t.Fatal("label attach changed updated_at")
	}
}

func TestLabelDeleteRemovesAttachments(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	bob := e.loginAs("bob@example.test")
	lid := mustLabel(t, alice, "project-main", "消す", "")
	keep := mustLabel(t, alice, "project-main", "残す", "")
	attach(alice, "project-main", "issue-001", lid)
	attach(alice, "project-main", "issue-002", lid)
	attach(alice, "project-main", "issue-001", keep)
	// 一般メンバーも参加者としてラベル操作できる
	if d := bob.do("DELETE", "/api/projects/project-main/labels/"+lid, nil); d.status != 200 {
		t.Fatalf("delete: %d %s", d.status, d.raw)
	}
	if e.count(`SELECT count(*) FROM issue_labels WHERE label_id=$1`, lid) != 0 {
		t.Fatal("attachments remain")
	}
	g := alice.do("GET", "/api/projects/project-main/issues/issue-001", nil)
	if l, _ := g.body["labels"].([]any); len(l) != 1 {
		t.Fatalf("remaining labels: %s", g.raw)
	}
	if x := alice.do("DELETE", "/api/projects/project-main/labels/"+lid, nil); x.status != 404 {
		t.Fatalf("delete again: %d", x.status)
	}
	// 他プロジェクトのラベルIDは削除できない
	dave := e.loginAs("dave@example.test")
	foreign := mustLabel(t, dave, "project-other", "他所", "")
	if x := alice.do("DELETE", "/api/projects/project-main/labels/"+foreign, nil); x.status != 404 {
		t.Fatalf("cross delete: %d", x.status)
	}
	if e.count(`SELECT count(*) FROM labels WHERE id=$1`, foreign) != 1 {
		t.Fatal("foreign label deleted")
	}
}

func historyOf(c *client, pid, iid string) []map[string]any {
	return c.do("GET", "/api/projects/"+pid+"/issues/"+iid+"/status-history", nil).list
}

func TestStatusHistory(t *testing.T) {
	e := newEnv(t, 3)
	if e.count(`SELECT count(*) FROM issue_status_history`) != 0 {
		t.Fatal("fixture must not backfill history")
	}
	alice := e.loginAs("alice@example.test")
	bob := e.loginAs("bob@example.test")
	put := func(c *client, status string) {
		t.Helper()
		r := c.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "サンプルIssue 005", "description": "比較用データ 005", "status": status})
		if r.status != 200 {
			t.Fatalf("put: %d %s", r.status, r.raw)
		}
	}
	// 同一状態への更新は履歴を作らない
	put(alice, "Open")
	if len(historyOf(alice, "project-main", "issue-005")) != 0 {
		t.Fatal("history created for no-op")
	}
	// タイトル変更だけでは作らない
	alice.do("PUT", "/api/projects/project-main/issues/issue-005", map[string]any{"title": "改題", "status": "Open"})
	if len(historyOf(alice, "project-main", "issue-005")) != 0 {
		t.Fatal("history created for title change")
	}
	put(alice, "Closed")
	put(bob, "Open")
	put(bob, "Open")
	h := historyOf(alice, "project-main", "issue-005")
	if len(h) != 2 {
		t.Fatalf("history len: %s", e.srv.URL)
	}
	// 新しい順: 最新は Bob の Closed → Open
	cb, _ := h[0]["changedBy"].(map[string]any)
	if h[0]["from"] != "Closed" || h[0]["to"] != "Open" || cb["id"] != "bob" || h[1]["from"] != "Open" || h[1]["to"] != "Closed" {
		t.Fatalf("history: %v", h)
	}
	if str(h[0], "changedAt") == "" {
		t.Fatal("changedAt missing")
	}
	// 作成時は履歴なし（Closedで作成しても）
	c := alice.do("POST", "/api/projects/project-main/issues", map[string]any{"title": "Closed作成", "status": "Closed"})
	if len(historyOf(alice, "project-main", str(c.body, "id"))) != 0 {
		t.Fatal("history created at creation")
	}
	// 非メンバーは履歴を見られない
	dave := e.loginAs("dave@example.test")
	if x := dave.do("GET", "/api/projects/project-main/issues/issue-005/status-history", nil); x.status != 404 {
		t.Fatalf("non-member history: %d", x.status)
	}
	// 変更者が外れても履歴は残り「元メンバー」になる
	alice.do("DELETE", "/api/projects/project-main/members/bob", nil)
	h = historyOf(alice, "project-main", "issue-005")
	if cb, _ := h[0]["changedBy"].(map[string]any); len(h) != 2 || cb["former"] != true {
		t.Fatalf("former changer: %v", h)
	}
}

func TestNotificationRules(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	bob := e.loginAs("bob@example.test")
	charlie := e.loginAs("charlie@example.test")
	post := func(c *client, iid string) {
		t.Helper()
		if r := c.do("POST", "/api/projects/project-main/issues/"+iid+"/comments", map[string]string{"body": "こんにちは"}); r.status != 201 {
			t.Fatalf("comment: %d %s", r.status, r.raw)
		}
	}
	countFor := func(uid string) int {
		return e.count(`SELECT count(*) FROM notifications WHERE recipient_id=$1`, uid)
	}
	// issue-001 の担当は Bob。担当者なしの issue-005 / 自己コメントでは通知なし。
	post(alice, "issue-005")
	post(bob, "issue-001")
	if countFor("bob") != 0 || countFor("alice") != 0 || countFor("charlie") != 0 {
		t.Fatal("notification created for unassigned issue or self comment")
	}
	// 担当者宛て: コメントごとに1件
	post(alice, "issue-001")
	post(charlie, "issue-001")
	if countFor("bob") != 2 {
		t.Fatalf("want 2 notifications for bob, got %d", countFor("bob"))
	}
	// 担当者を変えても過去通知の受信者は変わらない
	alice.do("PUT", "/api/projects/project-main/issues/issue-001", map[string]any{"title": "認証フローのログイン画面を作る", "description": "認証フローとセッションを実装する", "status": "Open", "assigneeId": "charlie"})
	if countFor("bob") != 2 || countFor("charlie") != 0 {
		t.Fatal("past notifications changed recipient")
	}
	post(alice, "issue-001")
	if countFor("charlie") != 1 {
		t.Fatal("new assignee not notified")
	}
	// 本人のみ閲覧
	bl := bob.do("GET", "/api/notifications", nil)
	if len(bl.list) != 2 || bl.list[0]["accessible"] != true || str(bl.list[0], "issueId") != "issue-001" || str(bl.list[0], "projectId") != "project-main" {
		t.Fatalf("bob's list: %s", bl.raw)
	}
	if al := alice.do("GET", "/api/notifications", nil); len(al.list) != 0 {
		t.Fatalf("alice sees others' notifications: %s", al.raw)
	}
	// 他人の通知は既読にできない（404）、本人は既読化できる
	nid := str(bl.list[0], "id")
	if x := charlie.do("POST", "/api/notifications/"+nid+"/read", nil); x.status != 404 {
		t.Fatalf("other's read: %d", x.status)
	}
	if e.count(`SELECT count(*) FROM notifications WHERE id=$1 AND read_at IS NOT NULL`, nid) != 0 {
		t.Fatal("marked read by other user")
	}
	if x := bob.do("POST", "/api/notifications/"+nid+"/read", nil); x.status != 200 {
		t.Fatalf("read: %d", x.status)
	}
	after := bob.do("GET", "/api/notifications", nil)
	read := 0
	for _, n := range after.list {
		if n["readAt"] != nil {
			read++
		}
	}
	if read != 1 {
		t.Fatalf("read count: %s", after.raw)
	}
	// コメント投稿が失敗（検証エラー）した場合は通知を作らない
	n := countFor("charlie")
	alice.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "  "})
	if countFor("charlie") != n {
		t.Fatal("notification created for rejected comment")
	}
}

func TestNotificationPrivacyAfterMemberRemoval(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	bob := e.loginAs("bob@example.test")
	alice.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "機密コメント本文"})
	alice.do("DELETE", "/api/projects/project-main/members/bob", nil)
	l := bob.do("GET", "/api/notifications", nil)
	if len(l.list) != 1 || l.list[0]["accessible"] != false {
		t.Fatalf("history kept but marked inaccessible: %s", l.raw)
	}
	for _, leak := range []string{"機密コメント本文", "認証フロー", "Issue Tracker開発", "issue-001", "project-main"} {
		if strings.Contains(l.raw, leak) {
			t.Fatalf("leaks %q: %s", leak, l.raw)
		}
	}
	// Issueへもアクセスできない
	if x := bob.do("GET", "/api/projects/project-main/issues/issue-001", nil); x.status != 404 {
		t.Fatalf("issue access: %d", x.status)
	}
}

func TestNotificationsDeletedWithIssueAndProject(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	alice.do("POST", "/api/projects/project-main/issues/issue-001/comments", map[string]string{"body": "a"})
	alice.do("POST", "/api/projects/project-main/issues/issue-002/comments", map[string]string{"body": "b"})
	lid := mustLabel(t, alice, "project-main", "L", "")
	attach(alice, "project-main", "issue-001", lid)
	alice.do("PUT", "/api/projects/project-main/issues/issue-001", map[string]any{"title": "t", "status": "Closed"})
	if e.count(`SELECT count(*) FROM notifications`) != 2 {
		t.Fatal("setup")
	}
	if r := alice.do("DELETE", "/api/projects/project-main/issues/issue-001", nil); r.status != 200 {
		t.Fatal(r.raw)
	}
	if e.count(`SELECT count(*) FROM notifications`) != 1 ||
		e.count(`SELECT count(*) FROM issue_status_history`) != 0 ||
		e.count(`SELECT count(*) FROM issue_labels`) != 0 ||
		e.count(`SELECT count(*) FROM comments WHERE issue_id='issue-001'`) != 0 {
		t.Fatal("issue delete left orphans")
	}
	if e.count(`SELECT count(*) FROM labels`) != 1 {
		t.Fatal("label must remain after issue deletion")
	}
	alice.do("PUT", "/api/projects/project-main/issues/issue-002", map[string]any{"title": "t", "status": "Closed"})
	if r := alice.do("DELETE", "/api/projects/project-main", nil); r.status != 200 {
		t.Fatal(r.raw)
	}
	for _, q := range []string{`notifications`, `labels`, `issue_labels`, `issue_status_history`, `comments`, `issues WHERE project_id='project-main'`, `project_memberships WHERE project_id='project-main'`} {
		if e.count(`SELECT count(*) FROM `+q) != 0 {
			t.Errorf("orphans remain in %s", q)
		}
	}
}

func TestCompositeSearch(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	bug := mustLabel(t, alice, "project-main", "bug", "")
	doc := mustLabel(t, alice, "project-main", "doc", "")
	for _, iid := range []string{"issue-001", "issue-002", "issue-004", "issue-005"} {
		attach(alice, "project-main", iid, bug)
	}
	attach(alice, "project-main", "issue-002", doc)
	attach(alice, "project-main", "issue-005", doc)
	// 状態: Closed は 004,008,012,016,020,024
	search := func(qs string) []string {
		t.Helper()
		r := alice.do("GET", "/api/projects/project-main/issues?"+qs, nil)
		if r.status != 200 {
			t.Fatalf("%s: %d %s", qs, r.status, r.raw)
		}
		return idsOf(r)
	}
	eq := func(name string, got []string, want ...string) {
		t.Helper()
		if strings.Join(got, ",") != strings.Join(want, ",") {
			t.Errorf("%s: got %v want %v", name, got, want)
		}
	}
	eq("status", search("status=Closed&label="+bug), "issue-004")
	eq("label", search("label="+bug), "issue-005", "issue-004", "issue-002", "issue-001")
	eq("two labels (AND)", search("label="+bug+"&label="+doc), "issue-005", "issue-002")
	eq("assignee bob + label", search("assignee=bob&label="+bug), "issue-001")
	eq("unassigned + label", search("unassigned=1&label="+bug), "issue-005")
	eq("unassigned + assignee => AND => none", search("unassigned=1&assignee=bob"))
	eq("keyword + status + assignee", search("q="+urlq("認証フロー")+"&status=Open&assignee=charlie"), "issue-002")
	eq("keyword + label", search("q="+urlq("サンプル")+"&label="+bug), "issue-005", "issue-004")
	eq("no match", search("status=Closed&assignee=bob&label="+doc))
	if n := len(search("unassigned=1")); n != 5 {
		t.Errorf("unassigned total: %d", n)
	}
	// 条件はページを跨いで維持される（Open は 25件中19件 → 1ページ目20件に満たない）
	r := alice.do("GET", "/api/projects/project-main/issues?status=Open&page=1", nil)
	if r.body["total"].(float64) != 19 || len(idsOf(r)) != 19 {
		t.Errorf("status=Open total: %v items %d", r.body["total"], len(idsOf(r)))
	}
	if x := alice.do("GET", "/api/projects/project-main/issues?status=Done", nil); x.status != 422 {
		t.Errorf("invalid status: %d", x.status)
	}
	// 他プロジェクトのラベルIDで絞り込んでも何も返らない（情報も出ない）
	dave := e.loginAs("dave@example.test")
	foreign := mustLabel(t, dave, "project-other", "他所", "")
	attach(dave, "project-other", "other-001", foreign)
	if got := search("label=" + foreign); len(got) != 0 {
		t.Errorf("foreign label filter leaked: %v", got)
	}
	// 非メンバーは複合検索でも情報を得られない
	if x := dave.do("GET", "/api/projects/project-main/issues?status=Open", nil); x.status != 404 {
		t.Errorf("non-member search: %d", x.status)
	}
}

func TestIssueListIncludesLabels(t *testing.T) {
	e := newEnv(t, 3)
	alice := e.loginAs("alice@example.test")
	lid := mustLabel(t, alice, "project-main", "表示", LabelPalette[3])
	attach(alice, "project-main", "issue-025", lid)
	r := alice.do("GET", "/api/projects/project-main/issues", nil)
	first := itemsOf(r)[0]
	ls, _ := first["labels"].([]any)
	if str(first, "id") != "issue-025" || len(ls) != 1 || ls[0].(map[string]any)["name"] != "表示" {
		t.Fatalf("labels in list: %v", first)
	}
	// ラベルなしは空配列（null にならない）
	if second := itemsOf(r)[1]; second["labels"] == nil {
		t.Fatal("labels must be [] not null")
	}
}
