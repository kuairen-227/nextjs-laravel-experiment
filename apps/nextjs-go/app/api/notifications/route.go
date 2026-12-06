package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func GET(w http.ResponseWriter, r *http.Request) { app.NotificationList(w, r) }
