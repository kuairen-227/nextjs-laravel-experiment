package tests

import (
	"os"

	"github.com/goravel/framework/testing"

	"goravel/app/facades"
	"goravel/app/store"
	"goravel/bootstrap"
)

func init() {
	// Server-side tests run against a dedicated database so dev/e2e data is untouched.
	_ = os.Setenv("DB_DATABASE", "lg_test")
	bootstrap.Boot()
}

type TestCase struct {
	testing.TestCase
}

// ResetDB migrates a fresh schema.
func ResetDB() {
	if err := facades.Artisan().Call("migrate:fresh"); err != nil {
		panic(err)
	}
}

// Truncate empties all application tables (keeps schema).
func Truncate() {
	if err := store.DB.Insert(`TRUNCATE users, projects, project_memberships, issues, comments, labels, issue_labels, issue_status_histories, notifications RESTART IDENTITY CASCADE`); err != nil {
		panic(err)
	}
}
