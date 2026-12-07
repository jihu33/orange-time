#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-$(uname -m)}"
if [ "$ARCH" = "x86_64" ]; then
  ARCH="amd64"
elif [ "$ARCH" = "aarch64" ]; then
  ARCH="arm64"
fi

VERSION="${2:-1.0.0}"
VERSION="${VERSION#v}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$ROOT/dist"
STAGE_DIR="$DIST_DIR/_dmg_stage_$ARCH"
APP_BUNDLE="$STAGE_DIR/Orange-Time.app"

rm -rf "$STAGE_DIR"
mkdir -p "$DIST_DIR" "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

CGO_FLAGS=()
if [ "$ARCH" = "amd64" ]; then
  CGO_FLAGS=(CGO_CFLAGS="-arch x86_64" CGO_LDFLAGS="-arch x86_64")
fi

echo "==> 1/4 Building embedded web dashboard..."
(cd "$ROOT/server/web-dashboard" && pnpm install --frozen-lockfile && pnpm run build)

echo "==> 2/4 Building macOS ($ARCH) orange-time-server..."
(cd "$ROOT/server" && CGO_ENABLED=0 GOOS=darwin GOARCH="$ARCH" go build -trimpath -ldflags="-s -w" -o "$APP_BUNDLE/Contents/MacOS/orange-time-server" ./cmd/orange-time-server)

echo "==> 3/4 Building desktop frontend & macOS ($ARCH) orange-time..."
(cd "$ROOT/desktop/frontend" && pnpm install --frozen-lockfile && pnpm run build)
(cd "$ROOT/desktop" && env CGO_ENABLED=1 GOOS=darwin GOARCH="$ARCH" "${CGO_FLAGS[@]}" go build -trimpath -ldflags="-s -w -X orange-time/desktop/internal/updater.Version=v${VERSION}" -o "$APP_BUNDLE/Contents/MacOS/orange-time" .)
chmod +x "$APP_BUNDLE/Contents/MacOS/orange-time" "$APP_BUNDLE/Contents/MacOS/orange-time-server"

# Generate AppIcon.icns from desktop/assets/appicon.png when running on macOS
if command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1; then
  ICONSET="$STAGE_DIR/AppIcon.iconset"
  mkdir -p "$ICONSET"
  SRC_PNG="$ROOT/desktop/assets/appicon.png"
  for sz in 16 32 128 256 512; do
    sips -z "$sz" "$sz" "$SRC_PNG" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
    sz2=$((sz * 2))
    sips -z "$sz2" "$sz2" "$SRC_PNG" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  rm -rf "$ICONSET"
fi

cat > "$APP_BUNDLE/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Orange-Time</string>
  <key>CFBundleDisplayName</key><string>Orange-Time</string>
  <key>CFBundleIdentifier</key><string>com.orangetime.desktop</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleExecutable</key><string>orange-time</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

echo "==> 4/4 Creating standard drag-to-Applications DMG..."
ln -s /Applications "$STAGE_DIR/Applications"

DMG_OUT="$DIST_DIR/Orange-Time-AllInOne-macos-$ARCH.dmg"
rm -f "$DMG_OUT"
hdiutil create -volname "Orange-Time" -srcfolder "$STAGE_DIR" -ov -format UDZO "$DMG_OUT"

rm -rf "$STAGE_DIR"
echo "Done! macOS DMG generated at: $DMG_OUT"
