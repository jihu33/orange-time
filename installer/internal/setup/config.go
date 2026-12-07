package setup

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type serverConfigFile struct {
	ListenAddr string `json:"listen_addr"`
	Port       string `json:"port"`
	DBPath     string `json:"db_path"`
	TZ         string `json:"tz"`
	APIToken   string `json:"api_token"`
	LogPath    string `json:"log_path"`
}

type clientDefaultsFile struct {
	ServerURL    string `json:"server_url"`
	APIToken     string `json:"api_token"`
	AutoStart    bool   `json:"auto_start"`
	CutoffHour   int    `json:"cutoff_hour"`
	CutoffMinute int    `json:"cutoff_minute"`
}

// UserDataDir returns <UserConfigDir>/OrangeTime where both desktop and server store local state.
func UserDataDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		return "", fmt.Errorf("resolve user config dir: %w", err)
	}
	return filepath.Join(base, "OrangeTime"), nil
}

// ValidatePort checks that port is a valid TCP port string (1-65535), returning "9003" if empty.
func ValidatePort(port string) (string, error) {
	p := strings.TrimSpace(port)
	if p == "" {
		return "9003", nil
	}
	n, err := strconv.Atoi(p)
	if err != nil || n < 1 || n > 65535 {
		return "", fmt.Errorf("无效端口号 %q（请输入 1-65535 之间的数字）", port)
	}
	return strconv.Itoa(n), nil
}

// WriteDefaultConfigs writes paired server.json, client-defaults.json, and install-manifest.json
// into cfgDir so the desktop app and local server connect out of the box with 00:00 cutoff.
func WriteDefaultConfigs(cfgDir string, opts InstallOptions) error {
	if err := os.MkdirAll(filepath.Join(cfgDir, "server"), 0o755); err != nil {
		return fmt.Errorf("create server data dir: %w", err)
	}
	if err := os.MkdirAll(filepath.Join(cfgDir, "logs"), 0o755); err != nil {
		return fmt.Errorf("create logs dir: %w", err)
	}

	port, err := ValidatePort(opts.Port)
	if err != nil {
		return err
	}

	host := "127.0.0.1"
	if opts.AllowLAN {
		host = "0.0.0.0"
	}

	srvCfg := serverConfigFile{
		ListenAddr: host + ":" + port,
		Port:       port,
		DBPath:     filepath.Join(cfgDir, "server", "orange-time.db"),
		TZ:         "Local",
		APIToken:   "",
		LogPath:    filepath.Join(cfgDir, "logs", "server.log"),
	}

	// Preserve existing db_path and api_token on upgrade if server.json already exists.
	srvCfgPath := filepath.Join(cfgDir, "server.json")
	if raw, err := os.ReadFile(srvCfgPath); err == nil {
		var existing serverConfigFile
		if json.Unmarshal(raw, &existing) == nil {
			if existing.DBPath != "" {
				srvCfg.DBPath = existing.DBPath
			}
			if existing.APIToken != "" {
				srvCfg.APIToken = existing.APIToken
			}
			if existing.TZ != "" {
				srvCfg.TZ = existing.TZ
			}
		}
	}

	if err := writeJSONFile(srvCfgPath, srvCfg); err != nil {
		return fmt.Errorf("write server.json: %w", err)
	}

	clientDefaults := clientDefaultsFile{
		ServerURL:    "http://127.0.0.1:" + port,
		APIToken:     srvCfg.APIToken,
		AutoStart:    opts.AutoStart,
		CutoffHour:   0,
		CutoffMinute: 0,
	}
	if err := writeJSONFile(filepath.Join(cfgDir, "client-defaults.json"), clientDefaults); err != nil {
		return fmt.Errorf("write client-defaults.json: %w", err)
	}

	manifest := InstallManifest{
		InstallDir:  opts.InstallDir,
		Port:        port,
		AllowLAN:    opts.AllowLAN,
		AutoStart:   opts.AutoStart,
		InstalledAt: time.Now().UTC().Format(time.RFC3339),
	}
	if err := writeJSONFile(filepath.Join(cfgDir, "install-manifest.json"), manifest); err != nil {
		return fmt.Errorf("write install-manifest.json: %w", err)
	}

	return nil
}

// ReadManifest loads the saved installation manifest if present.
func ReadManifest(cfgDir string) (*InstallManifest, error) {
	raw, err := os.ReadFile(filepath.Join(cfgDir, "install-manifest.json"))
	if err != nil {
		return nil, err
	}
	var m InstallManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	return &m, nil
}

func writeJSONFile(path string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	return os.WriteFile(path, b, 0o644)
}
