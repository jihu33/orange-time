#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-$(uname -m)}"
if [ "$ARCH" = "x86_64" ]; then
  ARCH="amd64"
elif [ "$ARCH" = "aarch64" ]; then
  ARCH="arm64"
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT/dist"
PAYLOAD_DIR="$ROOT/installer/payload/files"
STAGE_DIR="$DIST_DIR/_installer_stage_$ARCH"

mkdir -p "$DIST_DIR" "$PAYLOAD_DIR" "$STAGE_DIR"

CGO_FLAGS=()
if [ "$ARCH" = "amd64" ]; then
  CGO_FLAGS=(CGO_CFLAGS="-arch x86_64" CGO_LDFLAGS="-arch x86_64")
fi

echo "==> 1/5 Building embedded web dashboard..."
(cd "$ROOT/server/web-dashboard" && pnpm install --frozen-lockfile && pnpm run build)

echo "==> 2/5 Building macOS ($ARCH) orange-time-server..."
(cd "$ROOT/server" && CGO_ENABLED=0 GOOS=darwin GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "$STAGE_DIR/orange-time-server" ./cmd/orange-time-server)

echo "==> 3/5 Building desktop frontend & macOS ($ARCH) orange-time..."
(cd "$ROOT/desktop/frontend" && pnpm install --frozen-lockfile && pnpm run build)
(cd "$ROOT/desktop" && env CGO_ENABLED=1 GOOS=darwin GOARCH="$ARCH" "${CGO_FLAGS[@]}" go build -trimpath -ldflags="-s -w" -o "$STAGE_DIR/orange-time" .)

echo "==> 4/5 Compressing payloads into installer..."
gzip -9 -c "$STAGE_DIR/orange-time" > "$PAYLOAD_DIR/desktop.gz"
gzip -9 -c "$STAGE_DIR/orange-time-server" > "$PAYLOAD_DIR/server.gz"

echo "==> 5/5 Building macOS ($ARCH) installer app & DMG..."
(cd "$ROOT/installer/frontend" && pnpm install && pnpm run build)

APP_BUNDLE="$STAGE_DIR/Orange-Time-Installer.app"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
(cd "$ROOT/installer" && env CGO_ENABLED=1 GOOS=darwin GOARCH="$ARCH" "${CGO_FLAGS[@]}" go build -trimpath -ldflags="-s -w" -o "$APP_BUNDLE/Contents/MacOS/orange-time-installer" .)
chmod +x "$APP_BUNDLE/Contents/MacOS/orange-time-installer"

cat > "$APP_BUNDLE/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Orange-Time Installer</string>
  <key>CFBundleDisplayName</key><string>Orange-Time 安装向导</string>
  <key>CFBundleIdentifier</key><string>com.orangetime.installer</string>
  <key>CFBundleVersion</key><string>1.0.0</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundleExecutable</key><string>orange-time-installer</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

DMG_OUT="$DIST_DIR/Orange-Time-Installer-macos-$ARCH.dmg"
rm -f "$DMG_OUT"
hdiutil create -volname "Orange-Time Installer" -srcfolder "$APP_BUNDLE" -ov -format UDZO "$DMG_OUT"

rm -rf "$STAGE_DIR"
echo "Done! Installer generated at: $DMG_OUT"
