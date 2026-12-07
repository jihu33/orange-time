//go:build darwin

package localserver

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

const macServerAgentLabel = "com.orangetime.server"

// ConfigureServerAutoStart registers or removes the macOS LaunchAgent for the bundled local server.
func ConfigureServerAutoStart(enabled bool) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	plistDir := filepath.Join(home, "Library", "LaunchAgents")
	plistPath := filepath.Join(plistDir, macServerAgentLabel+".plist")

	if !enabled {
		_ = exec.Command("launchctl", "unload", plistPath).Run()
		_ = os.Remove(plistPath)
		return nil
	}

	serverBin := findSiblingServerBinary()
	if serverBin == "" {
		return nil
	}
	if err := os.MkdirAll(plistDir, 0o755); err != nil {
		return err
	}
	plist := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key><array><string>%s</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
`, macServerAgentLabel, serverBin)
	if err := os.WriteFile(plistPath, []byte(plist), 0o644); err != nil {
		return err
	}
	_ = exec.Command("launchctl", "unload", plistPath).Run()
	_ = exec.Command("launchctl", "load", plistPath).Run()
	return nil
}
