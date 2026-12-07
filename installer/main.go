package main

import (
	"embed"
	"flag"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"

	"orange-time/installer/internal/setup"
	"orange-time/installer/internal/ui"
	"orange-time/installer/payload"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed assets/appicon.png
var appIcon []byte

func main() {
	uninstallFlag := flag.Bool("uninstall", false, "start installer directly in uninstall mode")
	flag.Parse()

	uninstallMode := *uninstallFlag
	if !uninstallMode {
		if exe, err := os.Executable(); err == nil {
			base := strings.ToLower(filepath.Base(exe))
			if strings.Contains(base, "uninstall") {
				uninstallMode = true
			}
		}
	}

	var app *application.App
	var mainWin *application.WebviewWindow

	pickDir := func(initialDir string) (string, error) {
		if app == nil {
			return initialDir, nil
		}
		dlg := app.Dialog.OpenFile().
			SetTitle("选择 Orange-Time 安装目录").
			CanChooseDirectories(true).
			CanChooseFiles(false).
			CanCreateDirectories(true)
		if initialDir != "" {
			if _, err := os.Stat(initialDir); err == nil {
				dlg.SetDirectory(initialDir)
			} else if parent := filepath.Dir(initialDir); parent != "" {
				if _, err := os.Stat(parent); err == nil {
					dlg.SetDirectory(parent)
				}
			}
		}
		if mainWin != nil {
			dlg.AttachToWindow(mainWin)
		}
		selected, err := dlg.PromptForSingleSelection()
		if err != nil || selected == "" {
			return "", nil
		}
		// Append "Orange-Time" subfolder if user picked a generic parent folder (e.g. D:\Apps)
		if !strings.EqualFold(filepath.Base(selected), "Orange-Time") {
			selected = filepath.Join(selected, "Orange-Time")
		}
		return selected, nil
	}

	emitProgress := func(ev setup.ProgressEvent) {
		if app != nil {
			app.Event.Emit("installer:progress", ev)
		}
	}

	openURL := func(url string) {
		if app != nil && url != "" {
			_ = app.Browser.OpenURL(url)
		}
	}

	quitApp := func() {
		if app != nil {
			app.Quit()
		}
	}

	svc := ui.NewInstallerService(
		payload.EmbeddedSource{},
		uninstallMode,
		pickDir,
		emitProgress,
		openURL,
		quitApp,
	)

	title := "Orange-Time 安装向导"
	if uninstallMode {
		title = "卸载 Orange-Time"
	}

	app = application.New(application.Options{
		Name:        "Orange-Time Setup",
		Description: "Orange-Time 桌面端与本地服务端安装程序",
		Icon:        appIcon,
		Services: []application.Service{
			application.NewService(svc),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
	})

	mainWin = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            title,
		Width:            540,
		Height:           620,
		MinWidth:         520,
		MinHeight:        580,
		DisableResize:    true,
		InitialPosition:  application.WindowCentered,
		BackgroundColour: application.NewRGB(255, 251, 245),
		URL:              "/",
	})

	if err := app.Run(); err != nil {
		log.Fatalf("installer run failed: %v", err)
	}
}
