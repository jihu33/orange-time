//go:build darwin

package osprobe

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type darwinProbe struct{}

func New() Probe {
	return &darwinProbe{}
}

func (p *darwinProbe) IdleDuration() time.Duration {
	// Read HIDIdleTime (nanoseconds) from IOKit via ioreg without requiring CGo.
	out, err := exec.Command("ioreg", "-c", "IOHIDSystem").Output()
	if err != nil {
		return 0
	}
	for _, line := range strings.Split(string(out), "\n") {
		if strings.Contains(line, `"HIDIdleTime"`) {
			parts := strings.Split(line, "=")
			if len(parts) == 2 {
				ns, err := strconv.ParseInt(strings.TrimSpace(parts[1]), 10, 64)
				if err == nil {
					return time.Duration(ns) * time.Nanosecond
				}
			}
		}
	}
	return 0
}

func (p *darwinProbe) IsMediaActive() bool {
	// Check macOS power assertions for video playback (PreventUserIdleDisplaySleep)
	// or active CoreAudio playback (coreaudiod PreventUserIdleSystemSleep).
	out, err := exec.Command("pmset", "-g", "assertions").Output()
	if err != nil {
		return false
	}
	s := string(out)
	return strings.Contains(s, "PreventUserIdleDisplaySleep    1") ||
		strings.Contains(s, "coreaudiod")
}

func (p *darwinProbe) IsSessionLocked() bool {
	out, err := exec.Command("ioreg", "-n", "Root", "-d1", "-a").Output()
	if err != nil {
		return false
	}
	return strings.Contains(string(out), "CGSSessionScreenIsLocked")
}

func (p *darwinProbe) SetClickThrough(nativeHandle uintptr, enabled bool) error {
	// Wails v3 macOS window click-through can be hooked via NSWindow.ignoresMouseEvents.
	return nil
}

func (p *darwinProbe) SetAutoStart(appName, exePath string, enabled bool) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	plistDir := filepath.Join(home, "Library", "LaunchAgents")
	plistPath := filepath.Join(plistDir, fmt.Sprintf("com.%s.desktop.plist", strings.ToLower(appName)))
	if !enabled {
		_ = exec.Command("launchctl", "unload", plistPath).Run()
		_ = os.Remove(plistPath)
		return nil
	}
	if err := os.MkdirAll(plistDir, 0o755); err != nil {
		return err
	}
	plist := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.%s.desktop</string>
  <key>ProgramArguments</key><array><string>%s</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`, strings.ToLower(appName), exePath)
	return os.WriteFile(plistPath, []byte(plist), 0o644)
}
