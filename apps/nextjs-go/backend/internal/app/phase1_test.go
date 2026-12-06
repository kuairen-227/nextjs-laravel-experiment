package app

import (
	"context"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"testing"
	"time"
)

func TestRegisterAutoLogin(t *testing.T) {
	e := newEnv(t, 1)
	c := e.client()
	r := c.do("POST", "/api/auth/register", map[string]string{"name": " Eve ", "email": " Eve@Example.test ", "password": "password123"})
	if r.status != http.StatusCreated {
		t.Fatalf("register: %d %s", r.status, r.raw)
	}
	if str(r.body, "name") != "Eve" || str(r.body, "email") != "Eve@Example.test" {
		t.Fatalf("not trimmed: %s", r.raw)
	}
	me := c.do("GET", "/api/auth/me", nil)
	if me.status != 200 || str(me.body, "name") != "Eve" {
		t.Fatalf("auto login failed: %d %s", me.status, me.raw)
	}
}

func TestRegisterDuplicateEmailCaseInsensitive(t *testing.T) {
	e := newEnv(t, 1)
	r := e.client().do("POST", "/api/auth/register", map[string]string{"name": "Alice2", "email": "  ALICE@example.test ", "password": "password123"})
	if r.status != http.StatusUnprocessableEntity {
		t.Fatalf("want 422, got %d %s", r.status, r.raw)
	}
	if e.count(`SELECT count(*) FROM users WHERE lower(email)='alice@example.test'`) != 1 {
		t.Fatal("duplicate user created")
	}
}

func TestRegisterValidation(t *testing.T) {
	e := newEnv(t, 1)
	long51 := strings.Repeat("あ", 51)
	cases := []struct {
		name string
		in   map[string]string
		bad  string
	}{
		{"empty name", map[string]string{"name": "", "email": "a@b.test", "password": "password123"}, "name"},
		{"whitespace name", map[string]string{"name": " 　 ", "email": "a@b.test", "password": "password123"}, "name"},
		{"name 51 chars", map[string]string{"name": long51, "email": "a@b.test", "password": "password123"}, "name"},
		{"bad email", map[string]string{"name": "X", "email": "not-an-email", "password": "password123"}, "email"},
		{"empty email", map[string]string{"name": "X", "email": " ", "password": "password123"}, "email"},
		{"short password", map[string]string{"name": "X", "email": "a@b.test", "password": "short"}, "password"},
		{"long password", map[string]string{"name": "X", "email": "a@b.test", "password": strings.Repeat("a", 129)}, "password"},
	}
	for _, tc := range cases {
		r := e.client().do("POST", "/api/auth/register", tc.in)
		if r.status != http.StatusUnprocessableEntity {
			t.Errorf("%s: want 422 got %d %s", tc.name, r.status, r.raw)
			continue
		}
		fields, _ := r.body["fields"].(map[string]any)
		if _, ok := fields[tc.bad]; !ok {
			t.Errorf("%s: no error for %s: %s", tc.name, tc.bad, r.raw)
		}
	}
	if e.count(`SELECT count(*) FROM users`) != 2 {
		t.Fatal("invalid registration changed data")
	}
	// 日本語50文字は許可（バイト数ではなく文字数で数える）
	ok := e.client().do("POST", "/api/auth/register", map[string]string{"name": strings.Repeat("あ", 50), "email": "jp@b.test", "password": "password123"})
	if ok.status != http.StatusCreated {
		t.Fatalf("50 chars should pass: %d %s", ok.status, ok.raw)
	}
}

func TestPasswordIsHashed(t *testing.T) {
	e := newEnv(t, 1)
	var h string
	if err := e.pool.QueryRow(context.Background(), `SELECT password_hash FROM users WHERE id='alice'`).Scan(&h); err != nil {
		t.Fatal(err)
	}
	if h == "DemoPass123!" || !strings.HasPrefix(h, "$2") {
		t.Fatalf("password not hashed: %q", h)
	}
}

func TestLoginSuccessAndGenericFailure(t *testing.T) {
	e := newEnv(t, 1)
	e.loginAs("alice@example.test")
	e.loginAs("ALICE@example.test") // メールは大文字小文字を区別しない

	wrongPw := e.client().do("POST", "/api/auth/login", map[string]string{"email": "alice@example.test", "password": "wrong-password"})
	unknown := e.client().do("POST", "/api/auth/login", map[string]string{"email": "nobody@example.test", "password": "wrong-password"})
	if wrongPw.status != 401 || unknown.status != 401 {
		t.Fatalf("want 401/401, got %d/%d", wrongPw.status, unknown.status)
	}
	if wrongPw.raw != unknown.raw {
		t.Fatalf("login errors reveal account existence:\n%s\n%s", wrongPw.raw, unknown.raw)
	}
}

func TestLogoutInvalidatesSession(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	old := c.cookieValue()
	if r := c.do("POST", "/api/auth/logout", nil); r.status != 200 {
		t.Fatalf("logout: %d", r.status)
	}
	if r := c.do("GET", "/api/projects", nil); r.status != 401 {
		t.Fatalf("after logout want 401, got %d", r.status)
	}
	// 旧トークンを手動で再利用しても無効
	jar, _ := cookiejar.New(nil)
	replay := &client{env: e, c: &http.Client{Jar: jar}}
	req, _ := http.NewRequest("GET", e.srv.URL+"/api/projects", nil)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: old})
	resp, err := replay.c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 401 {
		t.Fatalf("replayed token accepted: %d", resp.StatusCode)
	}
}

func TestUnauthenticatedCannotAccessProtected(t *testing.T) {
	e := newEnv(t, 1)
	c := e.client()
	for _, p := range []string{"/api/projects", "/api/projects/project-main", "/api/projects/project-main/issues", "/api/projects/project-main/issues/issue-001", "/api/auth/me"} {
		r := c.do("GET", p, nil)
		if r.status != 401 {
			t.Errorf("GET %s: want 401 got %d", p, r.status)
		}
		if strings.Contains(r.raw, "認証画面を作る") || strings.Contains(r.raw, "Issue Tracker開発") {
			t.Errorf("GET %s leaks data: %s", p, r.raw)
		}
	}
	if r := c.do("POST", "/api/projects", map[string]string{"name": "x"}); r.status != 401 {
		t.Errorf("create project unauth: %d", r.status)
	}
	if r := c.do("DELETE", "/api/projects/project-main", nil); r.status != 401 {
		t.Errorf("delete project unauth: %d", r.status)
	}
}

func TestCSRFHeaderRequired(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	r := c.doWith("POST", "/api/projects", map[string]string{"name": "csrf"}, false)
	if r.status != http.StatusForbidden {
		t.Fatalf("want 403 without header, got %d", r.status)
	}
	if e.count(`SELECT count(*) FROM projects WHERE name='csrf'`) != 0 {
		t.Fatal("project created without CSRF header")
	}
}

func TestSessionCookieAttributes(t *testing.T) {
	e := newEnv(t, 1)
	r := e.client().do("POST", "/api/auth/login", map[string]string{"email": "alice@example.test", "password": "DemoPass123!"})
	ck := r.header.Get("Set-Cookie")
	if !strings.Contains(ck, "HttpOnly") || !strings.Contains(ck, "SameSite=Lax") {
		t.Fatalf("cookie attrs: %s", ck)
	}
}

func TestCreateProjectMakesOwnerMembership(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	r := c.do("POST", "/api/projects", map[string]string{"name": "  新規PJ  ", "description": " 説明 "})
	if r.status != 201 || str(r.body, "role") != "Owner" || str(r.body, "name") != "新規PJ" {
		t.Fatalf("create: %d %s", r.status, r.raw)
	}
	id := str(r.body, "id")
	if e.count(`SELECT count(*) FROM project_memberships WHERE project_id=$1 AND user_id='alice' AND role='Owner'`, id) != 1 {
		t.Fatal("owner membership missing")
	}
	// 名前は重複可
	if r2 := c.do("POST", "/api/projects", map[string]string{"name": "新規PJ"}); r2.status != 201 {
		t.Fatalf("duplicate name should be allowed: %d", r2.status)
	}
}

func TestProjectValidation(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	before := e.count(`SELECT count(*) FROM projects`)
	for name, in := range map[string]map[string]string{
		"empty":      {"name": ""},
		"whitespace": {"name": "   　 "},
		"101 chars":  {"name": strings.Repeat("a", 101)},
		"desc 1001":  {"name": "ok", "description": strings.Repeat("あ", 1001)},
	} {
		if r := c.do("POST", "/api/projects", in); r.status != 422 {
			t.Errorf("%s: want 422 got %d", name, r.status)
		}
	}
	if e.count(`SELECT count(*) FROM projects`) != before {
		t.Fatal("invalid input changed data")
	}
	if r := c.do("POST", "/api/projects", map[string]string{"name": strings.Repeat("a", 100), "description": strings.Repeat("あ", 1000)}); r.status != 201 {
		t.Errorf("boundary should pass: %d %s", r.status, r.raw)
	}
}

func TestProjectListShowsOnlyOwn(t *testing.T) {
	e := newEnv(t, 1)
	a := e.loginAs("alice@example.test").do("GET", "/api/projects", nil)
	if len(a.list) != 1 || str(a.list[0], "id") != "project-main" || str(a.list[0], "role") != "Owner" {
		t.Fatalf("alice list: %s", a.raw)
	}
	d := e.loginAs("dave@example.test").do("GET", "/api/projects", nil)
	if len(d.list) != 1 || str(d.list[0], "id") != "project-other" {
		t.Fatalf("dave list: %s", d.raw)
	}
}

func TestProjectBoundary(t *testing.T) {
	e := newEnv(t, 1)
	alice := e.loginAs("alice@example.test")
	missing := alice.do("GET", "/api/projects/does-not-exist", nil)
	foreign := alice.do("GET", "/api/projects/project-other", nil)
	if missing.status != 404 || foreign.status != 404 || missing.raw != foreign.raw {
		t.Fatalf("not distinguishable: %d %q / %d %q", missing.status, missing.raw, foreign.status, foreign.raw)
	}
	if r := alice.do("PUT", "/api/projects/project-other", map[string]string{"name": "hacked"}); r.status != 404 {
		t.Errorf("update foreign: %d", r.status)
	}
	if r := alice.do("DELETE", "/api/projects/project-other", nil); r.status != 404 {
		t.Errorf("delete foreign: %d", r.status)
	}
	if r := alice.do("GET", "/api/projects/project-other/issues", nil); r.status != 404 || strings.Contains(r.raw, "認証フロー") {
		t.Errorf("list foreign issues: %d %s", r.status, r.raw)
	}
	if r := alice.do("POST", "/api/projects/project-other/issues", map[string]string{"title": "x"}); r.status != 404 {
		t.Errorf("create in foreign project: %d", r.status)
	}
	if e.count(`SELECT count(*) FROM projects WHERE id='project-other' AND name='別プロジェクト'`) != 1 {
		t.Fatal("foreign project modified")
	}
	if e.count(`SELECT count(*) FROM issues WHERE project_id='project-other'`) != 1 {
		t.Fatal("foreign issues modified")
	}
}

func TestIssueBoundary(t *testing.T) {
	e := newEnv(t, 1)
	alice := e.loginAs("alice@example.test")
	// 他プロジェクトのIssue IDを自分のプロジェクト経由で指定
	for _, m := range []string{"GET", "PUT", "DELETE"} {
		var body any
		if m == "PUT" {
			body = map[string]string{"title": "hacked", "status": "Closed"}
		}
		if r := alice.do(m, "/api/projects/project-main/issues/other-001", body); r.status != 404 {
			t.Errorf("%s cross-project via own project: %d", m, r.status)
		}
		if r := alice.do(m, "/api/projects/project-other/issues/other-001", body); r.status != 404 {
			t.Errorf("%s foreign project: %d", m, r.status)
		}
	}
	var title, status string
	if err := e.pool.QueryRow(context.Background(), `SELECT title, status FROM issues WHERE id='other-001'`).Scan(&title, &status); err != nil {
		t.Fatal(err)
	}
	if title != "認証フローの文書を作る" || status != "Open" {
		t.Fatalf("foreign issue changed: %s %s", title, status)
	}
}

func TestIssueCRUDAndStatus(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	r := c.do("POST", "/api/projects/project-main/issues", map[string]string{"title": "  新規Issue ", "description": "詳細"})
	if r.status != 201 || str(r.body, "status") != "Open" || str(r.body, "title") != "新規Issue" {
		t.Fatalf("create: %d %s", r.status, r.raw)
	}
	cb, _ := r.body["createdBy"].(map[string]any)
	if str(cb, "id") != "alice" {
		t.Fatalf("createdBy should be login user: %s", r.raw)
	}
	id := str(r.body, "id")
	u := c.do("PUT", "/api/projects/project-main/issues/"+id, map[string]string{"title": "更新後", "description": "詳細", "status": "Closed"})
	if u.status != 200 || str(u.body, "status") != "Closed" || str(u.body, "title") != "更新後" {
		t.Fatalf("update: %d %s", u.status, u.raw)
	}
	// 再オープン
	re := c.do("PUT", "/api/projects/project-main/issues/"+id, map[string]string{"title": "更新後", "description": "詳細", "status": "Open"})
	if re.status != 200 || str(re.body, "status") != "Open" {
		t.Fatalf("reopen: %d %s", re.status, re.raw)
	}
	g := c.do("GET", "/api/projects/project-main/issues/"+id, nil)
	if g.status != 200 || str(g.body, "title") != "更新後" {
		t.Fatalf("get: %d %s", g.status, g.raw)
	}
	l := c.do("GET", "/api/projects/project-main/issues", nil)
	if items, _ := l.body["items"].([]any); len(items) != 3 {
		t.Fatalf("list size: %s", l.raw)
	}
	if d := c.do("DELETE", "/api/projects/project-main/issues/"+id, nil); d.status != 200 {
		t.Fatalf("delete: %d", d.status)
	}
	if g := c.do("GET", "/api/projects/project-main/issues/"+id, nil); g.status != 404 {
		t.Fatalf("after delete: %d", g.status)
	}
}

func TestIssueValidationDoesNotChangeData(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	before := e.count(`SELECT count(*) FROM issues`)
	bad := []map[string]string{
		{"title": ""},
		{"title": "  　 "},
		{"title": strings.Repeat("a", 201)},
		{"title": "ok", "description": strings.Repeat("a", 5001)},
		{"title": "ok", "status": "Done"},
	}
	for i, in := range bad {
		if r := c.do("POST", "/api/projects/project-main/issues", in); r.status != 422 {
			t.Errorf("create case %d: want 422 got %d", i, r.status)
		}
	}
	if e.count(`SELECT count(*) FROM issues`) != before {
		t.Fatal("invalid create changed data")
	}
	for i, in := range bad {
		in["status"] = firstNonEmpty(in["status"], "Closed")
		if r := c.do("PUT", "/api/projects/project-main/issues/issue-001", in); r.status != 422 {
			t.Errorf("update case %d: want 422 got %d", i, r.status)
		}
	}
	var title, status string
	_ = e.pool.QueryRow(context.Background(), `SELECT title, status FROM issues WHERE id='issue-001'`).Scan(&title, &status)
	if title != "認証画面を作る" || status != "Open" {
		t.Fatalf("invalid update changed data: %s %s", title, status)
	}
	// 境界値（200 / 5000 文字）は許可
	if r := c.do("POST", "/api/projects/project-main/issues", map[string]string{"title": strings.Repeat("あ", 200), "description": strings.Repeat("a", 5000)}); r.status != 201 {
		t.Errorf("boundary: %d %s", r.status, r.raw)
	}
}

func firstNonEmpty(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func TestIssueUpdatedAtOnlyChangesOnRealChange(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	get := func() string {
		// APIは秒精度のため、マイクロ秒精度でDBの値を比較する
		var ts time.Time
		if err := e.pool.QueryRow(context.Background(), `SELECT updated_at FROM issues WHERE id='issue-001'`).Scan(&ts); err != nil {
			t.Fatal(err)
		}
		return ts.Format(time.RFC3339Nano)
	}
	t0 := get()
	// 同一内容の保存では更新日時は変わらない
	c.do("PUT", "/api/projects/project-main/issues/issue-001", map[string]string{"title": "認証画面を作る", "description": "ログイン画面", "status": "Open"})
	if get() != t0 {
		t.Fatal("updated_at changed without a change")
	}
	time.Sleep(10 * time.Millisecond)
	for _, in := range []map[string]string{
		{"title": "タイトル変更", "description": "ログイン画面", "status": "Open"},
		{"title": "タイトル変更", "description": "説明変更", "status": "Open"},
		{"title": "タイトル変更", "description": "説明変更", "status": "Closed"},
	} {
		prev := get()
		c.do("PUT", "/api/projects/project-main/issues/issue-001", in)
		if now := get(); now == prev {
			t.Fatalf("updated_at not changed for %v", in)
		}
	}
}

func TestDeleteProjectCascades(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	// 削除前に別ユーザーの子データがあるため、ここでは alice のプロジェクトだけが消える
	if r := c.do("DELETE", "/api/projects/project-main", nil); r.status != 200 {
		t.Fatalf("delete: %d %s", r.status, r.raw)
	}
	if e.count(`SELECT count(*) FROM issues WHERE project_id='project-main'`) != 0 ||
		e.count(`SELECT count(*) FROM project_memberships WHERE project_id='project-main'`) != 0 ||
		e.count(`SELECT count(*) FROM projects WHERE id='project-main'`) != 0 {
		t.Fatal("orphan data remains")
	}
	if e.count(`SELECT count(*) FROM issues WHERE project_id='project-other'`) != 1 {
		t.Fatal("other project's data was removed")
	}
	if r := c.do("GET", "/api/projects/project-main", nil); r.status != 404 {
		t.Fatalf("deleted project still visible: %d", r.status)
	}
}

func TestProjectUpdate(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	r := c.do("PUT", "/api/projects/project-main", map[string]string{"name": "改名", "description": "新しい説明"})
	if r.status != 200 || str(r.body, "name") != "改名" {
		t.Fatalf("update: %d %s", r.status, r.raw)
	}
	bad := c.do("PUT", "/api/projects/project-main", map[string]string{"name": "  "})
	if bad.status != 422 {
		t.Fatalf("blank name: %d", bad.status)
	}
	if str(c.do("GET", "/api/projects/project-main", nil).body, "name") != "改名" {
		t.Fatal("invalid update changed name")
	}
}

func TestNoInternalDetailsOnErrors(t *testing.T) {
	e := newEnv(t, 1)
	c := e.loginAs("alice@example.test")
	r := c.do("GET", "/api/nope", nil)
	if r.status != 404 {
		t.Fatalf("unknown route: %d", r.status)
	}
	bad := c.do("POST", "/api/projects", "not-an-object")
	if bad.status != 400 || strings.Contains(strings.ToLower(bad.raw), "goroutine") {
		t.Fatalf("bad json: %d %s", bad.status, bad.raw)
	}
}
