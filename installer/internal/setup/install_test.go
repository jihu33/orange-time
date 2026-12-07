package setup

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

type mockPayloadSource struct{}

func (mockPayloadSource) HasPayloads() bool { return true }

func (mockPayloadSource) ExtractDesktop(destPath string) error {
	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return err
	}
	return os.WriteFile(destPath, []byte("mock-desktop-binary"), 0o755)
}

func (mockPayloadSource) ExtractServer(destPath string) error {
	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return err
	}
	return os.WriteFile(destPath, []byte("mock-server-binary"), 0o755)
}

func TestInstallAndUninstallEndToEnd(t *testing.T) {
	tmp := t.TempDir()
	installDir := filepath.Join(tmp, "Orange-Time")
	cfgDir := filepath.Join(tmp, "config")

	var events []ProgressEvent
	res, err := Install(InstallOptions{
		InstallDir:        installDir,
		AutoStart:         true,
		Port:              "9003",
		AllowLAN:          false,
		ConfigDirOverride: cfgDir,
		SkipOSIntegration: true,
	}, mockPayloadSource{}, func(ev ProgressEvent) {
		events = append(events, ev)
	})
	if err != nil {
		t.Fatalf("Install failed: %v", err)
	}
	if res.DashboardURL != "http://127.0.0.1:9003" {
		t.Fatalf("DashboardURL=%q want http://127.0.0.1:9003", res.DashboardURL)
	}
	if len(events) == 0 || events[len(events)-1].Percent != 100 {
		t.Fatalf("unexpected progress events: %+v", events)
	}

	// Verify binaries extracted.
	if runtime.GOOS == "windows" {
		for _, name := range []string{"orange-time.exe", "orange-time-server.exe"} {
			if _, err := os.Stat(filepath.Join(installDir, name)); err != nil {
				t.Fatalf("missing installed binary %s: %v", name, err)
			}
		}
	}

	// Verify server.json defaults.
	srvRaw, err := os.ReadFile(filepath.Join(cfgDir, "server.json"))
	if err != nil {
		t.Fatalf("read server.json: %v", err)
	}
	var srvCfg serverConfigFile
	if err := json.Unmarshal(srvRaw, &srvCfg); err != nil {
		t.Fatalf("parse server.json: %v", err)
	}
	if srvCfg.ListenAddr != "127.0.0.1:9003" || srvCfg.TZ != "Local" || srvCfg.APIToken != "" {
		t.Fatalf("unexpected server.json: %+v", srvCfg)
	}

	// Verify client-defaults.json connects to local server with 00:00 cutoff.
	cliRaw, err := os.ReadFile(filepath.Join(cfgDir, "client-defaults.json"))
	if err != nil {
		t.Fatalf("read client-defaults.json: %v", err)
	}
	var cliCfg clientDefaultsFile
	if err := json.Unmarshal(cliRaw, &cliCfg); err != nil {
		t.Fatalf("parse client-defaults.json: %v", err)
	}
	if cliCfg.ServerURL != "http://127.0.0.1:9003" || cliCfg.CutoffHour != 0 || cliCfg.CutoffMinute != 0 || !cliCfg.AutoStart {
		t.Fatalf("unexpected client-defaults.json: %+v", cliCfg)
	}

	// Uninstall keeping user data.
	if err := Uninstall(UninstallOptions{
		InstallDir:        installDir,
		RemoveUserData:    false,
		ConfigDirOverride: cfgDir,
		SkipOSIntegration: true,
	}, nil); err != nil {
		t.Fatalf("Uninstall failed: %v", err)
	}
	if _, err := os.Stat(installDir); !os.IsNotExist(err) {
		t.Fatalf("expected installDir removed, got err=%v", err)
	}
	if _, err := os.Stat(filepath.Join(cfgDir, "server.json")); err != nil {
		t.Fatalf("expected user data preserved when RemoveUserData=false: %v", err)
	}
}
