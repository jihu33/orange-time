package setup

// PayloadSource abstracts extracting the bundled desktop and server binaries.
type PayloadSource interface {
	HasPayloads() bool
	ExtractDesktop(destPath string) error
	ExtractServer(destPath string) error
}

// InstallOptions holds user selections from the installer UI.
type InstallOptions struct {
	InstallDir            string `json:"install_dir"`
	AutoStart             bool   `json:"auto_start"`
	Port                  string `json:"port"`
	AllowLAN              bool   `json:"allow_lan"`
	CreateDesktopShortcut bool   `json:"create_desktop_shortcut"`
	LaunchAfter           bool   `json:"launch_after"`

	// Test-only hooks (omitted from JSON) to avoid mutating real OS state during unit tests.
	ConfigDirOverride string `json:"-"`
	SkipOSIntegration bool   `json:"-"`
}

// UninstallOptions holds user selections on the uninstall screen.
type UninstallOptions struct {
	InstallDir     string `json:"install_dir"`
	RemoveUserData bool   `json:"remove_user_data"`

	ConfigDirOverride string `json:"-"`
	SkipOSIntegration bool   `json:"-"`
}

// InstallerInfo provides initial environment and existing-install state to the UI.
type InstallerInfo struct {
	OS                 string `json:"os"`
	Arch               string `json:"arch"`
	DefaultInstallDir  string `json:"default_install_dir"`
	ExistingInstallDir string `json:"existing_install_dir"`
	IsInstalled        bool   `json:"is_installed"`
	UninstallMode      bool   `json:"uninstall_mode"`
	OSCompatible       bool   `json:"os_compatible"`
	OSWarning          string `json:"os_warning"`
	HasPayloads        bool   `json:"has_payloads"`
	DefaultPort        string `json:"default_port"`
	DefaultAutoStart   bool   `json:"default_auto_start"`
}

// ProgressEvent is emitted to the frontend during installation or uninstallation.
type ProgressEvent struct {
	Step    string `json:"step"`
	Percent int    `json:"percent"`
	Message string `json:"message"`
}

// InstallResult is returned to the UI upon successful installation.
type InstallResult struct {
	InstallDir   string `json:"install_dir"`
	ConfigDir    string `json:"config_dir"`
	DashboardURL string `json:"dashboard_url"`
	Port         string `json:"port"`
	AutoStart    bool   `json:"auto_start"`
}

// InstallManifest persists installed location and options for upgrades and uninstallation.
type InstallManifest struct {
	InstallDir  string `json:"install_dir"`
	Port        string `json:"port"`
	AllowLAN    bool   `json:"allow_lan"`
	AutoStart   bool   `json:"auto_start"`
	InstalledAt string `json:"installed_at"`
}
