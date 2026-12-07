//go:build darwin

package updater

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func applyDownloadedPackage(dmgPath string, _ func(string)) error {
	appBundle := currentAppBundlePath()
	if appBundle == "" || !isWritableDir(filepath.Dir(appBundle)) {
		// Fall back to opening the DMG so the user can drag Orange-Time.app to Applications.
		return exec.Command("open", dmgPath).Start()
	}

	mountDir, err := os.MkdirTemp("", "orange-time-dmg-*")
	if err != nil {
		return exec.Command("open", dmgPath).Start()
	}

	if err := exec.Command("hdiutil", "attach", dmgPath, "-mountpoint", mountDir, "-nobrowse", "-quiet").Run(); err != nil {
		_ = os.RemoveAll(mountDir)
		return exec.Command("open", dmgPath).Start()
	}

	newApp := filepath.Join(mountDir, "Orange-Time.app")
	if _, err := os.Stat(newApp); err != nil {
		_ = exec.Command("hdiutil", "detach", mountDir, "-quiet").Run()
		_ = os.RemoveAll(mountDir)
		return exec.Command("open", dmgPath).Start()
	}

	// Replace the bundle via a detached shell script so this process can exit cleanly first.
	script := fmt.Sprintf(
		`sleep 1; pkill -x orange-time-server 2>/dev/null || true; rm -rf %q && ditto %q %q && hdiutil detach %q -quiet; rm -rf %q %q; open -n %q`,
		appBundle, newApp, appBundle, mountDir, mountDir, dmgPath, appBundle,
	)
	cmd := exec.Command("bash", "-c", script)
	if err := cmd.Start(); err != nil {
		_ = exec.Command("hdiutil", "detach", mountDir, "-quiet").Run()
		_ = os.RemoveAll(mountDir)
		return fmt.Errorf("执行 macOS 更新脚本失败: %w", err)
	}
	_ = cmd.Process.Release()
	return nil
}

func currentAppBundlePath() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	idx := strings.Index(exe, ".app/")
	if idx < 0 {
		return ""
	}
	return exe[:idx+4]
}

func isWritableDir(dir string) bool {
	probe := filepath.Join(dir, ".ot-update-write-test")
	if err := os.WriteFile(probe, []byte("ok"), 0o644); err != nil {
		return false
	}
	_ = os.Remove(probe)
	return true
}
