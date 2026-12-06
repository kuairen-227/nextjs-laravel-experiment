package route

import (
	"net/http"

	"issuetracker/internal/app"
)

func GET(w http.ResponseWriter, r *http.Request) { app.MemberList(w, r) }

func POST(w http.ResponseWriter, r *http.Request) { app.MemberAdd(w, r) }
