package app

import (
	"net/mail"
	"strings"
	"unicode/utf8"
)

// trimmed returns s without surrounding whitespace.
func trimmed(s string) string { return strings.TrimSpace(s) }

func runeLen(s string) int { return utf8.RuneCountInString(s) }

// checkRange validates a trimmed string against min/max Unicode characters.
func checkRange(fields map[string]string, key, label, v string, min, max int) {
	n := runeLen(v)
	switch {
	case min > 0 && n == 0:
		fields[key] = label + "を入力してください"
	case n < min || n > max:
		if min > 0 {
			fields[key] = label + "は" + itoa(min) + "〜" + itoa(max) + "文字で入力してください"
		} else {
			fields[key] = label + "は" + itoa(max) + "文字以内で入力してください"
		}
	}
}

func validEmail(s string) bool {
	if s == "" || runeLen(s) > 254 || strings.ContainsAny(s, " \t\r\n<>,;") {
		return false
	}
	a, err := mail.ParseAddress(s)
	if err != nil || a.Address != s {
		return false
	}
	at := strings.LastIndex(s, "@")
	return at > 0 && strings.Contains(s[at+1:], ".") && !strings.HasSuffix(s, ".")
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
