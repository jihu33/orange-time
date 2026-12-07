package payload

import (
	"compress/gzip"
	"embed"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

//go:embed all:files
var embeddedFS embed.FS

const (
	DesktopArchive = "files/desktop.gz"
	ServerArchive  = "files/server.gz"
)

// EmbeddedSource reads compressed desktop and server binaries embedded at build time.
type EmbeddedSource struct{}

func (EmbeddedSource) HasPayloads() bool {
	if _, err := embeddedFS.Open(DesktopArchive); err != nil {
		return false
	}
	if _, err := embeddedFS.Open(ServerArchive); err != nil {
		return false
	}
	return true
}

func (EmbeddedSource) ExtractDesktop(destPath string) error {
	return extractGzipFromFS(embeddedFS, DesktopArchive, destPath)
}

func (EmbeddedSource) ExtractServer(destPath string) error {
	return extractGzipFromFS(embeddedFS, ServerArchive, destPath)
}

func extractGzipFromFS(fsys embed.FS, srcName, destPath string) error {
	f, err := fsys.Open(srcName)
	if err != nil {
		return fmt.Errorf("open embedded payload %s: %w (build installer with scripts/build-installer)", srcName, err)
	}
	defer f.Close()

	gz, err := gzip.NewReader(f)
	if err != nil {
		return fmt.Errorf("gzip reader %s: %w", srcName, err)
	}
	defer gz.Close()

	if err := os.MkdirAll(filepath.Dir(destPath), 0o755); err != nil {
		return fmt.Errorf("mkdir for %s: %w", destPath, err)
	}

	tmpPath := destPath + ".tmp"
	out, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return fmt.Errorf("create %s: %w", tmpPath, err)
	}
	if _, err := io.Copy(out, gz); err != nil {
		_ = out.Close()
		_ = os.Remove(tmpPath)
		return fmt.Errorf("extract %s: %w", destPath, err)
	}
	if err := out.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("close %s: %w", tmpPath, err)
	}
	if err := os.Rename(tmpPath, destPath); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("install binary %s: %w", destPath, err)
	}
	return nil
}
