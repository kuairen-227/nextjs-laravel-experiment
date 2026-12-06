// Command seed loads the shared fixture (docs/spec/seed-data.json) for a phase.
// It is a one-shot CLI used by `make reset`; it is not a service.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"time"

	"issuetracker/internal/app"
)

type seedIssue struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Status      string  `json:"status"`
	CreatedBy   string  `json:"createdBy"`
	Assignee    *string `json:"assignee"`
}

type seedProject struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Description string      `json:"description"`
	Owner       string      `json:"owner"`
	Members     []string    `json:"members"`
	Issues      []seedIssue `json:"issues"`
}

type seedUser struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

type seedPhase struct {
	Users    []seedUser    `json:"users"`
	Projects []seedProject `json:"projects"`
}

func main() {
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, "usage: seed <seed-data.json> <phase>")
		os.Exit(2)
	}
	phase, _ := strconv.Atoi(os.Args[2])
	if phase < 1 {
		phase = 1
	}
	if phase > 2 {
		phase = 2 // Phase 3 starts from the Phase 2 fixture (no history backfill).
	}
	raw, err := os.ReadFile(os.Args[1])
	check(err)
	var all map[string]json.RawMessage
	check(json.Unmarshal(raw, &all))
	var ph seedPhase
	check(json.Unmarshal(all["phase"+strconv.Itoa(phase)], &ph))

	db, err := app.DB()
	check(err)
	ctx := context.Background()
	hasAssignee := false
	check(db.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='issues' AND column_name='assignee_id')`).Scan(&hasAssignee))
	tx, err := db.Begin(ctx)
	check(err)
	defer tx.Rollback(ctx)
	for _, u := range ph.Users {
		h, err := app.HashPassword(u.Password)
		check(err)
		_, err = tx.Exec(ctx, `INSERT INTO users (id, name, email, password_hash) VALUES ($1,$2,$3,$4)`, u.ID, u.Name, u.Email, h)
		check(err)
	}
	now := time.Now().UTC().Truncate(time.Second)
	for _, p := range ph.Projects {
		_, err := tx.Exec(ctx, `INSERT INTO projects (id, name, description, owner_id) VALUES ($1,$2,$3,$4)`, p.ID, p.Name, p.Description, p.Owner)
		check(err)
		for _, m := range p.Members {
			role := "member"
			if m == p.Owner {
				role = "owner"
			}
			_, err = tx.Exec(ctx, `INSERT INTO project_members (project_id, user_id, role) VALUES ($1,$2,$3)`, p.ID, m, role)
			check(err)
		}
		for n, i := range p.Issues {
			creator := i.CreatedBy
			if creator == "" {
				creator = p.Owner
			}
			// issue-001 が最新、後続ほど古い（更新日時の降順で issue-001 が先頭）。
			ts := now.Add(-time.Duration(n) * time.Minute)
			if hasAssignee {
				_, err = tx.Exec(ctx, `INSERT INTO issues (id, project_id, title, description, status, created_by, assignee_id, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`, i.ID, p.ID, i.Title, i.Description, i.Status, creator, i.Assignee, ts)
			} else {
				_, err = tx.Exec(ctx, `INSERT INTO issues (id, project_id, title, description, status, created_by, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`, i.ID, p.ID, i.Title, i.Description, i.Status, creator, ts)
			}
			check(err)
		}
	}
	check(tx.Commit(ctx))
	fmt.Printf("seeded phase %d fixture: %d users, %d projects\n", phase, len(ph.Users), len(ph.Projects))
}

func check(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "seed:", err)
		os.Exit(1)
	}
}
