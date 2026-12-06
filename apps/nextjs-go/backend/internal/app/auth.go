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
	"golang.org/x/crypto/bcrypt"
)

const (
	sessionCookie = "it_session"
	sessionTTL    = 7 * 24 * time.Hour
)

type ctxKey int

const userKey ctxKey = 1

// User は認証済みユーザー。
type User struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

func userFrom(r *http.Request) User { return r.Context().Value(userKey).(User) }

func hashToken(tok string) string {
	h := sha256.Sum256([]byte(tok))
	return hex.EncodeToString(h[:])
}

func (s *Server) createSession(ctx context.Context, w http.ResponseWriter, userID string) error {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	tok := base64.RawURLEncoding.EncodeToString(raw)
	exp := time.Now().Add(sessionTTL)
	if _, err := s.db.Exec(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)`, hashToken(tok), userID, exp); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: tok, Path: "/", Expires: exp,
		HttpOnly: true, SameSite: http.SameSiteLaxMode,
	})
	return nil
}

func clearCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteLaxMode})
}

// requireAuth はセッションCookieを検証し、ユーザーをコンテキストに載せる。
func (s *Server) requireAuth(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(sessionCookie)
		if err != nil || c.Value == "" {
			unauthorized(w)
			return
		}
		var u User
		err = s.db.QueryRow(r.Context(), `
			SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
			WHERE s.token_hash=$1 AND s.expires_at > now()`, hashToken(c.Value)).Scan(&u.ID, &u.Name, &u.Email)
		if errors.Is(err, pgx.ErrNoRows) {
			clearCookie(w)
			unauthorized(w)
			return
		}
		if err != nil {
			serverError(w, err)
			return
		}
		h(w, r.WithContext(context.WithValue(r.Context(), userKey, u)))
	}
}

type registerReq struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *Server) handleRegister(w http.ResponseWriter, r *http.Request) {
	var in registerReq
	if !decodeJSON(w, r, &in) {
		return
	}
	fe := FieldErrors{}
	name := checkRequired(fe, "name", "名前", in.Name, 1, 50)
	email := strings.TrimSpace(in.Email)
	switch {
	case email == "":
		fe["email"] = "メールアドレスを入力してください。"
	case runeLen(email) > 254:
		fe["email"] = "メールアドレスは254文字以内で入力してください。"
	case !validEmail(email):
		fe["email"] = "メールアドレスの形式が正しくありません。"
	}
	// パスワードは前後空白を除去せずそのまま扱う（文字数のみ検証）。
	if n := runeLen(in.Password); n < 8 || n > 128 {
		fe["password"] = "パスワードは8〜128文字で入力してください。"
	}
	if len(fe) > 0 {
		writeValidation(w, fe)
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		// bcryptは72バイト超を拒否する。
		fe["password"] = "パスワードが長すぎます（72バイト以内）。"
		writeValidation(w, fe)
		return
	}
	id := newID("usr")
	_, err = s.db.Exec(r.Context(), `INSERT INTO users (id, name, email, password_hash) VALUES ($1,$2,$3,$4)`, id, name, email, string(hash))
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			writeValidation(w, FieldErrors{"email": "このメールアドレスは既に登録されています。"})
			return
		}
		serverError(w, err)
		return
	}
	if err := s.createSession(r.Context(), w, id); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, User{ID: id, Name: name, Email: email})
}

type loginReq struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// dummyHash は存在しないメールでもbcrypt比較時間を揃えるための値。
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("dummy-password-for-timing"), bcrypt.DefaultCost)

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var in loginReq
	if !decodeJSON(w, r, &in) {
		return
	}
	email := strings.TrimSpace(in.Email)
	var u User
	var hash string
	err := s.db.QueryRow(r.Context(), `SELECT id, name, email, password_hash FROM users WHERE lower(email)=lower($1)`, email).Scan(&u.ID, &u.Name, &u.Email, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(in.Password))
		loginFailed(w)
		return
	}
	if err != nil {
		serverError(w, err)
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		loginFailed(w)
		return
	}
	if err := s.createSession(r.Context(), w, u.ID); err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}

func loginFailed(w http.ResponseWriter) {
	writeError(w, http.StatusUnauthorized, "invalid_credentials", "メールアドレスまたはパスワードが正しくありません。")
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(sessionCookie); err == nil && c.Value != "" {
		_, _ = s.db.Exec(r.Context(), `DELETE FROM sessions WHERE token_hash=$1`, hashToken(c.Value))
	}
	clearCookie(w)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, userFrom(r))
}
