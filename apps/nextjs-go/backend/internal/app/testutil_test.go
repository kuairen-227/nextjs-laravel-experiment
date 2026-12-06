package app

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

const seedPath = "../../../../../docs/spec/seed-data.json"

var (
	poolOnce sync.Once
	testPool *pgxpool.Pool
)

func testDBURL() string {
	if v := os.Getenv("TEST_DATABASE_URL"); v != "" {
		return v
	}
	return "postgres://ng:ng_dev_password@127.0.0.1:15301/ng_test?sslmode=disable"
}

// testEnv は専用DB（ng_test）をPhaseのfixtureで初期化し、HTTPサーバーを立てる。
type testEnv struct {
	t    *testing.T
	pool *pgxpool.Pool
	srv  *httptest.Server
}

func newEnv(t *testing.T, phase int) *testEnv {
	t.Helper()
	ctx := context.Background()
	poolOnce.Do(func() {
		p, err := Connect(ctx, testDBURL())
		if err != nil {
			t.Fatalf("test db: %v", err)
		}
		testPool = p
	})
	if err := ResetSchema(ctx, testPool); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(ctx, testPool); err != nil {
		t.Fatal(err)
	}
	if err := Seed(ctx, testPool, seedPath, phase); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(NewServer(testPool).Handler())
	t.Cleanup(srv.Close)
	return &testEnv{t: t, pool: testPool, srv: srv}
}

// client はCookieを保持するテスト用HTTPクライアント。
type client struct {
	env *testEnv
	c   *http.Client
}

func (e *testEnv) client() *client {
	jar, _ := cookiejar.New(nil)
	return &client{env: e, c: &http.Client{Jar: jar}}
}

func (e *testEnv) loginAs(email string) *client {
	cl := e.client()
	res := cl.do("POST", "/api/auth/login", map[string]string{"email": email, "password": "DemoPass123!"})
	if res.status != 200 {
		e.t.Fatalf("login %s: %d %s", email, res.status, res.raw)
	}
	return cl
}

type result struct {
	status int
	raw    string
	body   map[string]any
	list   []map[string]any
	header http.Header
}

func (c *client) do(method, path string, body any) result {
	return c.doWith(method, path, body, true)
}

func (c *client) doWith(method, path string, body any, csrf bool) result {
	c.env.t.Helper()
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, c.env.srv.URL+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if csrf {
		req.Header.Set("X-Requested-With", "issue-tracker")
	}
	resp, err := c.c.Do(req)
	if err != nil {
		c.env.t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	r := result{status: resp.StatusCode, raw: string(raw), header: resp.Header}
	_ = json.Unmarshal(raw, &r.body)
	_ = json.Unmarshal(raw, &r.list)
	return r
}

func (c *client) cookieValue() string {
	u, _ := url.Parse(c.env.srv.URL)
	for _, ck := range c.c.Jar.Cookies(u) {
		if ck.Name == sessionCookie {
			return ck.Value
		}
	}
	return ""
}

func (e *testEnv) count(query string, args ...any) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), query, args...).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func str(m map[string]any, k string) string {
	s, _ := m[k].(string)
	return s
}
