<div align="center">

<img src="./desktop/assets/appicon.png" alt="Orange-Time Logo" width="96" height="96" />

# Orange-Time

**A cross-device 1:1 Study–Game hedge timer and daily screen-time ledger.**

English | [简体中文](./README.zh-CN.md)

[![Release](https://img.shields.io/github/v/release/jihu33/orange-time?style=flat-square&color=f97316)](https://github.com/jihu33/orange-time/releases)
[![Platforms](https://img.shields.io/badge/platform-Windows%2010%2B%20%7C%20macOS%20%7C%20Docker-blue?style=flat-square)](https://github.com/jihu33/orange-time/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/jihu33/orange-time/ci.yml?style=flat-square&label=CI)](https://github.com/jihu33/orange-time/actions/workflows/ci.yml)

</div>

---

## Screenshots

| Desktop Floating Widget | Compact Capsule Mode |
| :---: | :---: |
| <img src="./docs/screenshots/desktop-widget.png" alt="Desktop Floating Widget" width="280" /> | <img src="./docs/screenshots/compact-capsule.png" alt="Compact Capsule Mode" width="180" /> |

### Web Analytics Dashboard

<p align="center">
  <img src="./docs/screenshots/web-dashboard.png" alt="Web Analytics Dashboard" width="100%" />
</p>

---

## Why Orange-Time?

Orange-Time turns self-discipline into a simple, verifiable **1:1 Study–Game hedge rule**:

- **Event-based 1:1 Hedging**: Every foreground session is an **Event** that can include a Game phase, a Study phase, or both (in either order):
  - `Study >= Game` → **Success ✅** (including pure study sessions)
  - `Study < Game` → **Failed ❌** (including unhedged gaming sessions)
- **Strict Daily Cutoff (No Carryover)**: Balances never carry over across days. At the configured daily cutoff time (default `00:00`, customizable in settings), any unfinished event is immediately settled and the timer resets to standby.
- **Dual-Track Tracking**:
  1. **Background Device Screen Time**: Silently records active daily usage across your Windows, macOS, and iPhone devices.
  2. **Foreground Discipline Ledger**: Manually started Study / Game timers with strict cross-device mutual exclusion.

---

## Features

- **Out-of-the-Box Local Mode**: Installs both the desktop widget and a silent local server (`http://127.0.0.1:9003`), automatically paired with zero manual setup.
- **Cross-Device Sync & Event Relay**: Real-time WebSocket state sync with a single active lock — finish gaming on PC A, then walk over to PC B and relay the exact same event into Study mode.
- **Minimalist Floating Widget**: Frameless transparent floating window, compact capsule mode, click-through mode for distraction-free gaming, and native Windows Tray / macOS Menu Bar live timer.
- **Anti-AFK Idle Protection**: Detects keyboard, mouse, gamepad, and audio/video playback; automatically pauses and rolls back idle time after configurable inactivity (default 15 minutes).
- **Offline Pure-Study Mode**: Automatically switches to offline study-only mode when your laptop is away from home, queuing records locally and syncing back once online.
- **Built-in Web Dashboard & iPhone Sync**: Embedded web dashboard with a GitHub-style activity heatmap, daily event ledger, per-device breakdown, and one-tap iPhone Screen Time OCR import via iOS Shortcuts.

---

## Quick Start

Download the installer for your OS from the [GitHub Releases](https://github.com/jihu33/orange-time/releases) page:

### Windows 10 / 11

1. Download **`Orange-Time-AllInOne-Setup-windows-amd64.exe`** *(or `orange-time-client-only-windows-amd64.zip` if connecting to a self-hosted server)*.
2. Run the installer: choose your installation folder and whether to **launch on startup** (also checks and bootstraps WebView2 Runtime if missing).
3. Both `orange-time.exe` (desktop widget) and `orange-time-server.exe` (silent local server) are installed and pre-configured to connect via `http://127.0.0.1:9003` with a `00:00` daily cutoff.

### macOS (Apple Silicon & Intel)

1. Download **`Orange-Time-AllInOne-macos-arm64.dmg`** (Apple Silicon) or **`Orange-Time-AllInOne-macos-amd64.dmg`** (Intel).
2. Drag **`Orange-Time.app`** into **`Applications`** (the local server is bundled inside the app).
3. Open **Orange-Time** and complete the one-step first-launch setup (toggle launch on startup and optional LAN access).

---

## Multi-Device Self-Hosted Server (Optional)

If you want multiple PCs and your iPhone to sync to a 24/7 home server (e.g., Ubuntu / NAS), deploy the server with Docker:

```bash
docker run -d \
  --name orange-time-server \
  --restart unless-stopped \
  -p 9003:9003 \
  -e TZ=Asia/Shanghai \
  -e API_TOKEN=your-secret-token \
  -v /opt/orange-time/data:/app/data \
  ghcr.io/jihu33/orange-time-server:latest
```

Then open **Settings** in each desktop client, set the server URL (e.g. `http://192.168.1.100:9003`) and matching `API_TOKEN`.

- Full Docker / Compose deployment & maintenance guide: [docs/server-docker-deploy.md](./docs/server-docker-deploy.md)
- iPhone Screen Time Shortcut OCR setup guide: [docs/ios-shortcut-guide.md](./docs/ios-shortcut-guide.md)

---

## Configuration & Data Locations

### Local Single-PC Mode

| Platform | Config & Data Directory |
| :--- | :--- |
| **Windows** | `%APPDATA%\OrangeTime\` |
| **macOS** | `~/Library/Application Support/OrangeTime/` |

Key files inside this directory:
- `server.json` — Local server config (`listen_addr`, `port`, `db_path`, `tz`, `api_token`, `log_path`)
- `local.db` — Desktop client settings and offline sync queue
- `server/orange-time.db` — Local server SQLite database (WAL mode)
- `logs/server.log` — Background server log

### Server Environment Variables (Docker / Linux)

Environment variables always take precedence over `server.json`:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `9003` | HTTP / WebSocket listening port |
| `LISTEN_ADDR` | `:9003` | Explicit bind address (e.g. `127.0.0.1:9003` or `0.0.0.0:9003`) |
| `DB_PATH` | `./data/orange-time.db` | SQLite database file path |
| `TZ` | `Asia/Shanghai` (or `Local` in local mode) | Timezone used for daily cutoff calculation |
| `API_TOKEN` | *(empty)* | Optional bearer token protecting API & dashboard access |

---

## Building from Source

### Prerequisites

- **Go** 1.26+
- **Node.js** 24+ and **pnpm** 10+
- **NSIS** (`makensis`, required only for building the Windows installer: `winget install NSIS.NSIS`)

### Run Tests

```bash
go test -v ./shared/go/... ./server/... ./desktop/...
```

### Build Installers

```powershell
# Windows NSIS installer -> dist/Orange-Time-AllInOne-Setup-windows-amd64.exe
./scripts/build-windows-nsis.ps1
```

```bash
# macOS DMG -> dist/Orange-Time-AllInOne-macos-<arch>.dmg
bash scripts/build-macos-dmg.sh arm64   # or amd64
```

For full system design and state-machine details, see [docs/architecture.md](./docs/architecture.md).
