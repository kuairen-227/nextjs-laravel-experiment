package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func DELETE(w http.ResponseWriter, r *http.Request) { app.MemberRemove(w, r) }
