//go:build darwin

package setup

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

const (
	macServerAgentLabel  = "com.orangetime.server"
	macDesktopAgentLabel = "com.orangetime.desktop"
)

type installedPaths struct {
	AppBundle  string
	DesktopBin string
	ServerBin  string
}

func checkOSCompatibility() (bool, string) {
	return true, ""
}

func defaultInstallDir() string {
	// Prefer /Applications/Orange-Time when writable; otherwise fall back to ~/Applications/Orange-Time.
	if err := ensureDirWritable("/Applications"); err == nil {
		return "/Applications/Orange-Time"
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, "Applications", "Orange-Time")
	}
	return "/Applications/Orange-Time"
}

func stopRunningProcesses() {
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		dir := filepath.Join(home, "Library", "LaunchAgents")
		_ = exec.Command("launchctl", "unload", filepath.Join(dir, macServerAgentLabel+".plist")).Run()
		_ = exec.Command("launchctl", "unload", filepath.Join(dir, macDesktopAgentLabel+".plist")).Run()
	}
	_ = exec.Command("pkill", "-x", "orange-time").Run()
	_ = exec.Command("pkill", "-x", "orange-time-server").Run()
	time.Sleep(350 * time.Millisecond)
}

func installBinaries(installDir string, src PayloadSource) (installedPaths, error) {
	appBundle := filepath.Join(installDir, "Orange-Time.app")
	macosDir := filepath.Join(appBundle, "Contents", "MacOS")
	resDir := filepath.Join(appBundle, "Contents", "Resources")

	if err := os.MkdirAll(macosDir, 0o755); err != nil {
		return installedPaths{}, fmt.Errorf("create app bundle dir: %w", err)
	}
	if err := os.MkdirAll(resDir, 0o755); err != nil {
		return installedPaths{}, fmt.Errorf("create resources dir: %w", err)
	}

	paths := installedPaths{
		AppBundle:  appBundle,
		DesktopBin: filepath.Join(macosDir, "orange-time"),
		ServerBin:  filepath.Join(macosDir, "orange-time-server"),
	}

	if err := src.ExtractDesktop(paths.DesktopBin); err != nil {
		return paths, err
	}
	if err := src.ExtractServer(paths.ServerBin); err != nil {
		return paths, err
	}
	_ = os.Chmod(paths.DesktopBin, 0o755)
	_ = os.Chmod(paths.ServerBin, 0o755)

	infoPlist := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Orange-Time</string>
  <key>CFBundleDisplayName</key><string>Orange-Time</string>
  <key>CFBundleIdentifier</key><string>com.orangetime.desktop</string>
  <key>CFBundleVersion</key><string>1.0.0</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleExecutable</key><string>orange-time</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`
	if err := os.WriteFile(filepath.Join(appBundle, "Contents", "Info.plist"), []byte(infoPlist), 0o644); err != nil {
		return paths, fmt.Errorf("write Info.plist: %w", err)
	}

	// Write a convenient command-line uninstall helper inside installDir as well.
	uninstallScript := fmt.Sprintf(`#!/usr/bin/env bash
set -euo pipefail
launchctl unload "$HOME/Library/LaunchAgents/%s.plist" 2>/dev/null || true
launchctl unload "$HOME/Library/LaunchAgents/%s.plist" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/%s.plist" "$HOME/Library/LaunchAgents/%s.plist"
pkill -x orange-time 2>/dev/null || true
pkill -x orange-time-server 2>/dev/null || true
rm -rf %q
echo "Orange-Time uninstalled."
`, macServerAgentLabel, macDesktopAgentLabel, macServerAgentLabel, macDesktopAgentLabel, installDir)
	_ = os.WriteFile(filepath.Join(installDir, "uninstall.sh"), []byte(uninstallScript), 0o755)

	return paths, nil
}

func integrateOS(_ string, paths installedPaths, opts InstallOptions) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	plistDir := filepath.Join(home, "Library", "LaunchAgents")
	serverPlist := filepath.Join(plistDir, macServerAgentLabel+".plist")
	desktopPlist := filepath.Join(plistDir, macDesktopAgentLabel+".plist")

	if !opts.AutoStart {
		_ = exec.Command("launchctl", "unload", serverPlist).Run()
		_ = exec.Command("launchctl", "unload", desktopPlist).Run()
		_ = os.Remove(serverPlist)
		_ = os.Remove(desktopPlist)
		return nil
	}

	if err := os.MkdirAll(plistDir, 0o755); err != nil {
		return err
	}

	srvContent := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key><array><string>%s</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
`, macServerAgentLabel, paths.ServerBin)
	if err := os.WriteFile(serverPlist, []byte(srvContent), 0o644); err != nil {
		return fmt.Errorf("write server LaunchAgent: %w", err)
	}

	deskContent := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key><array><string>%s</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`, macDesktopAgentLabel, paths.DesktopBin)
	if err := os.WriteFile(desktopPlist, []byte(deskContent), 0o644); err != nil {
		return fmt.Errorf("write desktop LaunchAgent: %w", err)
	}

	_ = exec.Command("launchctl", "unload", serverPlist).Run()
	_ = exec.Command("launchctl", "load", serverPlist).Run()
	return nil
}

func cleanupOSIntegration() {
	home, err := os.UserHomeDir()
	if err != nil {
		return
	}
	plistDir := filepath.Join(home, "Library", "LaunchAgents")
	for _, label := range []string{macServerAgentLabel, macDesktopAgentLabel} {
		p := filepath.Join(plistDir, label+".plist")
		_ = exec.Command("launchctl", "unload", p).Run()
		_ = os.Remove(p)
	}
}

func launchInstalled(paths installedPaths) error {
	srvCmd := exec.Command(paths.ServerBin)
	srvCmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := srvCmd.Start(); err != nil {
		return fmt.Errorf("启动本地服务端失败: %w", err)
	}
	_ = srvCmd.Process.Release()

	time.Sleep(450 * time.Millisecond)

	if err := exec.Command("open", paths.AppBundle).Start(); err != nil {
		return fmt.Errorf("启动 Orange-Time.app 失败: %w", err)
	}
	return nil
}

func removeInstallDir(installDir string) error {
	return os.RemoveAll(installDir)
}
