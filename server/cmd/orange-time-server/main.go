package main

import (
	"context"
	"embed"
	"io/fs"
	"log/slog"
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
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	port := envOr("PORT", "9003")
	dbPath := envOr("DB_PATH", "./data/orange-time.db")
	tzName := envOr("TZ", "Asia/Shanghai")
	apiToken := os.Getenv("API_TOKEN")

	loc, err := time.LoadLocation(tzName)
	if err != nil {
		slog.Warn("failed to load timezone, falling back to local", "tz", tzName, "err", err)
		loc = time.Local
	}

	store, err := storage.Open(dbPath, loc)
	if err != nil {
		slog.Error("failed to open sqlite db", "path", dbPath, "err", err)
		os.Exit(1)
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
		slog.Info("Orange-Time server listening", "port", port, "db", dbPath, "tz", loc.String())
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("http server fatal error", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	slog.Info("shutting down Orange-Time server")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := httpSrv.Shutdown(shutdownCtx); err != nil {
		slog.Error("graceful shutdown error", "err", err)
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
