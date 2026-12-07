package updater

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// Version is injected at build time via -ldflags="-X orange-time/desktop/internal/updater.Version=v1.0.0".
var Version = "dev"

const (
	DefaultReleaseAPIURL = "https://api.github.com/repos/jihu33/orange-time/releases/latest"
	CheckTimeout         = 5 * time.Second
)

// UpdateInfo describes an available remote release.
type UpdateInfo struct {
	CurrentVersion string `json:"current_version"`
	LatestVersion  string `json:"latest_version"`
	ReleaseNotes   string `json:"release_notes"`
	ReleaseURL     string `json:"release_url"`
	AssetName      string `json:"asset_name,omitempty"`
	AssetURL       string `json:"asset_url,omitempty"`
}

// ProgressEvent reports download/apply progress to the UI after user confirmation.
type ProgressEvent struct {
	Stage   string `json:"stage"` // "downloading" | "applying" | "done"
	Percent int    `json:"percent"`
	Message string `json:"message"`
}

type githubRelease struct {
	TagName    string        `json:"tag_name"`
	Body       string        `json:"body"`
	HTMLURL    string        `json:"html_url"`
	Draft      bool          `json:"draft"`
	Prerelease bool          `json:"prerelease"`
	Assets     []githubAsset `json:"assets"`
}

type githubAsset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
}

// CheckForUpdate queries the GitHub latest release API with a strict 5s timeout.
// Any network, timeout, HTTP, or JSON error silently returns nil (treated as no update).
func CheckForUpdate(ctx context.Context, currentVersion, apiURL string) *UpdateInfo {
	return checkForUpdateWithClient(ctx, currentVersion, apiURL, CheckTimeout, runtime.GOOS, runtime.GOARCH, nil)
}

func checkForUpdateWithClient(
	ctx context.Context,
	currentVersion, apiURL string,
	timeout time.Duration,
	goos, goarch string,
	transport http.RoundTripper,
) *UpdateInfo {
	cur := strings.TrimSpace(currentVersion)
	if cur == "" || strings.EqualFold(cur, "dev") {
		return nil
	}
	if strings.TrimSpace(apiURL) == "" {
		apiURL = DefaultReleaseAPIURL
	}
	if timeout <= 0 {
		timeout = CheckTimeout
	}

	reqCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, apiURL, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "Orange-Time-Updater")

	client := &http.Client{Timeout: timeout, Transport: transport}
	resp, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil
	}

	var rel githubRelease
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&rel); err != nil {
		return nil
	}
	if rel.Draft || rel.Prerelease || strings.TrimSpace(rel.TagName) == "" {
		return nil
	}
	if !IsNewerVersion(cur, rel.TagName) {
		return nil
	}

	assetName, assetURL := selectAsset(rel.Assets, goos, goarch)
	return &UpdateInfo{
		CurrentVersion: normalizeVersionLabel(cur),
		LatestVersion:  normalizeVersionLabel(rel.TagName),
		ReleaseNotes:   strings.TrimSpace(rel.Body),
		ReleaseURL:     rel.HTMLURL,
		AssetName:      assetName,
		AssetURL:       assetURL,
	}
}

// IsNewerVersion returns true when remote is strictly newer than current (SemVer major.minor.patch).
func IsNewerVersion(current, remote string) bool {
	cMaj, cMin, cPatch, ok1 := parseSemver(current)
	rMaj, rMin, rPatch, ok2 := parseSemver(remote)
	if !ok1 || !ok2 {
		return false
	}
	if rMaj != cMaj {
		return rMaj > cMaj
	}
	if rMin != cMin {
		return rMin > cMin
	}
	return rPatch > cPatch
}

func parseSemver(v string) (int, int, int, bool) {
	s := strings.TrimSpace(v)
	s = strings.TrimPrefix(strings.TrimPrefix(s, "v"), "V")
	if idx := strings.IndexAny(s, "-+"); idx >= 0 {
		s = s[:idx]
	}
	parts := strings.Split(s, ".")
	if len(parts) < 2 || len(parts) > 3 {
		return 0, 0, 0, false
	}
	major, err1 := strconv.Atoi(parts[0])
	minor, err2 := strconv.Atoi(parts[1])
	patch := 0
	var err3 error
	if len(parts) == 3 {
		patch, err3 = strconv.Atoi(parts[2])
	}
	if err1 != nil || err2 != nil || err3 != nil || major < 0 || minor < 0 || patch < 0 {
		return 0, 0, 0, false
	}
	return major, minor, patch, true
}

func normalizeVersionLabel(v string) string {
	s := strings.TrimSpace(v)
	if s == "" {
		return s
	}
	if !strings.HasPrefix(s, "v") && !strings.HasPrefix(s, "V") {
		return "v" + s
	}
	return "v" + s[1:]
}

func selectAsset(assets []githubAsset, goos, goarch string) (string, string) {
	var preferred string
	switch goos {
	case "windows":
		preferred = fmt.Sprintf("Orange-Time-AllInOne-Setup-windows-%s.exe", goarch)
	case "darwin":
		preferred = fmt.Sprintf("Orange-Time-AllInOne-macos-%s.dmg", goarch)
	}

	if preferred != "" {
		for _, a := range assets {
			if strings.EqualFold(a.Name, preferred) && a.BrowserDownloadURL != "" {
				return a.Name, a.BrowserDownloadURL
			}
		}
	}

	// Fallback matching by platform/extension.
	for _, a := range assets {
		lower := strings.ToLower(a.Name)
		if a.BrowserDownloadURL == "" {
			continue
		}
		if goos == "windows" && strings.Contains(lower, "windows") && strings.HasSuffix(lower, ".exe") {
			return a.Name, a.BrowserDownloadURL
		}
		if goos == "darwin" && strings.Contains(lower, "macos") && strings.Contains(lower, goarch) && strings.HasSuffix(lower, ".dmg") {
			return a.Name, a.BrowserDownloadURL
		}
	}
	return "", ""
}

// DownloadAndApply downloads the platform installer/image and triggers the OS-specific update.
// If no direct binary asset exists, it falls back to opening the release page in the browser.
func DownloadAndApply(
	ctx context.Context,
	info UpdateInfo,
	onProgress func(ProgressEvent),
	openURL func(string),
	quitFn func(),
) error {
	emit := func(stage string, pct int, msg string) {
		if onProgress != nil {
			onProgress(ProgressEvent{Stage: stage, Percent: pct, Message: msg})
		}
	}

	if strings.TrimSpace(info.AssetURL) == "" {
		if openURL != nil && info.ReleaseURL != "" {
			openURL(info.ReleaseURL)
			return nil
		}
		return fmt.Errorf("未找到当前平台的安装包资产")
	}

	fileName := info.AssetName
	if fileName == "" {
		fileName = "Orange-Time-Update"
	}
	destPath := filepath.Join(os.TempDir(), fmt.Sprintf("orange-time-%s-%s", info.LatestVersion, fileName))

	emit("downloading", 0, "正在下载更新包...")
	if err := downloadFileWithProgress(ctx, info.AssetURL, destPath, func(pct int) {
		emit("downloading", pct, fmt.Sprintf("正在下载更新包... %d%%", pct))
	}); err != nil {
		return fmt.Errorf("下载更新失败: %w", err)
	}

	emit("applying", 100, "下载完成，正在启动更新程序...")
	if err := applyDownloadedPackage(destPath, openURL); err != nil {
		return err
	}

	emit("done", 100, "正在应用更新...")
	if quitFn != nil {
		go func() {
			time.Sleep(350 * time.Millisecond)
			quitFn()
		}()
	}
	return nil
}

func downloadFileWithProgress(ctx context.Context, url, destPath string, onPct func(int)) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Orange-Time-Updater")

	client := &http.Client{Timeout: 10 * time.Minute}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	tmpPath := destPath + ".part"
	f, err := os.Create(tmpPath)
	if err != nil {
		return err
	}

	total := resp.ContentLength
	var written int64
	lastPct := -1
	buf := make([]byte, 32*1024)

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, wErr := f.Write(buf[:n]); wErr != nil {
				_ = f.Close()
				_ = os.Remove(tmpPath)
				return wErr
			}
			written += int64(n)
			if total > 0 && onPct != nil {
				pct := int(written * 100 / total)
				if pct > 100 {
					pct = 100
				}
				if pct != lastPct {
					lastPct = pct
					onPct(pct)
				}
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			_ = f.Close()
			_ = os.Remove(tmpPath)
			return readErr
		}
	}

	if err := f.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	_ = os.Remove(destPath)
	return os.Rename(tmpPath, destPath)
}
