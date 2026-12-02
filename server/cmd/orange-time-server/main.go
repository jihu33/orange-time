package main

import (
	"context"
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"orange-time/server/internal/api"
	"orange-time/server/internal/coordinator"
	"orange-time/server/internal/cutoff"
	"orange-time/server/internal/storage"
)

//go:embed all:webdist
var embeddedWebFS embed.FS

func main() {
	port := envOr("PORT", "8080")
	dbPath := envOr("DB_PATH", "./data/orange-time.db")
	tzName := envOr("TZ", "Asia/Shanghai")
	apiToken := os.Getenv("API_TOKEN")

	loc, err := time.LoadLocation(tzName)
	if err != nil {
		log.Printf("warning: failed to load TZ %q (%v), falling back to local", tzName, err)
		loc = time.Local
	}

	store, err := storage.Open(dbPath, loc)
	if err != nil {
		log.Fatalf("failed to open sqlite db at %s: %v", dbPath, err)
	}
	defer store.Close()

	coord := coordinator.New(store)
	sched := cutoff.NewScheduler(store, coord)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go sched.Run(ctx)

	var webFS fs.FS
	if sub, err := fs.Sub(embeddedWebFS, "webdist"); err == nil {
		webFS = sub
	}

	srv := api.NewServer(store, coord, sched, apiToken, webFS)
	httpSrv := &http.Server{
		Addr:              ":" + port,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("Orange-Time Ubuntu server listening on :%s (db=%s, tz=%s)", port, dbPath, loc.String())
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("shutting down Orange-Time server...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = httpSrv.Shutdown(shutdownCtx)
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
