package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadServerConfigPrecedence(t *testing.T) {
	dir := t.TempDir()
	cfgFile := filepath.Join(dir, "server.json")
	raw := `{
		"listen_addr": "127.0.0.1:19003",
		"db_path": "/tmp/custom.db",
		"tz": "Local",
		"api_token": "file-token",
		"log_path": "/tmp/server.log"
	}`
	if err := os.WriteFile(cfgFile, []byte(raw), 0o644); err != nil {
		t.Fatalf("write config: %v", err)
	}

	t.Setenv("LISTEN_ADDR", "")
	t.Setenv("PORT", "")
	t.Setenv("DB_PATH", "")
	t.Setenv("TZ", "")
	t.Setenv("LOG_PATH", "")

	cfg, loaded, err := LoadServerConfig(cfgFile)
	if err != nil {
		t.Fatalf("LoadServerConfig: %v", err)
	}
	if loaded != cfgFile {
		t.Fatalf("loaded=%q want %q", loaded, cfgFile)
	}
	if cfg.ListenAddr != "127.0.0.1:19003" || cfg.DBPath != "/tmp/custom.db" || cfg.TZ != "Local" || cfg.APIToken != "file-token" {
		t.Fatalf("unexpected cfg: %+v", cfg)
	}
	if got := cfg.HealthCheckURL(); got != "http://127.0.0.1:19003/api/v1/health" {
		t.Fatalf("HealthCheckURL=%q", got)
	}

	// Env var overrides config file.
	t.Setenv("PORT", "9999")
	t.Setenv("DB_PATH", "/data/env.db")
	cfg2, _, err := LoadServerConfig(cfgFile)
	if err != nil {
		t.Fatalf("LoadServerConfig with env: %v", err)
	}
	if cfg2.ListenAddr != ":9999" || cfg2.DBPath != "/data/env.db" {
		t.Fatalf("env override failed: %+v", cfg2)
	}
	if got := cfg2.HealthCheckURL(); got != "http://127.0.0.1:9999/api/v1/health" {
		t.Fatalf("HealthCheckURL with :9999 = %q", got)
	}
}
