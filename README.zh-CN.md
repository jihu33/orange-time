<div align="center">

<img src="./desktop/assets/appicon.png" alt="Orange-Time Logo" width="96" height="96" />

# Orange-Time

**跨设备「学习-游戏 1:1 对冲」桌面计时器与每日屏幕时间账本**

[English](./README.md) | 简体中文

[![Release](https://img.shields.io/github/v/release/jihu33/orange-time?style=flat-square&color=f97316)](https://github.com/jihu33/orange-time/releases)
[![Platforms](https://img.shields.io/badge/platform-Windows%2010%2B%20%7C%20macOS%20%7C%20Docker-blue?style=flat-square)](https://github.com/jihu33/orange-time/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/jihu33/orange-time/ci.yml?style=flat-square&label=CI)](https://github.com/jihu33/orange-time/actions/workflows/ci.yml)

</div>

---

## 界面预览

| 桌面悬浮挂件 | 紧凑胶囊模式 |
| :---: | :---: |
| <img src="./docs/screenshots/desktop-widget.png" alt="桌面悬浮挂件" width="280" /> | <img src="./docs/screenshots/compact-capsule.png" alt="紧凑胶囊模式" width="180" /> |

### Web 统计看板

<p align="center">
  <img src="./docs/screenshots/web-dashboard.png" alt="Web 统计看板" width="100%" />
</p>

---

## 核心理念

Orange-Time 将日常自律抽象为清晰可核验的 **1:1 学习-游戏对冲规则**：

- **事件级 1:1 对冲**：每次前台计时以「事件」为单位，可包含游戏、学习或两者接力（不限先后顺序）：
  - `学习时长 >= 游戏时长` → **成功 ✅**（含单独学习事件）
  - `学习时长 < 游戏时长` → **失败 ❌**（含未补齐学习的游戏事件）
- **严格每日一刀切（不跨天结转）**：到达每日切日时间（默认 `00:00`，可在设置中调整）时，立即截断并结算前一日所有未完结事件，计时器归回待机，倒逼不熬夜拖延。
- **双轨独立统计**：
  1. **设备后台活跃总时长**：静默统计 Windows、macOS 与 iPhone 每日真实活跃时长。
  2. **前台自律事件账本**：手动开启学习 / 游戏计时，跨电脑严格互斥。

---

## 核心特性

- **单机开箱即用**：一键安装桌面端与静默后台本地服务端（默认直连 `http://127.0.0.1:9003`），无需手动部署服务器。
- **多设备实时同步与跨机接力**：基于 WebSocket 的实时状态同步与单活跃互斥锁——支持在 A 电脑玩完游戏后，直接走到 B 电脑接力同一事件完成学习。
- **极简无边框桌面挂件**：透明圆角悬浮窗、紧凑胶囊模式、游戏防误触鼠标穿透，以及 Windows 托盘 / macOS 菜单栏实时时长显示。
- **智能防挂机保护**：识别键鼠、手柄输入与音视频播放状态，连续闲置超过阈值（默认 15 分钟）自动暂停并回拨无人挂机时长。
- **外出离线纯学习模式**：笔记本外出无服务端连接时自动切换为纯学习离线模式，本地队列缓存，连网后自动同步补传。
- **内嵌 Web 统计看板 & iPhone 同步**：内置 GitHub 风格年度活跃热力图、每日事件账本、分设备时长统计，以及 iPhone 屏幕使用时间截屏 OCR 快捷指令一键同步。

---

## 快速开始

前往 [GitHub Releases](https://github.com/jihu33/orange-time/releases) 下载对应平台的安装包：

### Windows 10 / 11

1. 下载 **`Orange-Time-AllInOne-Setup-windows-amd64.exe`**（如仅需连接自建服务端，也可下载便携版 `orange-time-client-only-windows-amd64.zip`）。
2. 运行安装向导，选择安装目录与是否**开机自动启动**（自动检测缺失的 WebView2 Runtime 并引导安装）。
3. 安装程序会同时部署 `orange-time.exe`（桌面端）与 `orange-time-server.exe`（无黑框本地服务端），并自动生成默认互通配置（`http://127.0.0.1:9003`，默认 `00:00` 切日）。

### macOS（Apple Silicon & Intel）

1. 下载 **`Orange-Time-AllInOne-macos-arm64.dmg`**（Apple Silicon）或 **`Orange-Time-AllInOne-macos-amd64.dmg`**（Intel）。
2. 将 **`Orange-Time.app`** 拖入 **`Applications`** 文件夹（本地服务端已内置在应用包中）。
3. 首次打开 **Orange-Time**，在引导页确认开机启动与局域网访问开关即可开始使用。

---

## 多设备自托管部署（可选进阶）

如果你需要多台电脑与 iPhone 同步到 7×24 运行的家庭服务器（Ubuntu / NAS），可使用 Docker 部署服务端：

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

部署完成后，在各桌面端「设置」中填入服务器地址（如 `http://192.168.1.100:9003`）及相同的 `API_TOKEN` 即可。

- 完整 Docker / Compose 部署与运维文档：[docs/server-docker-deploy.md](./docs/server-docker-deploy.md)
- iPhone 屏幕使用时间快捷指令同步指南：[docs/ios-shortcut-guide.md](./docs/ios-shortcut-guide.md)

---

## 配置与数据目录

### 单机本地模式路径

| 平台 | 配置与数据目录 |
| :--- | :--- |
| **Windows** | `%APPDATA%\OrangeTime\` |
| **macOS** | `~/Library/Application Support/OrangeTime/` |

目录内主要文件：
- `server.json`：本地服务端配置（`listen_addr`、`port`、`db_path`、`tz`、`api_token`、`log_path`）
- `local.db`：桌面端客户端配置与离线同步队列
- `server/orange-time.db`：本地服务端 SQLite 账本数据库（WAL 模式）
- `logs/server.log`：本地服务端后台运行日志

### 服务端环境变量（Docker / Linux）

环境变量优先级始终高于 `server.json`：

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `9003` | HTTP / WebSocket 监听端口 |
| `LISTEN_ADDR` | `:9003` | 指定监听地址（如 `127.0.0.1:9003` 或 `0.0.0.0:9003`） |
| `DB_PATH` | `./data/orange-time.db` | SQLite 数据库文件路径 |
| `TZ` | `Asia/Shanghai`（本地模式为 `Local`） | 用于计算每日一刀切分界点的时区 |
| `API_TOKEN` | *（空）* | 可选访问令牌，用于保护 API 与 Web 看板 |

---

## 从源码构建

### 环境要求

- **Go** 1.26+
- **Node.js** 24+ 与 **pnpm** 10+
- **NSIS**（`makensis`，仅构建 Windows 安装包时需要：`winget install NSIS.NSIS`）

### 运行测试

```bash
go test -v ./shared/go/... ./server/... ./desktop/...
```

### 打包安装包

```powershell
# 构建 Windows NSIS 安装包 -> dist/Orange-Time-AllInOne-Setup-windows-amd64.exe
./scripts/build-windows-nsis.ps1
```

```bash
# 构建 macOS 标准 DMG -> dist/Orange-Time-AllInOne-macos-<arch>.dmg
bash scripts/build-macos-dmg.sh arm64   # 或 amd64
```

完整需求规格与状态机设计请参阅 [docs/architecture.md](./docs/architecture.md)。
