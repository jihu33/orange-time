package main

import (
	"context"
	"embed"
	"fmt"
	"log"
	"runtime"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"orange-time/desktop/internal/appservice"
	"orange-time/desktop/internal/engine"
	"orange-time/desktop/internal/localstore"
	"orange-time/desktop/internal/osprobe"
	"orange-time/desktop/internal/updater"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed assets/appicon.png
var appIcon []byte

//go:embed assets/trayicon.png
var trayIcon []byte

const (
	expandedWidth  = 360
	expandedHeight = 600
	compactWidth   = 150
	compactHeight  = 44
	topRightMargin = 20
)

func main() {
	store, err := localstore.OpenDefault()
	if err != nil {
		log.Fatalf("failed to open local store: %v", err)
	}
	defer store.Close()

	probe := osprobe.New()
	eng, err := engine.New(store, probe)
	if err != nil {
		log.Fatalf("failed to initialize engine: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var mainWin *application.WebviewWindow
	var app *application.App
	clickThroughEnabled := false

	toggleClickThrough := func(enabled bool) error {
		clickThroughEnabled = enabled
		if mainWin == nil {
			return nil
		}
		if err := probe.SetClickThrough(uintptr(mainWin.NativeWindow()), enabled); err != nil {
			return err
		}
		eng.SetClickThroughState(enabled)
		return nil
	}

	setCompact := func(compact bool) {
		if mainWin == nil {
			return
		}
		screen, _ := mainWin.GetScreen()
		relX, relY := mainWin.RelativePosition()
		oldW, _ := mainWin.Size()

		var newW, newH int
		if compact {
			newW, newH = compactWidth, compactHeight
			mainWin.SetMinSize(compactWidth, compactHeight)
			mainWin.SetSize(compactWidth, compactHeight)
		} else {
			newW, newH = expandedWidth, expandedHeight
			mainWin.SetMinSize(320, expandedHeight)
			mainWin.SetSize(expandedWidth, expandedHeight)
		}

		// Keep right-edge anchored when widget sits on the right half of the screen
		if screen != nil && screen.WorkArea.Width > 0 && oldW > 0 {
			nextX := relX
			if relX+oldW/2 > screen.WorkArea.Width/2 {
				nextX = relX + (oldW - newW)
			}
			maxX := screen.WorkArea.Width - newW
			if nextX > maxX {
				nextX = maxX
			}
			if nextX < 0 {
				nextX = 0
			}
			nextY := relY
			maxY := screen.WorkArea.Height - newH
			if nextY > maxY {
				nextY = maxY
			}
			if nextY < 0 {
				nextY = 0
			}
			mainWin.SetRelativePosition(nextX, nextY)
		}
	}

	openDashboard := func(url string) {
		if app != nil && url != "" {
			_ = app.Browser.OpenURL(url)
		}
	}

	svc := appservice.New(eng, toggleClickThrough, setCompact, openDashboard)

	app = application.New(application.Options{
		Name:        "Orange-Time",
		Description: "跨设备学习-游戏 1:1 对冲桌面计时器",
		Icon:        appIcon,
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: "com.orangetime.desktop",
			OnSecondInstanceLaunch: func(data application.SecondInstanceData) {
				if mainWin != nil {
					mainWin.UnMinimise()
					mainWin.Show()
					mainWin.Focus()
				}
			},
		},
		Services: []application.Service{
			application.NewService(svc),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: false,
		},
	})

	mainWin = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "Orange-Time",
		Width:            expandedWidth,
		Height:           expandedHeight,
		MinWidth:         compactWidth,
		MinHeight:        compactHeight,
		Hidden:           true,
		DisableResize:    true,
		AlwaysOnTop:      true,
		Frameless:        true,
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		URL:              "/",
		Mac: application.MacWindow{
			Backdrop:     application.MacBackdropTransparent,
			CornerRadius: 16,
		},
		Windows: application.WindowsWindow{
			BackdropType:                      application.None,
			DisableFramelessWindowDecorations: true,
			WebView2CompositionHosting:        true,
		},
	})

	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(_ *application.ApplicationEvent) {
		screen, err := mainWin.GetScreen()
		if err != nil || screen == nil {
			screen = app.Screen.GetPrimary()
		}
		if screen != nil && screen.WorkArea.Width > 0 {
			x := screen.WorkArea.Width - expandedWidth - topRightMargin
			if x < 0 {
				x = 0
			}
			mainWin.SetRelativePosition(x, topRightMargin)
		}
		mainWin.Show()
	})

	// Native System Tray (Windows notification area & macOS Menu Bar)
	tray := app.SystemTray.New()
	tray.SetIcon(trayIcon)
	tray.SetTooltip("Orange-Time 桌面计时器")
	if runtime.GOOS == "darwin" {
		tray.SetLabel("OT 待机")
	}

	trayMenu := app.NewMenu()
	trayMenu.Add("显示 / 隐藏桌面挂件").OnClick(func(c *application.Context) {
		if mainWin.IsVisible() {
			mainWin.Hide()
		} else {
			mainWin.Show()
			mainWin.Focus()
		}
	})
	trayMenu.Add("切换鼠标穿透（游戏防误触）").OnClick(func(c *application.Context) {
		_ = toggleClickThrough(!clickThroughEnabled)
	})
	trayMenu.Add("打开每日统计看板 (Web)").OnClick(func(c *application.Context) {
		openDashboard(eng.ViewState().Config.ServerURL)
	})
	trayMenu.AddSeparator()
	trayMenu.Add("退出 Orange-Time").OnClick(func(c *application.Context) {
		cancel()
		app.Quit()
	})
	tray.SetMenu(trayMenu)

	// Push live state updates to React frontend & macOS Menu Bar
	eng.SetOnChange(func(vs engine.ViewState) {
		app.Event.Emit("orangetime:state", vs)
		if runtime.GOOS == "darwin" {
			tray.SetLabel(formatTrayLabel(vs))
		}
	})

	svc.SetUpdateHooks(
		func(ev updater.ProgressEvent) {
			app.Event.Emit("orangetime:update-progress", ev)
		},
		func() {
			cancel()
			app.Quit()
		},
	)

	eng.Start(ctx)

	// Silently check GitHub Releases for updates in the background (strict 5s timeout, no UI noise on error).
	go func() {
		if info := updater.CheckForUpdate(ctx, updater.Version, updater.DefaultReleaseAPIURL); info != nil {
			svc.SetAvailableUpdate(info)
			app.Event.Emit("orangetime:update-available", info)
		}
	}()

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

func formatTrayLabel(vs engine.ViewState) string {
	if vs.ActiveEvent == nil || vs.ActiveSegment == nil {
		if vs.OfflineStudyOnly {
			return "OT 离线"
		}
		return "OT 待机"
	}
	syncedNow := time.Now().Add(time.Duration(vs.ServerTimeOffsetMs) * time.Millisecond)
	elapsed := syncedNow.Sub(vs.ActiveSegment.StartAt)
	if elapsed < 0 {
		elapsed = 0
	}
	total := int64(elapsed.Seconds())
	if vs.ActiveSegment.Phase == "GAME" {
		total += vs.ActiveEvent.TotalGameSec
		return fmt.Sprintf("🎮 %02d:%02d", total/60, total%60)
	}
	total += vs.ActiveEvent.TotalStudySec
	return fmt.Sprintf("📖 %02d:%02d", total/60, total%60)
}
