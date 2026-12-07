package main

import (
	"encoding/json"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
)

// ServerConfig holds runtime settings for orange-time-server.
// Precedence: environment variables > config JSON file > built-in defaults.
type ServerConfig struct {
	ListenAddr string `json:"listen_addr,omitempty"`
	Port       string `json:"port,omitempty"`
	DBPath     string `json:"db_path,omitempty"`
	TZ         string `json:"tz,omitempty"`
	APIToken   string `json:"api_token,omitempty"`
	LogPath    string `json:"log_path,omitempty"`
}

func defaultLocalConfigPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		return ""
	}
	return filepath.Join(cfgDir, "OrangeTime", "server.json")
}

func LoadServerConfig(configFlag string) (ServerConfig, string, error) {
	cfg := ServerConfig{
		Port:   "9003",
		DBPath: "./data/orange-time.db",
		TZ:     "Asia/Shanghai",
	}

	var loadedPath string
	if configFlag != "" {
		if err := readConfigFile(configFlag, &cfg); err != nil {
			return cfg, "", err
		}
		loadedPath = configFlag
	} else if os.Getenv("DB_PATH") == "" && os.Getenv("PORT") == "" && os.Getenv("LISTEN_ADDR") == "" {
		if p := defaultLocalConfigPath(); p != "" {
			if _, err := os.Stat(p); err == nil {
				if err := readConfigFile(p, &cfg); err != nil {
					return cfg, "", err
				}
				loadedPath = p
			}
		}
	}

	// Environment variable overrides always take precedence (preserves Docker/Linux workflows).
	if v := os.Getenv("LISTEN_ADDR"); v != "" {
		cfg.ListenAddr = v
	}
	if v := os.Getenv("PORT"); v != "" {
		cfg.Port = v
		if os.Getenv("LISTEN_ADDR") == "" {
			cfg.ListenAddr = ":" + v
		}
	}
	if v := os.Getenv("DB_PATH"); v != "" {
		cfg.DBPath = v
	}
	if v := os.Getenv("TZ"); v != "" {
		cfg.TZ = v
	}
	if v, ok := os.LookupEnv("API_TOKEN"); ok {
		cfg.APIToken = v
	}
	if v := os.Getenv("LOG_PATH"); v != "" {
		cfg.LogPath = v
	}

	if cfg.Port == "" {
		cfg.Port = "9003"
	}
	if cfg.ListenAddr == "" {
		cfg.ListenAddr = ":" + cfg.Port
	}
	if cfg.DBPath == "" {
		cfg.DBPath = "./data/orange-time.db"
	}
	if cfg.TZ == "" {
		cfg.TZ = "Local"
	}
	return cfg, loadedPath, nil
}

func readConfigFile(path string, cfg *ServerConfig) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("read server config %s: %w", path, err)
	}
	var fileCfg ServerConfig
	if err := json.Unmarshal(data, &fileCfg); err != nil {
		return fmt.Errorf("parse server config %s: %w", path, err)
	}
	if fileCfg.ListenAddr != "" {
		cfg.ListenAddr = fileCfg.ListenAddr
	}
	if fileCfg.Port != "" {
		cfg.Port = fileCfg.Port
	}
	if fileCfg.DBPath != "" {
		cfg.DBPath = fileCfg.DBPath
	}
	if fileCfg.TZ != "" {
		cfg.TZ = fileCfg.TZ
	}
	if fileCfg.APIToken != "" {
		cfg.APIToken = fileCfg.APIToken
	}
	if fileCfg.LogPath != "" {
		cfg.LogPath = fileCfg.LogPath
	}
	return nil
}

func (c ServerConfig) HealthCheckURL() string {
	host, port, err := net.SplitHostPort(c.ListenAddr)
	if err != nil {
		port = strings.TrimPrefix(c.ListenAddr, ":")
		if port == "" {
			port = c.Port
		}
		host = "127.0.0.1"
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}
	return fmt.Sprintf("http://%s/api/v1/health", net.JoinHostPort(host, port))
}
