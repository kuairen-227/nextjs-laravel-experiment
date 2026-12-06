package rules

import (
	"fmt"

	"go.laravel.com/validation/rule"
)

var (
	Required = rule.Required.Message(":attribute を入力してください。")
	Email    = rule.Email.Message(":attribute の形式が正しくありません。")
)

func Max(n int) rule.Check {
	return rule.Max(n).Message(fmt.Sprintf(":attribute は%d文字以内で入力してください。", n))
}

func Min(n int) rule.Check {
	return rule.Min(n).Message(fmt.Sprintf(":attribute は%d文字以上で入力してください。", n))
}
