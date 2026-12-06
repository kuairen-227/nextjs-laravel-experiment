// Package services contains the domain logic (validation, authorization, queries).
package services

import (
	"strings"

	"goravel/app/facades"
	"goravel/app/models"
	"goravel/app/store"
	"goravel/app/support"
)

// Register validates and creates a user. Returns validation errors if any.
func Register(name, email, password string) (*models.User, support.Errors) {
	errs := support.Errors{}
	name = errs.Text("name", "名前", name, 1, 50)
	email = errs.Email("email", email)
	if n := support.Len(password); n < 8 || n > 128 {
		errs.Add("password", "パスワードは8〜128文字で入力してください。")
	}
	if errs.Any() {
		return nil, errs
	}
	var existing []models.User
	if err := store.DB.Select(&existing, `SELECT * FROM users WHERE lower(email) = lower(?)`, email); err != nil {
		errs.Add("form", "登録に失敗しました。")
		return nil, errs
	}
	if len(existing) > 0 {
		errs.Add("email", "このメールアドレスは既に登録されています。")
		return nil, errs
	}
	hash, err := facades.Hash().Make(password)
	if err != nil {
		errs.Add("form", "登録に失敗しました。")
		return nil, errs
	}
	u := &models.User{ID: support.NewID(), Name: name, Email: email, PasswordHash: hash}
	if err := store.DB.Insert(`INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)`,
		u.ID, u.Name, u.Email, u.PasswordHash); err != nil {
		// Unique index race → treat as duplicate.
		errs.Add("email", "このメールアドレスは既に登録されています。")
		return nil, errs
	}
	return u, nil
}

// Authenticate returns the user for valid credentials, or nil (callers show a generic error).
func Authenticate(email, password string) *models.User {
	email = strings.TrimSpace(email)
	var users []models.User
	if err := store.DB.Select(&users, `SELECT * FROM users WHERE lower(email) = lower(?)`, email); err != nil || len(users) == 0 {
		return nil
	}
	if !facades.Hash().Check(password, users[0].PasswordHash) {
		return nil
	}
	return &users[0]
}

// FindUser loads a user by id (nil when missing).
func FindUser(id string) *models.User {
	if id == "" {
		return nil
	}
	var users []models.User
	if err := store.DB.Select(&users, `SELECT * FROM users WHERE id = ?`, id); err != nil || len(users) == 0 {
		return nil
	}
	return &users[0]
}
