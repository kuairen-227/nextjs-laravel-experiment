// Package app holds the shared business logic for the Go route handlers.
// All route.go files under app/api are thin adapters that call into this package;
// in production every route runs in a single Go process that shares this package.
package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"os"
	"sync"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	poolOnce sync.Once
	pool     *pgxpool.Pool
	poolErr  error
)

// DB returns the process-wide connection pool (created lazily on first use).
func DB() (*pgxpool.Pool, error) {
	poolOnce.Do(func() {
		url := os.Getenv("DATABASE_URL")
		if url == "" {
			url = "postgres://postgres:postgres@127.0.0.1:54103/nextjs_go?sslmode=disable"
		}
		cfg, err := pgxpool.ParseConfig(url)
		if err != nil {
			poolErr = err
			return
		}
		// スキーマ再作成（make reset）後も古いprepared statementに依存しない。
		cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
		cfg.MaxConns = 10
		pool, poolErr = pgxpool.NewWithConfig(context.Background(), cfg)
	})
	return pool, poolErr
}

// NewID returns a random opaque identifier.
func NewID() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
