# Orange-Time

跨设备 1:1 学习-游戏对冲桌面计时器与每日全设备时间账本（Windows 11 + Linux/Docker Server + iPhone，原生架构预留 macOS）。

详细需求规格与架构设计请参阅：[docs/architecture.md](docs/architecture.md)。

---

## 目录结构

- `shared/go/`：双端共享 Go 领域模型、事件三态判定规则与 WebSocket 通信协议
- `server/`：Ubuntu 家庭服务器（纯 Go + SQLite WAL + 内嵌 React/Tailwind Web 每日统计看板 + Docker Compose）
- `desktop/`：Wails v3 桌面客户端（Go 内核 + Win11/macOS 底层探针 + React/TypeScript/TailwindCSS 悬浮挂件）
- `docs/`：定稿架构基线、服务端 Docker 部署指南与 iPhone 截屏分享快捷指令指南

---

## 快速部署与运行

### 1. Linux 家庭服务器（Docker 部署，兼容 Ubuntu / Debian 等）

完整部署步骤（含私有仓库 SSH Deploy Key 拉取、从源码 Compose 构建及日常运维命令）请参阅：[docs/server-docker-deploy.md](docs/server-docker-deploy.md)。

#### 方式 A：直接拉取预构建镜像运行（推荐）

先生成一个随机 `API_TOKEN`（桌面端与 iPhone 快捷指令需填写相同 Token；如局域网内无需鉴权，可去掉 `-e API_TOKEN=...` 一行）：

```bash
openssl rand -hex 24
```

创建持久化数据目录并启动容器：

```bash
# 1. 创建持久化数据目录（保存 SQLite 数据库）
mkdir -p /home/dv/orange-time

# 2. 拉取并启动容器（将 <你的API_TOKEN> 替换为上一步生成的随机字符串）
docker run -d \
  --name orange-time-server \
  --restart unless-stopped \
  -p 9003:9003 \
  -e PORT=9003 \
  -e DB_PATH=/app/data/orange-time.db \
  -e TZ=Asia/Shanghai \
  -e API_TOKEN=<你的API_TOKEN> \
  -v /home/dv/orange-time:/app/data \
  ghcr.io/jihu33/orange-time-server:latest
```

常用运维命令：

```bash
# 查看运行日志
docker logs -f orange-time-server

# 更新到最新版本（数据库保存在 /home/dv/orange-time，不会丢失）
docker pull ghcr.io/jihu33/orange-time-server:latest
docker rm -f orange-time-server
# 然后重新执行上面的 docker run 命令即可
```

#### 方式 B：从源码 Docker Compose 构建部署

```bash
cd server
docker compose up -d --build
```

部署完成后，局域网内浏览器访问 `http://<服务器IP>:9003` 即可打开每日时间账本 Web 看板。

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
- 填写服务器地址（如 `http://192.168.1.100:9003`）
- 勾选 **开机自动启动** 即可常驻桌面使用。

### 3. iPhone 屏幕使用时间同步

按照 [docs/ios-shortcut-guide.md](docs/ios-shortcut-guide.md) 在 iPhone 配置系统快捷指令即可一键分享截屏入库。
