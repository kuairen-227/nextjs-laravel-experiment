package app

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

type seedFile map[string]json.RawMessage

type seedPhase struct {
	Users []struct {
		ID, Name, Email, Password string
	} `json:"users"`
	Projects []struct {
		ID          string   `json:"id"`
		Name        string   `json:"name"`
		Description string   `json:"description"`
		Owner       string   `json:"owner"`
		Members     []string `json:"members"`
		Issues      []struct {
			ID          string  `json:"id"`
			Title       string  `json:"title"`
			Description string  `json:"description"`
			Status      string  `json:"status"`
			CreatedBy   string  `json:"createdBy"`
			Assignee    *string `json:"assignee"`
		} `json:"issues"`
	} `json:"projects"`
}

// SeedBase はfixtureのタイムスタンプ基準（UTC）。
var SeedBase = time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)

// Seed は共通fixture（docs/spec/seed-data.json）の該当Phaseを投入する。
// Phase 3 は Phase 2 のfixtureを使う（履歴の遡及生成はしない）。
func Seed(ctx context.Context, pool *pgxpool.Pool, path string, phase int) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("seed file: %w", err)
	}
	var f seedFile
	if err := json.Unmarshal(raw, &f); err != nil {
		return err
	}
	key := fmt.Sprintf("phase%d", min(phase, 2))
	var sp seedPhase
	if err := json.Unmarshal(f[key], &sp); err != nil {
		return fmt.Errorf("seed %s: %w", key, err)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	for _, u := range sp.Users {
		h, err := bcrypt.GenerateFromPassword([]byte(u.Password), bcrypt.DefaultCost)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO users (id, name, email, password_hash, created_at) VALUES ($1,$2,$3,$4,$5)`,
			u.ID, u.Name, u.Email, string(h), SeedBase); err != nil {
			return err
		}
	}
	for pi, p := range sp.Projects {
		pt := SeedBase.Add(time.Duration(pi) * time.Minute)
		if _, err := tx.Exec(ctx, `INSERT INTO projects (id, name, description, owner_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$5)`,
			p.ID, p.Name, p.Description, p.Owner, pt); err != nil {
			return err
		}
		for _, m := range p.Members {
			role := RoleMember
			if m == p.Owner {
				role = RoleOwner
			}
			if _, err := tx.Exec(ctx, `INSERT INTO project_memberships (project_id, user_id, role, joined_at) VALUES ($1,$2,$3,$4)`, p.ID, m, role, pt); err != nil {
				return err
			}
		}
		for ii, is := range p.Issues {
			by := is.CreatedBy
			if by == "" {
				by = p.Owner
			}
			// Issueごとに1分ずつ新しい更新日時にする（番号が大きいほど新しい）。
			it := SeedBase.Add(time.Hour + time.Duration(ii)*time.Minute)
			if err := seedIssue(ctx, tx, p.ID, by, is.ID, is.Title, is.Description, is.Status, is.Assignee, it); err != nil {
				return err
			}
		}
	}
	return tx.Commit(ctx)
}
