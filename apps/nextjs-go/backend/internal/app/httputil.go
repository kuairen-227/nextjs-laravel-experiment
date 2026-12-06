package app

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// FieldErrors は入力検証エラー（フィールド名 → 日本語メッセージ）。
type FieldErrors map[string]string

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": code, "message": message})
}

func writeValidation(w http.ResponseWriter, fe FieldErrors) {
	writeJSON(w, http.StatusUnprocessableEntity, map[string]any{
		"error":   "validation",
		"message": "入力内容に誤りがあります。",
		"fields":  fe,
	})
}

func notFound(w http.ResponseWriter) {
	writeError(w, http.StatusNotFound, "not_found", "見つかりません。")
}

func unauthorized(w http.ResponseWriter) {
	writeError(w, http.StatusUnauthorized, "unauthorized", "ログインが必要です。")
}

func forbidden(w http.ResponseWriter) {
	writeError(w, http.StatusForbidden, "forbidden", "この操作を行う権限がありません。")
}

func serverError(w http.ResponseWriter, err error) {
	// スタックトレースや内部詳細は利用者に返さない。
	logf("internal error: %v", err)
	writeError(w, http.StatusInternalServerError, "internal", "サーバーでエラーが発生しました。時間をおいて再度お試しください。")
}

// decodeJSON は本文サイズを制限してJSONを読み込む。
func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil && !errors.Is(err, io.EOF) {
		writeError(w, http.StatusBadRequest, "bad_request", "リクエストの形式が正しくありません。")
		return false
	}
	return true
}

func newID(prefix string) string {
	b := make([]byte, 10)
	_, _ = rand.Read(b)
	return prefix + "_" + hex.EncodeToString(b)
}

// runeLen は前後空白を除いたUnicode文字数。
func runeLen(s string) int { return utf8.RuneCountInString(s) }

// checkRequired は必須文字列を検証する。trim済みの値を返す。
func checkRequired(fe FieldErrors, field, label, v string, min, max int) string {
	t := strings.TrimSpace(v)
	n := runeLen(t)
	if n < min {
		if min <= 1 {
			fe[field] = label + "を入力してください。"
		} else {
			fe[field] = label + "は" + itoa(min) + "文字以上で入力してください。"
		}
		return t
	}
	if n > max {
		fe[field] = label + "は" + itoa(max) + "文字以内で入力してください。"
	}
	return t
}

// checkOptional は任意文字列を検証する（空可）。
func checkOptional(fe FieldErrors, field, label, v string, max int) string {
	t := strings.TrimSpace(v)
	if runeLen(t) > max {
		fe[field] = label + "は" + itoa(max) + "文字以内で入力してください。"
	}
	return t
}

func itoa(n int) string { return strconv.Itoa(n) }

var emailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

func validEmail(s string) bool { return emailRe.MatchString(s) }

func ts(t time.Time) string { return t.UTC().Format(time.RFC3339) }
