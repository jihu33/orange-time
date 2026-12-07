package main

import (
	"context"
	"embed"
	"flag"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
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
	configPath := flag.String("config", "", "path to optional JSON server config file")
	flag.Parse()

	cfg, loadedPath, err := LoadServerConfig(*configPath)
	if err != nil {
		slog.Error("failed to load server config", "err", err)
		os.Exit(1)
	}

	logWriter, closeLog := setupLogWriter(cfg.LogPath)
	defer closeLog()
	logger := slog.New(slog.NewTextHandler(logWriter, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	if isAlreadyRunning(cfg.HealthCheckURL()) {
		slog.Info("Orange-Time server already running on target address, exiting cleanly", "addr", cfg.ListenAddr)
		return
	}

	var loc *time.Location
	if strings.EqualFold(cfg.TZ, "Local") {
		loc = time.Local
	} else {
		loc, err = time.LoadLocation(cfg.TZ)
		if err != nil {
			slog.Warn("failed to load timezone, falling back to local", "tz", cfg.TZ, "err", err)
			loc = time.Local
		}
	}

	store, err := storage.Open(cfg.DBPath, loc)
	if err != nil {
		slog.Error("failed to open sqlite db", "path", cfg.DBPath, "err", err)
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

	srv := api.NewServer(store, coord, sched, cfg.APIToken, webFS)
	httpSrv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		slog.Info("Orange-Time server listening",
			"addr", cfg.ListenAddr,
			"db", cfg.DBPath,
			"tz", loc.String(),
			"config", loadedPath,
		)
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

func setupLogWriter(logPath string) (io.Writer, func()) {
	if logPath == "" {
		return os.Stdout, func() {}
	}
	if err := os.MkdirAll(filepath.Dir(logPath), 0o755); err != nil {
		return os.Stdout, func() {}
	}
	f, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return os.Stdout, func() {}
	}
	return io.MultiWriter(os.Stdout, f), func() { _ = f.Close() }
}

func isAlreadyRunning(healthURL string) bool {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	resp, err := client.Get(healthURL)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}
