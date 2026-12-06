// Package support holds small framework-independent helpers.
package support

import (
	"crypto/rand"
	"encoding/hex"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

// JST is the display time zone (DB stores UTC).
var JST = time.FixedZone("JST", 9*60*60)

// FormatJST renders a time as "YYYY-MM-DD HH:mm" in JST.
func FormatJST(t time.Time) string { return t.In(JST).Format("2006-01-02 15:04") }

// NewID returns a random UUID-like identifier (v4 layout).
func NewID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	h := hex.EncodeToString(b)
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:]
}

// Errors maps a field name to a Japanese error message.
type Errors map[string]string

func (e Errors) Any() bool { return len(e) > 0 }

// Add records the first error for a field only.
func (e Errors) Add(field, msg string) {
	if _, ok := e[field]; !ok {
		e[field] = msg
	}
}

// Len counts Unicode characters.
func Len(s string) int { return utf8.RuneCountInString(s) }

// Required trims s and checks min..max characters (min>=1 means required).
func (e Errors) Text(field, label, raw string, min, max int) string {
	v := strings.TrimSpace(raw)
	n := Len(v)
	switch {
	case min >= 1 && n == 0:
		e.Add(field, label+"を入力してください。")
	case n < min || n > max:
		if min <= 1 {
			e.Add(field, label+"は"+itoa(max)+"文字以内で入力してください。")
		} else {
			e.Add(field, label+"は"+itoa(min)+"〜"+itoa(max)+"文字で入力してください。")
		}
	}
	return v
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}

var emailRe = regexp.MustCompile(`^[A-Za-z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$`)

// Email trims and validates an email address; returns the trimmed value.
func (e Errors) Email(field, raw string) string {
	v := strings.TrimSpace(raw)
	switch {
	case v == "":
		e.Add(field, "メールアドレスを入力してください。")
	case Len(v) > 254 || !emailRe.MatchString(v):
		e.Add(field, "メールアドレスの形式が正しくありません。")
	}
	return v
}
