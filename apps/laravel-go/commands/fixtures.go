package commands

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"time"

	"go.laravel.com/console"
	"go.laravel.com/db"
	"go.laravel.com/hash"
	"go.laravel.com/model"

	"app/models"
)

// LoadFixtures replaces all application data with a phase of docs/spec/seed-data.json.
type LoadFixtures struct {
	phase int
	file  string
}

func (*LoadFixtures) Name() string { return "fixtures:load" }
func (*LoadFixtures) Description() string {
	return "Replace all data with the common fixture of a phase"
}

func (f *LoadFixtures) Flags(fs *flag.FlagSet) {
	fs.IntVar(&f.phase, "phase", 1, "fixture phase (1-3)")
	fs.StringVar(&f.file, "file", "../../docs/spec/seed-data.json", "path to seed-data.json")
}

type seedFile map[string]json.RawMessage

type seedData struct {
	Users []struct {
		ID, Name, Email, Password string
	} `json:"users"`
	Projects []struct {
		ID, Name, Description, Owner string
		Members                      []string
		Issues                       []struct {
			ID, Title, Description, Status string
			CreatedBy                      string  `json:"createdBy"`
			Assignee                       *string `json:"assignee"`
		}
	} `json:"projects"`
}

func (f *LoadFixtures) Run(ctx context.Context, c *console.Console) error {
	raw, err := os.ReadFile(f.file)
	if err != nil {
		return err
	}

	var file seedFile
	if err := json.Unmarshal(raw, &file); err != nil {
		return err
	}

	key := fmt.Sprintf("phase%d", min(f.phase, 2))
	var data seedData
	if err := json.Unmarshal(file[key], &data); err != nil {
		return err
	}

	err = db.Transaction(ctx, func(ctx context.Context) error {
		if _, err := db.Exec(ctx, "TRUNCATE TABLE users RESTART IDENTITY CASCADE"); err != nil {
			return err
		}

		return insertSeed(ctx, data)
	})
	if err != nil {
		return err
	}

	c.Success(fmt.Sprintf("Loaded phase %d fixture (%s)", f.phase, key))

	return nil
}

func insertSeed(ctx context.Context, data seedData) error {
	base := time.Now().UTC().Add(-24 * time.Hour).Truncate(time.Minute)
	users := map[string]int64{}

	for _, u := range data.Users {
		hashed, err := hash.Make(ctx, u.Password)
		if err != nil {
			return err
		}

		user := models.User{Name: u.Name, Email: u.Email, Password: hashed}
		if err := model.Create(ctx, &user); err != nil {
			return err
		}
		users[u.ID] = user.ID
	}

	n := 0
	for _, p := range data.Projects {
		var description *string
		if p.Description != "" {
			description = &p.Description
		}

		project := models.Project{Name: p.Name, Description: description, OwnerID: users[p.Owner]}
		if err := model.Create(ctx, &project); err != nil {
			return err
		}

		for _, m := range p.Members {
			role := models.RoleMember
			if m == p.Owner {
				role = models.RoleOwner
			}

			member := models.ProjectMember{ProjectID: project.ID, UserID: users[m], Role: role}
			if err := model.Create(ctx, &member); err != nil {
				return err
			}
		}

		for _, i := range p.Issues {
			n++
			at := base.Add(time.Duration(n) * time.Minute)
			createdBy := users[p.Owner]
			if i.CreatedBy != "" {
				createdBy = users[i.CreatedBy]
			}

			issue := models.Issue{
				ProjectID: project.ID, Title: i.Title, Status: i.Status, CreatedBy: createdBy,
				CreatedAt: at, UpdatedAt: at,
			}
			if i.Description != "" {
				issue.Description = &i.Description
			}
			if i.Assignee != nil {
				id := users[*i.Assignee]
				issue.AssigneeID = &id
			}
			if err := model.Create(ctx, &issue); err != nil {
				return err
			}
		}
	}

	return nil
}
