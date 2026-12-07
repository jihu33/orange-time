package localserver

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type serverConfigFile struct {
	ListenAddr string `json:"listen_addr"`
	Port       string `json:"port"`
	DBPath     string `json:"db_path"`
	TZ         string `json:"tz"`
	APIToken   string `json:"api_token"`
	LogPath    string `json:"log_path"`
}

// WriteLocalServerConfig creates or updates <UserConfigDir>/OrangeTime/server.json
// for local single-PC mode, returning the matching local ServerURL (http://127.0.0.1:<port>).
func WriteLocalServerConfig(port string, allowLAN bool) (string, string, error) {
	p := strings.TrimSpace(port)
	if p == "" {
		p = "9003"
	}
	n, err := strconv.Atoi(p)
	if err != nil || n < 1 || n > 65535 {
		return "", "", fmt.Errorf("无效端口号: %s", port)
	}
	p = strconv.Itoa(n)

	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		return "", "", fmt.Errorf("resolve user config dir: %w", err)
	}
	cfgDir := filepath.Join(base, "OrangeTime")
	if err := os.MkdirAll(filepath.Join(cfgDir, "server"), 0o755); err != nil {
		return "", "", err
	}
	if err := os.MkdirAll(filepath.Join(cfgDir, "logs"), 0o755); err != nil {
		return "", "", err
	}

	host := "127.0.0.1"
	if allowLAN {
		host = "0.0.0.0"
	}
	cfg := serverConfigFile{
		ListenAddr: host + ":" + p,
		Port:       p,
		DBPath:     filepath.Join(cfgDir, "server", "orange-time.db"),
		TZ:         "Local",
		APIToken:   "",
		LogPath:    filepath.Join(cfgDir, "logs", "server.log"),
	}

	srvPath := filepath.Join(cfgDir, "server.json")
	if raw, err := os.ReadFile(srvPath); err == nil {
		var existing serverConfigFile
		if json.Unmarshal(raw, &existing) == nil {
			if existing.DBPath != "" {
				cfg.DBPath = existing.DBPath
			}
			if existing.APIToken != "" {
				cfg.APIToken = existing.APIToken
			}
			if existing.TZ != "" {
				cfg.TZ = existing.TZ
			}
		}
	}

	b, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return "", "", err
	}
	b = append(b, '\n')
	if err := os.WriteFile(srvPath, b, 0o644); err != nil {
		return "", "", err
	}
	return "http://127.0.0.1:" + p, cfg.APIToken, nil
}
