package models

import "time"

var jst = time.FixedZone("JST", 9*60*60)

func FormatJST(t time.Time) string {
	return t.In(jst).Format("2006-01-02 15:04")
}
