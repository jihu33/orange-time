package ui

import (
	"orange-time/installer/internal/setup"
)

type InstallerService struct {
	src           setup.PayloadSource
	uninstallMode bool
	pickDirFn     func(initialDir string) (string, error)
	emitProgress  func(ev setup.ProgressEvent)
	openURLFn     func(url string)
	quitFn        func()
}

func NewInstallerService(
	src setup.PayloadSource,
	uninstallMode bool,
	pickDirFn func(initialDir string) (string, error),
	emitProgress func(ev setup.ProgressEvent),
	openURLFn func(url string),
	quitFn func(),
) *InstallerService {
	return &InstallerService{
		src:           src,
		uninstallMode: uninstallMode,
		pickDirFn:     pickDirFn,
		emitProgress:  emitProgress,
		openURLFn:     openURLFn,
		quitFn:        quitFn,
	}
}

func (s *InstallerService) GetInfo() setup.InstallerInfo {
	return setup.GetInfo(s.src, s.uninstallMode)
}

func (s *InstallerService) PickDirectory(initialDir string) (string, error) {
	if s.pickDirFn == nil {
		return initialDir, nil
	}
	return s.pickDirFn(initialDir)
}

func (s *InstallerService) Install(opts setup.InstallOptions) (setup.InstallResult, error) {
	return setup.Install(opts, s.src, s.emitProgress)
}

func (s *InstallerService) Uninstall(opts setup.UninstallOptions) error {
	return setup.Uninstall(opts, s.emitProgress)
}

func (s *InstallerService) OpenDashboard(url string) {
	if s.openURLFn != nil && url != "" {
		s.openURLFn(url)
	}
}

func (s *InstallerService) Quit() {
	if s.quitFn != nil {
		s.quitFn()
	}
}
