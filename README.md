# Orange-Time

跨设备 1:1 学习-游戏对冲桌面计时器与每日全设备时间账本（Windows 11 + Ubuntu Server + iPhone 14，原生架构预留 macOS）。

详细需求规格与架构设计请参阅：[docs/architecture.md](docs/architecture.md)。

---

## 目录结构

- `shared/go/`：双端共享 Go 领域模型、事件三态判定规则与 WebSocket 通信协议
- `server/`：Ubuntu 家庭服务器（纯 Go + SQLite WAL + 内嵌 React/Tailwind Web 每日统计看板 + Docker Compose）
- `desktop/`：Wails v3 桌面客户端（Go 内核 + Win11/macOS 底层探针 + React/TypeScript/TailwindCSS 悬浮挂件）
- `docs/`：定稿架构基线与 iPhone 14 截屏分享快捷指令指南

---

## 快速部署与运行

### 1. Ubuntu 家庭服务器（Docker Compose 一键部署）

```bash
cd server
docker compose up -d --build
```

部署完成后，局域网内浏览器访问 `http://<Ubuntu-IP>:9003` 即可打开每日时间账本 Web 看板。

### 2. Windows 11 / macOS 桌面客户端（Wails v3）

```bash
# 1. 构建桌面悬浮挂件前端
cd desktop/frontend
pnpm install
pnpm build

# 2. 编译桌面客户端（Windows 下会生成 orange-time.exe，macOS 下可直接编译运行）
cd ..
go build -ldflags="-H windowsgui" -o orange-time.exe .
```

首次启动后点击挂件右上角 **⚙️ 设置**：
- 填写本机名称（如 `Win11-学习机` / `Win11-游戏机`）
- 填写 Ubuntu 服务器地址（如 `http://192.168.1.100:9003`）
- 勾选 **开机自动启动** 即可常驻桌面使用。

### 3. iPhone 14 屏幕使用时间同步

按照 [docs/ios-shortcut-guide.md](docs/ios-shortcut-guide.md) 在 iPhone 14 配置系统快捷指令即可一键分享截屏入库。
