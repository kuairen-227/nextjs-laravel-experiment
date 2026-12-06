package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"issuetracker/internal/app"
)

func main() {
	cfg := app.LoadConfig()
	if len(os.Args) > 1 && os.Args[1] == "reset" {
		fs := flag.NewFlagSet("reset", flag.ExitOnError)
		phase := fs.Int("phase", 1, "fixture phase (1-3)")
		_ = fs.Parse(os.Args[2:])
		if err := reset(cfg, *phase); err != nil {
			log.Fatalf("reset: %v", err)
		}
		log.Printf("reset done (phase %s)", strconv.Itoa(*phase))
		return
	}
	serve(cfg)
}

func reset(cfg app.Config, phase int) error {
	ctx := context.Background()
	pool, err := app.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := app.ResetSchema(ctx, pool); err != nil {
		return err
	}
	if err := app.Migrate(ctx, pool); err != nil {
		return err
	}
	return app.Seed(ctx, pool, cfg.SeedPath, phase)
}

func serve(cfg app.Config) {
	ctx := context.Background()
	pool, err := app.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer pool.Close()
	if err := app.Migrate(ctx, pool); err != nil {
		log.Fatalf("migrate: %v", err)
	}
	srv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           app.NewServer(pool).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		sig := make(chan os.Signal, 1)
		signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
		<-sig
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(c)
	}()
	log.Printf("backend listening on %s", cfg.ListenAddr)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
