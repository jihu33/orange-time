package setup

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// GetInfo inspects the host OS and any previous installation.
func GetInfo(src PayloadSource, uninstallMode bool) InstallerInfo {
	compat, warn := checkOSCompatibility()
	defaultDir := defaultInstallDir()

	info := InstallerInfo{
		OS:                runtime.GOOS,
		Arch:              runtime.GOARCH,
		DefaultInstallDir: defaultDir,
		UninstallMode:     uninstallMode,
		OSCompatible:      compat,
		OSWarning:         warn,
		HasPayloads:       src != nil && src.HasPayloads(),
		DefaultPort:       "9003",
		DefaultAutoStart:  true,
	}

	if cfgDir, err := UserDataDir(); err == nil {
		if m, err := ReadManifest(cfgDir); err == nil && m.InstallDir != "" {
			if _, statErr := os.Stat(m.InstallDir); statErr == nil {
				info.ExistingInstallDir = m.InstallDir
				info.IsInstalled = true
				if m.Port != "" {
					info.DefaultPort = m.Port
				}
				info.DefaultAutoStart = m.AutoStart
			}
		}
	}

	return info
}

// Install extracts desktop & server binaries, writes paired default configs,
// registers shortcuts and optional login auto-start, and optionally launches the app.
func Install(opts InstallOptions, src PayloadSource, onProgress func(ProgressEvent)) (InstallResult, error) {
	emit := func(step string, pct int, msg string) {
		if onProgress != nil {
			onProgress(ProgressEvent{Step: step, Percent: pct, Message: msg})
		}
	}

	if src == nil || !src.HasPayloads() {
		return InstallResult{}, fmt.Errorf("安装包内缺少程序载荷，请使用 scripts/build-installer 打包完整安装包")
	}

	if !opts.SkipOSIntegration {
		if ok, warn := checkOSCompatibility(); !ok {
			return InstallResult{}, fmt.Errorf("%s", warn)
		}
	}

	installDir := strings.TrimSpace(opts.InstallDir)
	if installDir == "" {
		installDir = defaultInstallDir()
	}
	installDir = filepath.Clean(installDir)
	opts.InstallDir = installDir

	port, err := ValidatePort(opts.Port)
	if err != nil {
		return InstallResult{}, err
	}
	opts.Port = port

	cfgDir := opts.ConfigDirOverride
	if cfgDir == "" {
		cfgDir, err = UserDataDir()
		if err != nil {
			return InstallResult{}, err
		}
	}

	emit("prepare", 10, "检查安装目录与写入权限...")
	if err := ensureDirWritable(installDir); err != nil {
		return InstallResult{}, fmt.Errorf("无法写入目标目录 %s（请更换目录或使用管理员权限）：%w", installDir, err)
	}

	if !opts.SkipOSIntegration {
		emit("stop", 22, "正在停止运行中的旧版进程...")
		stopRunningProcesses()
	}

	emit("extract", 45, "正在安装 Orange-Time 桌面端与本地服务端...")
	paths, err := installBinaries(installDir, src)
	if err != nil {
		return InstallResult{}, err
	}

	emit("config", 68, "正在写入默认本地连接配置（00:00 切日）...")
	if err := WriteDefaultConfigs(cfgDir, opts); err != nil {
		return InstallResult{}, err
	}

	if !opts.SkipOSIntegration {
		emit("integrate", 84, "正在配置快捷方式与开机启动...")
		if err := integrateOS(installDir, paths, opts); err != nil {
			return InstallResult{}, err
		}

		if opts.LaunchAfter {
			emit("launch", 94, "正在启动本地服务端与 Orange-Time...")
			if err := launchInstalled(paths); err != nil {
				// Non-fatal: files are installed even if immediate launch fails.
				emit("launch", 96, fmt.Sprintf("安装已完成，自动启动提示：%v", err))
			}
		}
	}

	emit("done", 100, "安装完成！")
	return InstallResult{
		InstallDir:   installDir,
		ConfigDir:    cfgDir,
		DashboardURL: "http://127.0.0.1:" + port,
		Port:         port,
		AutoStart:    opts.AutoStart,
	}, nil
}

// Uninstall stops processes, removes startup items, shortcuts, installed binaries,
// and optionally removes user data.
func Uninstall(opts UninstallOptions, onProgress func(ProgressEvent)) error {
	emit := func(step string, pct int, msg string) {
		if onProgress != nil {
			onProgress(ProgressEvent{Step: step, Percent: pct, Message: msg})
		}
	}

	cfgDir := opts.ConfigDirOverride
	if cfgDir == "" {
		var err error
		cfgDir, err = UserDataDir()
		if err != nil {
			return err
		}
	}

	installDir := strings.TrimSpace(opts.InstallDir)
	if installDir == "" {
		if m, err := ReadManifest(cfgDir); err == nil && m.InstallDir != "" {
			installDir = m.InstallDir
		} else {
			installDir = defaultInstallDir()
		}
	}
	installDir = filepath.Clean(installDir)

	if !opts.SkipOSIntegration {
		emit("stop", 20, "正在停止 Orange-Time 进程...")
		stopRunningProcesses()

		emit("cleanup", 50, "正在移除开机启动项与快捷方式...")
		cleanupOSIntegration()
	}

	emit("remove", 75, "正在清理安装目录...")
	if err := removeInstallDir(installDir); err != nil {
		return err
	}

	_ = os.Remove(filepath.Join(cfgDir, "install-manifest.json"))
	if opts.RemoveUserData {
		emit("userdata", 90, "正在清理本地配置与历史统计数据...")
		_ = os.RemoveAll(cfgDir)
	}

	emit("done", 100, "卸载完成！")
	return nil
}

func ensureDirWritable(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	probe := filepath.Join(dir, ".ot-write-test")
	if err := os.WriteFile(probe, []byte("ok"), 0o644); err != nil {
		return err
	}
	_ = os.Remove(probe)
	return nil
}
