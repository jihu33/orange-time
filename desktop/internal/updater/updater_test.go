package updater

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestIsNewerVersion(t *testing.T) {
	cases := []struct {
		cur  string
		rem  string
		want bool
	}{
		{"v1.0.0", "v1.0.1", true},
		{"1.0.0", "v1.2.0", true},
		{"v1.2.0", "v1.10.0", true},
		{"v1.2.3", "v1.2.3", false},
		{"v2.0.0", "v1.9.9", false},
		{"dev", "v1.0.0", false},
		{"v1.0.0", "invalid", false},
	}
	for _, tc := range cases {
		if got := IsNewerVersion(tc.cur, tc.rem); got != tc.want {
			t.Errorf("IsNewerVersion(%q, %q) = %v, want %v", tc.cur, tc.rem, got, tc.want)
		}
	}
}

func TestCheckForUpdateTimeoutSilent(t *testing.T) {
	slowTransport := roundTripFunc(func(r *http.Request) (*http.Response, error) {
		select {
		case <-r.Context().Done():
			return nil, r.Context().Err()
		case <-time.After(500 * time.Millisecond):
			return &http.Response{
				StatusCode: http.StatusOK,
				Body:       io.NopCloser(strings.NewReader(`{"tag_name":"v2.0.0"}`)),
			}, nil
		}
	})

	start := time.Now()
	info := checkForUpdateWithClient(context.Background(), "v1.0.0", DefaultReleaseAPIURL, 100*time.Millisecond, "windows", "amd64", slowTransport)
	elapsed := time.Since(start)

	if info != nil {
		t.Fatalf("expected nil on timeout, got %+v", info)
	}
	if elapsed < 80*time.Millisecond || elapsed > 350*time.Millisecond {
		t.Fatalf("expected timeout around 100ms, elapsed=%v", elapsed)
	}
}

func TestCheckForUpdateNetworkErrorSilent(t *testing.T) {
	err500 := roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusInternalServerError,
			Body:       io.NopCloser(strings.NewReader("server error")),
		}, nil
	})
	netErr := roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return nil, errors.New("dial tcp: no such host")
	})

	if info := checkForUpdateWithClient(context.Background(), "v1.0.0", DefaultReleaseAPIURL, time.Second, "windows", "amd64", err500); info != nil {
		t.Fatalf("expected nil on HTTP 500, got %+v", info)
	}
	if info := checkForUpdateWithClient(context.Background(), "v1.0.0", DefaultReleaseAPIURL, time.Second, "windows", "amd64", netErr); info != nil {
		t.Fatalf("expected nil on network error, got %+v", info)
	}
	if info := checkForUpdateWithClient(context.Background(), "dev", DefaultReleaseAPIURL, time.Second, "windows", "amd64", err500); info != nil {
		t.Fatalf("expected nil for dev build, got %+v", info)
	}
}

func TestCheckForUpdateMatchesPlatformAsset(t *testing.T) {
	okTransport := roundTripFunc(func(r *http.Request) (*http.Response, error) {
		body := `{
			"tag_name": "v1.3.0",
			"body": "修复若干问题并优化体验",
			"html_url": "https://github.com/jihu33/orange-time/releases/tag/v1.3.0",
			"assets": [
				{"name": "Orange-Time-AllInOne-Setup-windows-amd64.exe", "browser_download_url": "https://example.com/win.exe"},
				{"name": "Orange-Time-AllInOne-macos-arm64.dmg", "browser_download_url": "https://example.com/mac-arm64.dmg"}
			]
		}`
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(body)),
		}, nil
	})

	winInfo := checkForUpdateWithClient(context.Background(), "v1.2.0", DefaultReleaseAPIURL, time.Second, "windows", "amd64", okTransport)
	if winInfo == nil || winInfo.LatestVersion != "v1.3.0" || winInfo.AssetURL != "https://example.com/win.exe" {
		t.Fatalf("unexpected winInfo: %+v", winInfo)
	}

	macInfo := checkForUpdateWithClient(context.Background(), "v1.2.0", DefaultReleaseAPIURL, time.Second, "darwin", "arm64", okTransport)
	if macInfo == nil || macInfo.AssetURL != "https://example.com/mac-arm64.dmg" {
		t.Fatalf("unexpected macInfo: %+v", macInfo)
	}

	// Up-to-date returns nil.
	if same := checkForUpdateWithClient(context.Background(), "v1.3.0", DefaultReleaseAPIURL, time.Second, "windows", "amd64", okTransport); same != nil {
		t.Fatalf("expected nil when already latest, got %+v", same)
	}
}
