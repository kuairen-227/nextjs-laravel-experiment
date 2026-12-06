package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func GET(w http.ResponseWriter, r *http.Request) { app.ProjectList(w, r) }

func POST(w http.ResponseWriter, r *http.Request) { app.ProjectCreate(w, r) }
