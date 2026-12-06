package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func GET(w http.ResponseWriter, r *http.Request) { app.ProjectGet(w, r) }

func PATCH(w http.ResponseWriter, r *http.Request) { app.ProjectUpdate(w, r) }

func DELETE(w http.ResponseWriter, r *http.Request) { app.ProjectDelete(w, r) }
