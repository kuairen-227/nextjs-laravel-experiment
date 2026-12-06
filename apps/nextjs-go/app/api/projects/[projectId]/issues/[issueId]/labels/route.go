package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func PUT(w http.ResponseWriter, r *http.Request) { app.IssueLabelSet(w, r) }
