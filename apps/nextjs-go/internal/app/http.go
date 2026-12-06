package app

import (
	"encoding/json"
	"log"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

type apiError struct {
	Error  string            `json:"error"`
	Fields map[string]string `json:"fields,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, msg string, fields map[string]string) {
	writeJSON(w, status, apiError{Error: msg, Fields: fields})
}

func notFound(w http.ResponseWriter) { fail(w, http.StatusNotFound, "見つかりません", nil) }

func forbidden(w http.ResponseWriter) {
	fail(w, http.StatusForbidden, "この操作を行う権限がありません", nil)
}

func serverError(w http.ResponseWriter, err error) {
	log.Printf("internal error: %v", err)
	fail(w, http.StatusInternalServerError, "サーバーエラーが発生しました", nil)
}

// readJSON decodes the request body. It writes a 400 and returns false on failure.
func readJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		fail(w, http.StatusBadRequest, "リクエストの形式が正しくありません", nil)
		return false
	}
	return true
}

// Ctx is the per-request context for authenticated handlers.
type Ctx struct {
	W    http.ResponseWriter
	R    *http.Request
	DB   *pgxpool.Pool
	User User
}

func (c *Ctx) PathValue(name string) string { return c.R.PathValue(name) }

// guard applies the common protections: panic recovery, no-store caching and CSRF checks.
func guard(w http.ResponseWriter, r *http.Request) (ok bool) {
	w.Header().Set("Cache-Control", "no-store")
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return true
	}
	// CSRF: state-changing requests must be JSON sent by our own client
	// (a custom header cannot be set by cross-site forms) and the cookie is SameSite=Lax.
	ct := r.Header.Get("Content-Type")
	if r.Header.Get("X-Requested-With") != "issue-tracker" ||
		(!strings.HasPrefix(ct, "application/json") && r.ContentLength != 0) {
		fail(w, http.StatusForbidden, "不正なリクエストです", nil)
		return false
	}
	return true
}

func recoverJSON(w http.ResponseWriter) {
	if rec := recover(); rec != nil {
		log.Printf("panic: %v", rec)
		fail(w, http.StatusInternalServerError, "サーバーエラーが発生しました", nil)
	}
}

// Public wraps a handler that does not need a session.
func Public(h func(*Ctx)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		defer recoverJSON(w)
		if !guard(w, r) {
			return
		}
		db, err := DB()
		if err != nil {
			serverError(w, err)
			return
		}
		h(&Ctx{W: w, R: r, DB: db})
	}
}

// Authed wraps a handler that requires a logged-in user.
func Authed(h func(*Ctx)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		defer recoverJSON(w)
		if !guard(w, r) {
			return
		}
		db, err := DB()
		if err != nil {
			serverError(w, err)
			return
		}
		c := &Ctx{W: w, R: r, DB: db}
		u, ok, err := currentUser(r, db)
		if err != nil {
			serverError(w, err)
			return
		}
		if !ok {
			fail(w, http.StatusUnauthorized, "ログインが必要です", nil)
			return
		}
		c.User = u
		h(c)
	}
}
