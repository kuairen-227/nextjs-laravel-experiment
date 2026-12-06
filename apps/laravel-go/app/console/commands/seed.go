// Package commands holds artisan commands (evaluation fixtures).
package commands

import (
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/goravel/framework/contracts/console"
	"github.com/goravel/framework/contracts/console/command"

	"goravel/app/facades"
	"goravel/app/store"
)

// Seed loads the common fixture (docs/spec/seed-data.json) for a given phase.
// Usage: ./artisan app:seed --phase=2   (run after migrate:fresh)
type Seed struct{}

func (r *Seed) Signature() string   { return "app:seed" }
func (r *Seed) Description() string { return "Load the common experiment fixture for a phase" }
func (r *Seed) Extend() command.Extend {
	return command.Extend{Flags: []command.Flag{
		&command.IntFlag{Name: "phase", Value: 1, Usage: "fixture phase (1-3)"},
		&command.StringFlag{Name: "file", Value: "", Usage: "seed json path (default: SEED_FILE or ../../docs/spec/seed-data.json)"},
	}}
}

type seedFile struct {
	Phase1 seedPhase `json:"phase1"`
	Phase2 seedPhase `json:"phase2"`
}

type seedPhase struct {
	Users []struct {
		ID, Name, Email, Password string
	} `json:"users"`
	Projects []struct {
		ID, Name, Description, Owner string
		Members                      []string
		Issues                       []struct {
			ID          string  `json:"id"`
			Title       string  `json:"title"`
			Description string  `json:"description"`
			Status      string  `json:"status"`
			CreatedBy   string  `json:"createdBy"`
			Assignee    *string `json:"assignee"`
		} `json:"issues"`
	} `json:"projects"`
}

func (r *Seed) Handle(ctx console.Context) error {
	phase := ctx.OptionInt("phase")
	path := ctx.Option("file")
	if path == "" {
		path = os.Getenv("SEED_FILE")
	}
	if path == "" {
		path = "../../docs/spec/seed-data.json"
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var f seedFile
	if err := json.Unmarshal(raw, &f); err != nil {
		return err
	}
	data := f.Phase2 // Phase 3 starts from the Phase 2 fixture (no history backfill)
	if phase == 1 {
		data = f.Phase1
	}
	base := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)

	for i, u := range data.Users {
		hash, err := facades.Hash().Make(u.Password)
		if err != nil {
			return err
		}
		if err := store.DB.Insert(`INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
			u.ID, u.Name, u.Email, hash, base.Add(time.Duration(i)*time.Second)); err != nil {
			return err
		}
	}
	for pi, p := range data.Projects {
		pt := base.Add(time.Duration(pi) * time.Hour)
		if err := store.DB.Insert(`INSERT INTO projects (id, name, description, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
			p.ID, p.Name, p.Description, p.Owner, pt, pt); err != nil {
			return err
		}
		for _, m := range p.Members {
			role := "Member"
			if m == p.Owner {
				role = "Owner"
			}
			if err := store.DB.Insert(`INSERT INTO project_memberships (project_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)`, p.ID, m, role, pt); err != nil {
				return err
			}
		}
		for ii, is := range p.Issues {
			creator := is.CreatedBy
			if creator == "" {
				creator = p.Owner
			}
			t := base.Add(time.Duration(ii+1) * time.Minute)
			if err := store.DB.Insert(`INSERT INTO issues (id, project_id, title, description, status, created_by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				is.ID, p.ID, is.Title, is.Description, is.Status, creator, t, t); err != nil {
				return err
			}
			if err := seedAssignee(p.ID, is.ID, is.Assignee); err != nil {
				return err
			}
		}
	}
	fmt.Printf("seeded phase %d fixture\n", phase)
	return nil
}

// seedAssignee sets the assignee when the fixture has one (Phase 2+ fixtures).
func seedAssignee(projectID, issueID string, assignee *string) error {
	if assignee == nil {
		return nil
	}
	_, err := store.DB.Update(`UPDATE issues SET assignee_id = ? WHERE id = ? AND project_id = ?`, *assignee, issueID, projectID)
	return err
}
