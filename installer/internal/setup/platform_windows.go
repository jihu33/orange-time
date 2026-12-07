//go:build windows

package setup

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"golang.org/x/sys/windows/registry"
)

const (
	winRunKeyPath       = `Software\Microsoft\Windows\CurrentVersion\Run`
	winUninstallKeyPath = `Software\Microsoft\Windows\CurrentVersion\Uninstall\OrangeTime`
	createNoWindow      = 0x08000000
	detachedProcess     = 0x00000008
)

type installedPaths struct {
	DesktopBin     string
	ServerBin      string
	UninstallerBin string
}

func checkOSCompatibility() (bool, string) {
	k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\Microsoft\Windows NT\CurrentVersion`, registry.QUERY_VALUE)
	if err != nil {
		return true, ""
	}
	defer k.Close()

	major, _, err := k.GetIntegerValue("CurrentMajorVersionNumber")
	if err != nil {
		// Windows 7 / 8.1 lack CurrentMajorVersionNumber
		return false, "当前系统版本低于 Windows 10，Orange-Time 需要 Windows 10 及以上系统"
	}
	if major < 10 {
		return false, fmt.Sprintf("检测到 Windows 主版本 %d，Orange-Time 需要 Windows 10 及以上系统", major)
	}
	return true, ""
}

func defaultInstallDir() string {
	if localAppData := os.Getenv("LOCALAPPDATA"); localAppData != "" {
		return filepath.Join(localAppData, "Programs", "Orange-Time")
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, "AppData", "Local", "Programs", "Orange-Time")
	}
	return `C:\Orange-Time`
}

func stopRunningProcesses() {
	for _, img := range []string{"orange-time.exe", "orange-time-server.exe"} {
		cmd := exec.Command("taskkill", "/F", "/IM", img)
		cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
		_ = cmd.Run()
	}
	time.Sleep(350 * time.Millisecond)
}

func installBinaries(installDir string, src PayloadSource) (installedPaths, error) {
	paths := installedPaths{
		DesktopBin:     filepath.Join(installDir, "orange-time.exe"),
		ServerBin:      filepath.Join(installDir, "orange-time-server.exe"),
		UninstallerBin: filepath.Join(installDir, "uninstall.exe"),
	}

	if err := src.ExtractDesktop(paths.DesktopBin); err != nil {
		return paths, err
	}
	if err := src.ExtractServer(paths.ServerBin); err != nil {
		return paths, err
	}

	// Copy the installer binary itself as uninstall.exe for Windows Settings -> Apps removal.
	if selfExe, err := os.Executable(); err == nil {
		if !strings.EqualFold(filepath.Clean(selfExe), filepath.Clean(paths.UninstallerBin)) {
			_ = copyFile(selfExe, paths.UninstallerBin)
		}
	}

	return paths, nil
}

func integrateOS(installDir string, paths installedPaths, opts InstallOptions) error {
	if err := setWindowsRunKey("OrangeTimeServer", paths.ServerBin, opts.AutoStart); err != nil {
		return fmt.Errorf("配置服务端开机启动失败: %w", err)
	}
	if err := setWindowsRunKey("OrangeTime", paths.DesktopBin, opts.AutoStart); err != nil {
		return fmt.Errorf("配置桌面端开机启动失败: %w", err)
	}

	// Create Start Menu shortcut (always) and Desktop shortcut (optional).
	if appData := os.Getenv("APPDATA"); appData != "" {
		startMenuDir := filepath.Join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Orange-Time")
		_ = os.MkdirAll(startMenuDir, 0o755)
		_ = createWindowsShortcut(filepath.Join(startMenuDir, "Orange-Time.lnk"), paths.DesktopBin, installDir, "Orange-Time 学习与游戏时间管理")
		_ = createWindowsShortcut(filepath.Join(startMenuDir, "卸载 Orange-Time.lnk"), paths.UninstallerBin, installDir, "卸载 Orange-Time", "--uninstall")
	}
	if opts.CreateDesktopShortcut {
		if home, err := os.UserHomeDir(); err == nil && home != "" {
			desktopLnk := filepath.Join(home, "Desktop", "Orange-Time.lnk")
			_ = createWindowsShortcut(desktopLnk, paths.DesktopBin, installDir, "Orange-Time 学习与游戏时间管理")
		}
	}

	// Register in HKCU Uninstall list so users can uninstall from Windows Settings -> Apps.
	k, _, err := registry.CreateKey(registry.CURRENT_USER, winUninstallKeyPath, registry.SET_VALUE)
	if err == nil {
		defer k.Close()
		_ = k.SetStringValue("DisplayName", "Orange-Time")
		_ = k.SetStringValue("Publisher", "Orange-Time")
		_ = k.SetStringValue("DisplayIcon", paths.DesktopBin)
		_ = k.SetStringValue("InstallLocation", installDir)
		_ = k.SetStringValue("UninstallString", fmt.Sprintf(`"%s" --uninstall`, paths.UninstallerBin))
		_ = k.SetDWordValue("NoModify", 1)
		_ = k.SetDWordValue("NoRepair", 1)
	}

	return nil
}

func cleanupOSIntegration() {
	_ = setWindowsRunKey("OrangeTimeServer", "", false)
	_ = setWindowsRunKey("OrangeTime", "", false)
	_ = registry.DeleteKey(registry.CURRENT_USER, winUninstallKeyPath)

	if appData := os.Getenv("APPDATA"); appData != "" {
		_ = os.RemoveAll(filepath.Join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Orange-Time"))
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		_ = os.Remove(filepath.Join(home, "Desktop", "Orange-Time.lnk"))
	}
}

func launchInstalled(paths installedPaths) error {
	srvCmd := exec.Command(paths.ServerBin)
	srvCmd.Dir = filepath.Dir(paths.ServerBin)
	srvCmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow | detachedProcess,
	}
	if err := srvCmd.Start(); err != nil {
		return fmt.Errorf("启动本地服务端失败: %w", err)
	}
	_ = srvCmd.Process.Release()

	time.Sleep(450 * time.Millisecond)

	deskCmd := exec.Command(paths.DesktopBin)
	deskCmd.Dir = filepath.Dir(paths.DesktopBin)
	deskCmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: detachedProcess,
	}
	if err := deskCmd.Start(); err != nil {
		return fmt.Errorf("启动桌面端失败: %w", err)
	}
	_ = deskCmd.Process.Release()
	return nil
}

func removeInstallDir(installDir string) error {
	selfExe, _ := os.Executable()
	inSelfDir := selfExe != "" && strings.HasPrefix(
		strings.ToLower(filepath.Clean(selfExe)),
		strings.ToLower(filepath.Clean(installDir))+string(filepath.Separator),
	)

	if !inSelfDir {
		return os.RemoveAll(installDir)
	}

	// Remove everything except self immediately, then schedule directory removal after exit.
	entries, _ := os.ReadDir(installDir)
	for _, entry := range entries {
		p := filepath.Join(installDir, entry.Name())
		if strings.EqualFold(filepath.Clean(p), filepath.Clean(selfExe)) {
			continue
		}
		_ = os.RemoveAll(p)
	}

	cmd := exec.Command("cmd", "/C", fmt.Sprintf(`ping 127.0.0.1 -n 3 > nul & rmdir /S /Q "%s"`, installDir))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow | detachedProcess}
	_ = cmd.Start()
	return nil
}

func setWindowsRunKey(name, exePath string, enabled bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, winRunKeyPath, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()

	if enabled {
		return k.SetStringValue(name, fmt.Sprintf(`"%s"`, exePath))
	}
	err = k.DeleteValue(name)
	if err == registry.ErrNotExist {
		return nil
	}
	return err
}

func createWindowsShortcut(lnkPath, targetPath, workDir, desc string, args ...string) error {
	esc := func(s string) string {
		return strings.ReplaceAll(s, "'", "''")
	}
	argStr := strings.Join(args, " ")
	ps := fmt.Sprintf(
		"$ws = New-Object -ComObject WScript.Shell; "+
			"$s = $ws.CreateShortcut('%s'); "+
			"$s.TargetPath = '%s'; "+
			"$s.WorkingDirectory = '%s'; "+
			"$s.Description = '%s'; "+
			"$s.Arguments = '%s'; "+
			"$s.Save()",
		esc(lnkPath), esc(targetPath), esc(workDir), esc(desc), esc(argStr),
	)
	cmd := exec.Command("powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	return cmd.Run()
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}
