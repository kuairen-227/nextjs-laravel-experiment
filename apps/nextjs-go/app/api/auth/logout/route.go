package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func POST(w http.ResponseWriter, r *http.Request) { app.Logout(w, r) }
