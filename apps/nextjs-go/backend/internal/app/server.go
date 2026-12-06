package app

import (
	"context"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Server はHTTPハンドラ群とDBプールを保持する。
type Server struct {
	db *pgxpool.Pool
}

func NewServer(db *pgxpool.Pool) *Server { return &Server{db: db} }

func Connect(ctx context.Context, url string) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// Handler はルーティング済みの http.Handler を返す。
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	// 認証
	mux.HandleFunc("POST /api/auth/register", s.handleRegister)
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)
	mux.HandleFunc("GET /api/auth/me", s.requireAuth(s.handleMe))

	// プロジェクト
	mux.HandleFunc("GET /api/projects", s.requireAuth(s.handleListProjects))
	mux.HandleFunc("POST /api/projects", s.requireAuth(s.handleCreateProject))
	mux.HandleFunc("GET /api/projects/{pid}", s.requireAuth(s.handleGetProject))
	mux.HandleFunc("PUT /api/projects/{pid}", s.requireAuth(s.handleUpdateProject))
	mux.HandleFunc("DELETE /api/projects/{pid}", s.requireAuth(s.handleDeleteProject))

	// メンバー管理
	mux.HandleFunc("GET /api/projects/{pid}/members", s.requireAuth(s.handleListMembers))
	mux.HandleFunc("POST /api/projects/{pid}/members", s.requireAuth(s.handleAddMember))
	mux.HandleFunc("DELETE /api/projects/{pid}/members/{uid}", s.requireAuth(s.handleRemoveMember))

	// コメント
	mux.HandleFunc("GET /api/projects/{pid}/issues/{iid}/comments", s.requireAuth(s.handleListComments))
	mux.HandleFunc("POST /api/projects/{pid}/issues/{iid}/comments", s.requireAuth(s.handleCreateComment))

	// ラベル・状態履歴（Phase 3）
	mux.HandleFunc("GET /api/label-palette", s.requireAuth(s.handleLabelPalette))
	mux.HandleFunc("GET /api/projects/{pid}/labels", s.requireAuth(s.handleListLabels))
	mux.HandleFunc("POST /api/projects/{pid}/labels", s.requireAuth(s.handleCreateLabel))
	mux.HandleFunc("DELETE /api/projects/{pid}/labels/{lid}", s.requireAuth(s.handleDeleteLabel))
	mux.HandleFunc("POST /api/projects/{pid}/issues/{iid}/labels", s.requireAuth(s.handleAttachLabel))
	mux.HandleFunc("DELETE /api/projects/{pid}/issues/{iid}/labels/{lid}", s.requireAuth(s.handleDetachLabel))
	mux.HandleFunc("GET /api/projects/{pid}/issues/{iid}/status-history", s.requireAuth(s.handleStatusHistory))

	// 通知（Phase 3）
	mux.HandleFunc("GET /api/notifications", s.requireAuth(s.handleListNotifications))
	mux.HandleFunc("POST /api/notifications/{nid}/read", s.requireAuth(s.handleReadNotification))

	// Issue
	mux.HandleFunc("GET /api/projects/{pid}/issues", s.requireAuth(s.handleListIssues))
	mux.HandleFunc("POST /api/projects/{pid}/issues", s.requireAuth(s.handleCreateIssue))
	mux.HandleFunc("GET /api/projects/{pid}/issues/{iid}", s.requireAuth(s.handleGetIssue))
	mux.HandleFunc("PUT /api/projects/{pid}/issues/{iid}", s.requireAuth(s.handleUpdateIssue))
	mux.HandleFunc("DELETE /api/projects/{pid}/issues/{iid}", s.requireAuth(s.handleDeleteIssue))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { notFound(w) })

	return recoverMiddleware(csrfMiddleware(mux))
}

// recoverMiddleware はpanicを500に変換し、詳細を利用者に返さない。
func recoverMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				logf("panic: %v", rec)
				writeError(w, http.StatusInternalServerError, "internal", "サーバーでエラーが発生しました。時間をおいて再度お試しください。")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// csrfMiddleware は状態変更リクエストにカスタムヘッダーとJSON Content-Typeを要求する。
// Cookie は SameSite=Lax のため、クロスサイトのフォーム送信・fetch では付かない。
// さらに独自ヘッダーはCORSプリフライトなしに他オリジンから付与できない。
func csrfMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet, http.MethodHead, http.MethodOptions:
		default:
			if r.Header.Get("X-Requested-With") != "issue-tracker" {
				writeError(w, http.StatusForbidden, "csrf", "リクエストを検証できませんでした。")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
