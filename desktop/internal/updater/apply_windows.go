//go:build windows

package updater

import (
	"fmt"
	"os/exec"
	"syscall"
)

const detachedProcess = 0x00000008

func applyDownloadedPackage(pkgPath string, _ func(string)) error {
	// Launch the downloaded NSIS installer; it remembers the user's install directory,
	// stops running desktop & local server, upgrades both binaries, preserves user data,
	// and offers immediate relaunch.
	cmd := exec.Command(pkgPath)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: detachedProcess,
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("启动安装程序失败: %w", err)
	}
	_ = cmd.Process.Release()
	return nil
}
