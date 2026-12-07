package localserver

import (
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// IsLocalServerURL reports whether rawURL points to the local machine.
func IsLocalServerURL(rawURL string) bool {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Host == "" {
		return false
	}
	h := strings.ToLower(u.Hostname())
	return h == "127.0.0.1" || h == "localhost" || h == "::1"
}

// EnsureRunning checks if the local orange-time-server is reachable when serverURL
// points to localhost; if not, it silently launches the sibling server binary.
func EnsureRunning(serverURL string) {
	if !IsLocalServerURL(serverURL) {
		return
	}
	healthURL := strings.TrimRight(strings.TrimSpace(serverURL), "/") + "/api/v1/health"
	if probeHealth(healthURL) {
		return
	}

	serverBin := findSiblingServerBinary()
	if serverBin == "" {
		return
	}

	cmd := exec.Command(serverBin)
	cmd.Dir = filepath.Dir(serverBin)
	configureDetached(cmd)
	if err := cmd.Start(); err != nil {
		slog.Warn("auto-start local server failed", "bin", serverBin, "err", err)
		return
	}
	_ = cmd.Process.Release()

	// Briefly wait for the local HTTP server to become ready so initial WS connects smoothly.
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if probeHealth(healthURL) {
			slog.Info("local orange-time-server started", "bin", serverBin)
			return
		}
		time.Sleep(150 * time.Millisecond)
	}
}

func findSiblingServerBinary() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	dir := filepath.Dir(exe)
	name := "orange-time-server"
	if runtime.GOOS == "windows" {
		name = "orange-time-server.exe"
	}
	candidate := filepath.Join(dir, name)
	if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
		return candidate
	}
	return ""
}

func probeHealth(healthURL string) bool {
	client := &http.Client{Timeout: 500 * time.Millisecond}
	resp, err := client.Get(healthURL)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}
