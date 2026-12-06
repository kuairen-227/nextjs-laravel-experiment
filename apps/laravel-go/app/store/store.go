// Package store is a thin wrapper over the Goravel DB facade that lets queries use
// `?` placeholders (rebound to PostgreSQL `$n`).
package store

import (
	"github.com/goravel/framework/contracts/database/db"
	"github.com/jmoiron/sqlx"

	"goravel/app/facades"
)

func rb(q string) string { return sqlx.Rebind(sqlx.DOLLAR, q) }

// Executor is satisfied by both the global store and a transaction.
type Executor interface {
	Select(dest any, q string, args ...any) error
	Insert(q string, args ...any) error
	Update(q string, args ...any) (int64, error)
	Delete(q string, args ...any) (int64, error)
}

type global struct{}

// DB is the non-transactional executor.
var DB Executor = global{}

func (global) Select(dest any, q string, args ...any) error {
	return facades.DB().Select(dest, rb(q), args...)
}
func (global) Insert(q string, args ...any) error {
	_, err := facades.DB().Insert(rb(q), args...)
	return err
}
func (global) Update(q string, args ...any) (int64, error) {
	r, err := facades.DB().Update(rb(q), args...)
	if err != nil {
		return 0, err
	}
	return r.RowsAffected, nil
}
func (global) Delete(q string, args ...any) (int64, error) {
	r, err := facades.DB().Delete(rb(q), args...)
	if err != nil {
		return 0, err
	}
	return r.RowsAffected, nil
}

type txExec struct{ tx db.Tx }

func (t txExec) Select(dest any, q string, args ...any) error {
	return t.tx.Select(dest, rb(q), args...)
}
func (t txExec) Insert(q string, args ...any) error {
	_, err := t.tx.Insert(rb(q), args...)
	return err
}
func (t txExec) Update(q string, args ...any) (int64, error) {
	r, err := t.tx.Update(rb(q), args...)
	if err != nil {
		return 0, err
	}
	return r.RowsAffected, nil
}
func (t txExec) Delete(q string, args ...any) (int64, error) {
	r, err := t.tx.Delete(rb(q), args...)
	if err != nil {
		return 0, err
	}
	return r.RowsAffected, nil
}

// Transaction runs fn atomically.
func Transaction(fn func(tx Executor) error) error {
	return facades.DB().Transaction(func(tx db.Tx) error { return fn(txExec{tx}) })
}
