package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

const sessionCookie = "session"
const sessionTTL = 14 * 24 * time.Hour

type User struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

// HashPassword hashes with bcrypt. The password is pre-hashed with SHA-256 so that
// passwords longer than bcrypt's 72-byte limit (up to 128 characters allowed) are fully used.
func HashPassword(pw string) (string, error) {
	h, err := bcrypt.GenerateFromPassword(prehash(pw), bcrypt.DefaultCost)
	return string(h), err
}

func prehash(pw string) []byte {
	sum := sha256.Sum256([]byte(pw))
	return []byte(base64.StdEncoding.EncodeToString(sum[:]))
}

var dummyHash, _ = HashPassword("dummy-password-for-timing")

func hashToken(tok string) string {
	sum := sha256.Sum256([]byte(tok))
	return hex.EncodeToString(sum[:])
}

func currentUser(r *http.Request, db *pgxpool.Pool) (User, bool, error) {
	ck, err := r.Cookie(sessionCookie)
	if err != nil || ck.Value == "" {
		return User{}, false, nil
	}
	var u User
	err = db.QueryRow(r.Context(), `
		SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > now()`, hashToken(ck.Value)).Scan(&u.ID, &u.Name, &u.Email)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, false, nil
	}
	return u, err == nil, err
}

func startSession(c *Ctx, userID string) error {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	tok := hex.EncodeToString(b)
	_, err := c.DB.Exec(c.R.Context(),
		`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		hashToken(tok), userID, time.Now().Add(sessionTTL))
	if err != nil {
		return err
	}
	http.SetCookie(c.W, &http.Cookie{
		Name: sessionCookie, Value: tok, Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, MaxAge: int(sessionTTL.Seconds()),
	})
	return nil
}

type registerReq struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

func register(c *Ctx) {
	var req registerReq
	if !readJSON(c.W, c.R, &req) {
		return
	}
	name, email := trimmed(req.Name), trimmed(req.Email)
	fields := map[string]string{}
	checkRange(fields, "name", "名前", name, 1, 50)
	if email == "" {
		fields["email"] = "メールアドレスを入力してください"
	} else if !validEmail(email) {
		fields["email"] = "メールアドレスの形式が正しくありません"
	}
	if n := runeLen(req.Password); n < 8 || n > 128 {
		fields["password"] = "パスワードは8〜128文字で入力してください"
	}
	if len(fields) > 0 {
		fail(c.W, http.StatusUnprocessableEntity, "入力内容を確認してください", fields)
		return
	}
	hash, err := HashPassword(req.Password)
	if err != nil {
		serverError(c.W, err)
		return
	}
	u := User{ID: NewID(), Name: name, Email: email}
	_, err = c.DB.Exec(c.R.Context(),
		`INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)`, u.ID, u.Name, u.Email, hash)
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			fail(c.W, http.StatusUnprocessableEntity, "このメールアドレスは既に登録されています",
				map[string]string{"email": "このメールアドレスは既に登録されています"})
			return
		}
		serverError(c.W, err)
		return
	}
	if err := startSession(c, u.ID); err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusCreated, map[string]any{"user": u})
}

type loginReq struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func login(c *Ctx) {
	var req loginReq
	if !readJSON(c.W, c.R, &req) {
		return
	}
	var u User
	var hash string
	err := c.DB.QueryRow(c.R.Context(),
		`SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)`,
		trimmed(req.Email)).Scan(&u.ID, &u.Name, &u.Email, &hash)
	found := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		serverError(c.W, err)
		return
	}
	if !found {
		hash = dummyHash
	}
	okPw := bcrypt.CompareHashAndPassword([]byte(hash), prehash(req.Password)) == nil
	if !found || !okPw {
		fail(c.W, http.StatusUnauthorized, "メールアドレスまたはパスワードが正しくありません", nil)
		return
	}
	if err := startSession(c, u.ID); err != nil {
		serverError(c.W, err)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"user": u})
}

func logout(c *Ctx) {
	if ck, err := c.R.Cookie(sessionCookie); err == nil {
		_, _ = c.DB.Exec(context.Background(), `DELETE FROM sessions WHERE token_hash = $1`, hashToken(ck.Value))
	}
	http.SetCookie(c.W, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, MaxAge: -1})
	writeJSON(c.W, http.StatusOK, map[string]any{"ok": true})
}

func me(c *Ctx) {
	u, ok, err := currentUser(c.R, c.DB)
	if err != nil {
		serverError(c.W, err)
		return
	}
	if !ok {
		fail(c.W, http.StatusUnauthorized, "ログインが必要です", nil)
		return
	}
	writeJSON(c.W, http.StatusOK, map[string]any{"user": u})
}

// Exported handlers (adapters for route.go files).
var (
	Register = Public(register)
	Login    = Public(login)
	Logout   = Public(logout)
	Me       = Public(me)
)

var _ = strings.TrimSpace
