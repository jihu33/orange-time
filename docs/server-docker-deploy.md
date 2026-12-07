# 服务端 Docker 部署与更新指南

本文档整理了 `orange-time-server` 在 Linux 家庭服务器（兼容 Ubuntu / Debian 等发行版）上的两种 Docker 部署方式：

- **方式一：拉取预构建镜像运行**（适合稳定运行，无需在服务器上编译）
- **方式二：从源码 Docker Compose 构建部署**（适合开发测试阶段，无需每次发 Release）

两种方式共用同一持久化数据目录 `/home/dv/orange-time`，可以随时无缝切换且不丢失历史数据。

---

## 方式一：拉取预构建镜像运行（推荐日常稳定使用）

### 1. 生成随机 API Token

桌面端和 iPhone 快捷指令需要填写相同的 Token（如果仅在可信局域网内运行且不需要鉴权，可去掉启动命令中的 `-e API_TOKEN=...` 一行）：

```bash
openssl rand -hex 24
```

### 2. 创建数据目录并启动容器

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

> 若拉取镜像时提示 `denied` / `unauthorized`，说明 GHCR 镜像为私有：请先在服务器上执行 `docker login ghcr.io` 登录，或在 GitHub 仓库的 **Packages** 中将 `orange-time-server` 设为 Public。

### 3. 更新到最新版本

```bash
docker pull ghcr.io/jihu33/orange-time-server:latest
docker rm -f orange-time-server
# 然后重新执行上面的 docker run 命令即可（数据库保存在 /home/dv/orange-time，不会丢失）
```

---

## 方式二：从源码 Docker Compose 构建部署（推荐开发测试）

通过独立的 SSH Deploy Key 拉取私有仓库，并在服务器本地使用单独的 `compose.local.yml`，避免修改仓库自带的 `docker-compose.yml` 导致 `git pull` 冲突或误提交 `API_TOKEN`。

### 1. 准备 Git 与私有仓库 SSH Deploy Key

```bash
# 安装 git（如已安装可跳过）
sudo apt-get update && sudo apt-get install -y git

# 生成专用 SSH 密钥
ssh-keygen -t ed25519 -C "orange-time-server" -f ~/.ssh/id_ed25519_orangetime -N ""

# 查看并复制公钥内容
cat ~/.ssh/id_ed25519_orangetime.pub
```

将公钥添加到 GitHub 私有仓库：
1. 打开仓库 `https://github.com/jihu33/orange-time`
2. 进入 **Settings** → **Deploy keys** → **Add deploy key**
3. Title 填写服务器名称（如 `debian-server`），粘贴公钥内容，保持只读（不勾选 Allow write access），点击 **Add key**

配置 SSH 自动使用该密钥并测试连接：

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-orangetime
  HostName github.com
  User git
  IdentityFile ~/.ssh/id_ed25519_orangetime
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config

# 测试连接（首次提示 yes/no 输入 yes）
ssh -T git@github-orangetime
```

看到 `Hi jihu33/orange-time! You've successfully authenticated...` 即表示配置成功。

### 2. 克隆源码到 `/home/projects`

```bash
mkdir -p /home/projects
cd /home/projects
git clone git@github-orangetime:jihu33/orange-time.git
```

### 3. 创建本地专用 `compose.local.yml`

创建持久化目录（如已存在可跳过）：

```bash
mkdir -p /home/dv/orange-time
```

在 `server/` 下创建 `compose.local.yml`（将 `<你的API_TOKEN>` 替换为真实 Token）：

```bash
cat > /home/projects/orange-time/server/compose.local.yml <<'EOF'
services:
  orange-time-server:
    build:
      context: ..
      dockerfile: server/Dockerfile
    container_name: orange-time-server
    restart: unless-stopped
    ports:
      - "9003:9003"
    environment:
      - PORT=9003
      - DB_PATH=/app/data/orange-time.db
      - TZ=Asia/Shanghai
      - API_TOKEN=<你的API_TOKEN>
    volumes:
      - /home/dv/orange-time:/app/data
EOF
```

将其加入本地 Git 忽略列表，防止误提交：

```bash
echo "server/compose.local.yml" >> /home/projects/orange-time/.git/info/exclude
```

### 4. 构建并启动

如果之前通过方式一运行过同名容器，先移除旧容器（数据在 `/home/dv/orange-time` 不会丢失）：

```bash
docker rm -f orange-time-server
```

从源码构建并后台启动：

```bash
cd /home/projects/orange-time/server
docker compose -f compose.local.yml up -d --build
```

### 5. 后续更新步骤（开发测试日常迭代）

#### 标准更新流程

在开发机提交并 `git push` 后，登录服务器依次执行：

```bash
# 1. 进入项目目录并拉取最新代码
cd /home/projects/orange-time
git pull

# 2. 重新从源码构建镜像并平滑替换容器（数据库保存在 /home/dv/orange-time，不会丢失）
docker compose -f server/compose.local.yml up -d --build

# 3. 查看启动日志确认无报错（按 Ctrl+C 退出日志跟踪）
docker logs -f --tail 50 orange-time-server
```

#### 一行快捷更新命令

```bash
cd /home/projects/orange-time && git pull && docker compose -f server/compose.local.yml up -d --build
```

#### 切换到其他开发分支测试

```bash
cd /home/projects/orange-time
git fetch origin
git checkout <分支名>
git pull
docker compose -f server/compose.local.yml up -d --build
```

#### 强制无缓存重新构建（排查依赖或前端缓存问题）

```bash
cd /home/projects/orange-time
docker compose -f server/compose.local.yml build --no-cache
docker compose -f server/compose.local.yml up -d
```

#### 更新后清理旧镜像（可选，避免反复构建占满空间）

```bash
docker image prune -f
```

---

## 常用运维与排障命令

### 访问 Web 每日时间账本看板

浏览器访问：`http://<服务器IP>:9003`

### 查看运行日志

```bash
docker logs -f orange-time-server
```

### 忘记 API Token 时如何查看

```bash
# 容器运行或停止时均可查看
docker inspect orange-time-server --format '{{range .Config.Env}}{{println .}}{{end}}' | grep API_TOKEN

# 或容器运行中直接查看
docker exec orange-time-server printenv API_TOKEN
```

### 清理旧镜像与构建缓存（防止占用过多硬盘空间）

频繁从源码构建会产生悬空镜像和构建缓存，可定期清理：

```bash
docker image prune -f && docker builder prune -f
```

查看当前 Docker 磁盘占用：

```bash
docker system df
```
