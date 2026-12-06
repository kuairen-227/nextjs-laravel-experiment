package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func GET(w http.ResponseWriter, r *http.Request) { app.LabelList(w, r) }

func POST(w http.ResponseWriter, r *http.Request) { app.LabelCreate(w, r) }
