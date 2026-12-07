//go:build !windows && !darwin

package setup

import (
	"os"
	"path/filepath"
)

type installedPaths struct {
	DesktopBin string
	ServerBin  string
}

func checkOSCompatibility() (bool, string) {
	return false, "图形化安装程序仅支持 Windows 10+ 与 macOS"
}

func defaultInstallDir() string {
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, ".local", "share", "orange-time")
	}
	return "/opt/orange-time"
}

func stopRunningProcesses() {}

func installBinaries(installDir string, src PayloadSource) (installedPaths, error) {
	paths := installedPaths{
		DesktopBin: filepath.Join(installDir, "orange-time"),
		ServerBin:  filepath.Join(installDir, "orange-time-server"),
	}
	if err := src.ExtractDesktop(paths.DesktopBin); err != nil {
		return paths, err
	}
	if err := src.ExtractServer(paths.ServerBin); err != nil {
		return paths, err
	}
	return paths, nil
}

func integrateOS(_ string, _ installedPaths, _ InstallOptions) error { return nil }
func cleanupOSIntegration()                                          {}
func launchInstalled(_ installedPaths) error                         { return nil }
func removeInstallDir(installDir string) error                       { return os.RemoveAll(installDir) }
