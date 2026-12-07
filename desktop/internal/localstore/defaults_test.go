package localstore

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDefaultClientConfigAndBootstrap(t *testing.T) {
	def := DefaultClientConfig()
	if def.ServerURL != "http://127.0.0.1:9003" {
		t.Fatalf("default ServerURL=%q want http://127.0.0.1:9003", def.ServerURL)
	}
	if def.CutoffHour != 0 || def.CutoffMinute != 0 {
		t.Fatalf("default cutoff=%02d:%02d want 00:00", def.CutoffHour, def.CutoffMinute)
	}

	dir := t.TempDir()
	path := filepath.Join(dir, "client-defaults.json")
	raw := `{"server_url":"http://127.0.0.1:9911","api_token":"tok","auto_start":false,"cutoff_hour":0,"cutoff_minute":0}`
	if err := os.WriteFile(path, []byte(raw), 0o644); err != nil {
		t.Fatalf("write defaults: %v", err)
	}

	merged := ApplyClientDefaults(def, path)
	if merged.ServerURL != "http://127.0.0.1:9911" || merged.APIToken != "tok" || merged.AutoStart {
		t.Fatalf("unexpected merged config: %+v", merged)
	}
}
