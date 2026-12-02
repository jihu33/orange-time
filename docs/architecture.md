# Orange-Time 需求规格与软件架构设计方案（定稿版）

## 一、 需求规格完整定稿

### 1.1 核心业务规则总表

| 核心维度 | 定稿规则说明 |
| :--- | :--- |
| **记录基本单位（三态事件模型）** | 系统以 **“事件（Event）”** 为基本记录单位，支持分别记录 `游戏名称` 与 `学习名称`，共三种形态：<br>1. **复合对冲事件**（`游戏时长 + 学习时长`）：完结时若 `学习时长 >= 游戏时长` 记为 **【成功 ✅】**；若 `学习时长 < 游戏时长` 记为 **【失败 ❌】**；<br>2. **单独的学习事件**（仅 `学习时长`，含在家学习及带笔记本出门学习）：完结即记为 **【成功 ✅】**；<br>3. **单独的游戏事件**（仅 `游戏时长`，未配学习）：完结即记为 **【失败 ❌】**。 |
| **事件内顺序与不结转原则** | 通过区分 **【暂停/待接力】** 与 **【完结事件】** 两个动作，同一事件内既支持 **“先游戏 → 后接力学习 → 完结”**，也支持 **“先学习（点待接力）→ 后接力游戏 → 完结”**（若学完不玩游戏直接点完结，即为单独学习成功事件）。**时长不跨事件、不跨天累计结转。** |
| **作息分界与严格一刀切** | 按设定的 **固定作息时间点**（默认凌晨 `04:00`，可在设置中调整）划分逻辑日。到达分界时刻执行 **严格一刀切结算**：立即截断正在运行的计时切片，将前一日所有未完结事件强制完结并按当时 `学习时长 >= 游戏时长` 严格判定成败，计时器重置回新一日待机状态（倒逼不跨点熬夜拖延）。 |
| **双轨设备时长统计** | **并列展示两套独立统计维度**：<br>① **设备每日活跃总时长（后台静默统计）**：两台 Win11（及未来 Mac）开机即在后台静默统计真实活跃使用时长（不互斥），与 iPhone 14 同步的屏幕使用时间并列展示；<br>② **手动自律事件账本（前台计时器）**：电脑开机默认待机，手动输入/选择事件点击【开始】才进入事件计时。 |
| **跨电脑互斥与同机双模** | 同一台电脑既可计【学习】也可计【游戏】；跨电脑仅在**手动点击新电脑的【开始 / 接力本事件】按钮时**抢占互斥锁，支持在电脑 A 玩完游戏后走到电脑 B 接力同一事件完成学习。 |
| **防挂机自动暂停保护** | 前台事件计时期间，若**连续 15~20 分钟（可配置，默认 15 分钟）无键鼠/手柄输入，且无音频/视频播放**，自动暂停当前阶段并回拨剔除无人挂机时长。 |
| **笔记本外出离线模式** | 带笔记本出门无家庭局域网时，自动切换为 **“外出纯学习模式”**：仅提供单独学习事件计时（完结直接记为 **【成功 ✅】**，无需对冲补齐），同时后台正常记录笔记本活跃总时长；回家连上局域网后自动同步至 Ubuntu。 |
| **iPhone 14 同步** | 采用 **“屏幕使用时间截屏 → 左下角点分享 → 快捷指令提取文字一键发给 Ubuntu 入库”**（支持同日覆盖更新及次日早上补传“昨天”截图）；仅做设备时长记录，不参与事件成败核算。 |
| **全栈技术选型** | 桌面端（Win11 & 预留 macOS）：**Wails v3 (Go) + React + TypeScript + TailwindCSS**；<br>Ubuntu 服务端与内嵌 Web 看板：**Go + SQLite (WAL) + React + TypeScript + TailwindCSS**（Docker 容器化部署）。 |

---

### 1.2 家庭设备矩阵与职责定位

| 设备 | 系统 | 是否装客户端 | 后台活跃时长统计 | 前台手动事件计时 | 离线能力 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Win11 电脑 1（主力/笔记本）** | Windows 11 | 是（开机自启） | **是**（静默记录） | **是**（参与互斥，学习/游戏双模） | **支持**（出门切换纯学习离线缓存，回家自动同步） |
| **Win11 电脑 2（游戏台式机）** | Windows 11 | 是（开机自启） | **是**（静默记录） | **是**（参与互斥，学习/游戏双模） | 局域网常连（服务端短暂重启时本地缓冲容错） |
| **家庭服务器** | Ubuntu | 服务端容器 | **否**（不计使用时间） | 否 | 7×24 运行互斥协调中心、数据库、定时一刀切结算与 Web 看板 |
| **主力手机** | iPhone 14 | 快捷指令配置 | **是**（截屏分享入库） | **否**（不用计时、不参与对冲） | 可随时在家庭 Wi-Fi 下补传当日或昨日截屏 |
| **未来 Mac *(预留)*** | macOS | 是（同一套源码编译） | **是**（静默记录） | **是**（参与互斥 + 顶部菜单栏显示） | 支持外出纯学习离线缓存；未来可直读 `knowledgeC.db` 自动同步 iPhone 屏幕时间 |

---

## 二、 核心状态机与交互流转定稿

### 2.1 事件三态生命周期与“到点严格一刀切”状态机

统一完结判定准则（完结时若 `total_game_sec + total_study_sec > 0`）：
$$\text{Status} = \begin{cases} \text{SUCCESS (成功)} & \text{if } \text{total\_study\_sec} \ge \text{total\_game\_sec} \\ \text{FAILED (失败)} & \text{if } \text{total\_study\_sec} < \text{total\_game\_sec} \end{cases}$$

```mermaid
stateDiagram-v2
    [*] --> 待机无活跃事件: 开机启动组件 / 新作息日开启

    待机无活跃事件 --> 学习计时运行中: 填写学习名 + 点击[开始学习]
    待机无活跃事件 --> 游戏计时运行中: 填写游戏名 + 点击[开始游戏]

    学习计时运行中 --> 事件挂起待接力: 点击[暂停 / 待接力] (或15~20m无活动自动暂停)
    学习计时运行中 --> 游戏计时运行中: 同机或跨机点击[接力本事件-转游戏]
    学习计时运行中 --> 事件完结归档: 点击[完结事件] / 到达作息分界点(严格一刀切)

    游戏计时运行中 --> 事件挂起待接力: 点击[暂停 / 待接力] (或15~20m无活动自动暂停)
    游戏计时运行中 --> 学习计时运行中: 同机或跨机点击[接力本事件-转学习]
    游戏计时运行中 --> 事件完结归档: 点击[完结事件] / 到达作息分界点(严格一刀切)

    事件挂起待接力 --> 学习计时运行中: 在任一电脑点击[继续/接力学习]
    事件挂起待接力 --> 游戏计时运行中: 在任一电脑点击[继续/接力游戏]
    事件挂起待接力 --> 事件完结归档: 点击[完结事件] / 新建下一事件 / 到达作息分界点(严格一刀切)

    state 事件完结归档 {
        [*] --> 核算总时长
        核算总时长 --> 成功_SUCCESS: 学习时长 >= 游戏时长 (含单独学习事件)
        核算总时长 --> 失败_FAILED: 学习时长 < 游戏时长 (含单独游戏事件)
    }

    成功_SUCCESS --> 待机无活跃事件: 重置为待机态
    失败_FAILED --> 待机无活跃事件: 重置为待机态
```

### 2.2 跨电脑互斥抢占与事件接力时序图

```mermaid
sequenceDiagram
    participant GamePC as Win11 电脑B
    participant Server as Ubuntu 服务端 (Go)
    participant StudyPC as Win11 电脑A

    Note over GamePC: 选[游戏] 输入"CS2" 点击[开始]
    GamePC->>Server: WS: StartEvent(phase=GAME, gameTitle="CS2")
    Server-->>GamePC: 授予互斥锁, 事件#101开启 (GAME 计时中)
    Server-->>StudyPC: 广播状态: 事件#101 [CS2 游戏中 00:00 -> ...]

    Note over GamePC,StudyPC: 玩了 45 分钟后起身直接走到电脑A前, 输入"刷算法"并手动点[接力学习]
    StudyPC->>Server: WS: RelayEvent(eventID=#101, phase=STUDY, studyTitle="刷算法")
    Server->>Server: 1. 回收电脑B互斥锁并闭合GAME切片(45m)
    Server->>Server: 2. 授予电脑A互斥锁并开启STUDY切片
    Server-->>GamePC: 推送抢占通知: 电脑B退回待机只读展示态
    Server-->>StudyPC: 电脑A进入学习计时 (实时显示进度 00:00 / 目标 45:00)

    Note over StudyPC: 学满 46 分钟后点击[完结事件]
    StudyPC->>Server: WS: FinishEvent(eventID=#101)
    Server->>Server: 校验 46m >= 45m -> 盖章【SUCCESS 成功】入库
    Server-->>StudyPC: 广播事件完结, 双端归回[待机无活跃事件]
```

### 2.3 作息分界点“严格一刀切”执行逻辑

假设设定作息分界时间为每日 **`04:00:00`**：
1. 服务端高精度定时器在 `04:00:00` 准点触发 `DailyHardCutoff()`：
   - 若当前存在正在计时的 `EVENT_SEGMENTS`，立即以 `04:00:00` 为 `end_at` 强制截断闭合该切片；
   - 对所属前一日（如 `2026-12-02`）仍处于 `ACTIVE` 状态的事件立即执行完结结算：即使当时正在挑灯补学但差 1 分钟未满游戏时长（如游戏 `60m`、截至 `04:00` 仅学 `59m`），也严格判定为 **`FAILED（失败）`**；
   - 向所有在线桌面客户端推送 `DAY_CUTOFF_RESET` 事件，所有客户端计时器立即停表并回到新一日（`2026-12-03`）的 **待机未计时** 状态，同时轻提示“已到达 04:00 作息分界点，昨日事件已结算归档”。
2. 离线笔记本的本地对齐：
   - 笔记本在户外离线时同样读取同步到本地的作息分界时间配置（默认 `04:00`），跨过分界点自动截断本地学习事件并按所属作息日打标。

---

## 三、 技术架构与核心模块设计

### 3.1 技术栈全景（Go + Wails v3 + React + TypeScript + TailwindCSS）

```mermaid
flowchart TB
    subgraph ClientApp["桌面端: Wails v3 (Win11 & 预留 macOS)"]
        UI_Widget["React + TS + TailwindCSS (无边框半透明悬浮挂件 + 交互抽屉)"]
        Tray["Wails v3 SystemTray (Win11 托盘 / macOS 菜单栏实时时长)"]
        subgraph GoClient["Go 客户端内核"]
            BgTracker["轨道A: 后台设备活跃采集协程 (每10s探活/按分钟落盘)"]
            FgTimer["轨道B: 前台事件计时器 + 15~20m智能防挂机"]
            LocalStore[("本地 SQLite (离线事件与设备时长队列)")]
            OSProbe["OS 抽象层 (Build Tags: Windows Win32/WASAPI/XInput | macOS Cocoa/CoreAudio)"]
        end
        UI_Widget <-->|"Wails v3 强类型绑定 & Events"| GoClient
        Tray <--> GoClient
        BgTracker & FgTimer --> OSProbe
        BgTracker & FgTimer --> LocalStore
    end

    subgraph iOS["iPhone 14"]
        SC["屏幕时间截屏 -> 分享 -> 快捷指令(离线提取文本) -> HTTP POST"]
    end

    subgraph ServerApp["Ubuntu 服务端: Go 单体容器 + SQLite"]
        WSHub["WebSocket 协调中心 (跨机互斥锁 & 事件实时接力)"]
        HTTPAPI["REST API (离线重连批量同步 / iPhone 屏幕时间入库 / 报表查询)"]
        CutoffCron["04:00 严格一刀切结算调度器"]
        MainDB[("中心 SQLite 数据库 (WAL 模式)")]
        DashUI["内嵌 Web 统计看板 (React + TS + TailwindCSS)"]

        WSHub & HTTPAPI & CutoffCron --> MainDB
        DashUI --> HTTPAPI
    end

    GoClient <-->|"局域网在线: WebSocket"| WSHub
    LocalStore -->|"回家联网自动重放同步"| HTTPAPI
    SC -->|"JSON Payload"| HTTPAPI
```

### 3.2 关键底层工程细节

1. **桌面悬浮组件防遮挡与防误触（游戏机友好）**：
   - 窗口采用 Wails v3 `Frameless: true` + `AlwaysOnTop: true` + `BackgroundTypeTransparent`，使用 React + TailwindCSS 渲染毛玻璃紧凑胶囊（展开态显示模式选择与输入框，折叠态仅显示小巧计时胶条）。
   - 提供 **鼠标穿透锁定（Click-Through）** 与 **全局热键（如 `Alt + Shift + T`）**：玩全屏无边框游戏时开启穿透，鼠标点击直接穿过挂件作用到游戏画面，绝不抢焦点；按热键随时恢复可点击状态。
2. **四维智能防挂机探针（`OSProbe` 接口）**：
   - 同时满足以下**全部四项为空闲**连续达到阈值（`15~20 分钟` 可调）才触发自动暂停：
     1. 无键盘/鼠标输入（Win11 `GetLastInputInfo` / macOS `CGEventSourceSecondsSinceLastEventType`）；
     2. 无游戏手柄操作（Win11 `XInputGetState` 数据包计数变化 / macOS `IOHIDManager`）；
     3. 无系统音频输出（Win11 `IAudioMeterInformation::GetPeakValue` / macOS `CoreAudio` 活跃流）；
     4. 无视频播放器阻止息屏标志（Win11 `GetThreadExecutionState` / macOS `IOPMAssertion`）。
   - 后台“电脑开机活跃总时长”复用同一套 `OSProbe`（未锁屏未休眠 + 近 5 分钟有输入或有音视频播放即累计本机活跃秒数）。
3. **iPhone 截屏快捷指令幂等解析**：
   - 快捷指令接收分享图片 → 调用 iOS 原生 `从图像中提取文本` → POST 文本与时间戳至 Ubuntu `/api/v1/iphone/screentime`。
   - Go 服务端正则提取中文/英文格式总时长（如 `4小时28分钟` / `4h 28m`）及日期词（识别 `今天`、`昨天` 或具体 `M月D日`，注意结合当前作息分界换算自然日日期），对 `DEVICE_DAILY_USAGE` 执行按日 `UPSERT` 覆盖更新。

---

### 3.3 定稿数据库模型（SQLite Schema）

```mermaid
erDiagram
    LOGICAL_DAYS ||--o{ EVENTS : contains
    LOGICAL_DAYS ||--o{ DEVICE_DAILY_USAGE : aggregates
    DEVICES ||--o{ DEVICE_DAILY_USAGE : reports
    EVENTS ||--o{ EVENT_SEGMENTS : comprises
    DEVICES ||--o{ EVENT_SEGMENTS : runs

    DEVICES {
        string id PK "设备UUID"
        string name "如 Win11-主力机 / Win11-游戏机 / iPhone14 / Mac"
        string os_type "windows | macos | ios"
        string default_phase "STUDY | GAME"
        boolean study_only_when_offline "断网时是否锁定纯学习模式"
        datetime last_seen_at "最后在线时间"
    }

    LOGICAL_DAYS {
        string day_date PK "作息日标识 (YYYY-MM-DD)"
        datetime start_at "作息日起点 (如当日 04:00:00)"
        datetime end_at "作息日终点 (如次日 04:00:00)"
        boolean is_settled "是否已执行一刀切封账"
        int success_event_count "成功事件数"
        int failed_event_count "失败事件数"
    }

    DEVICE_DAILY_USAGE {
        string id PK "记录ID (day_date + device_id 唯一索引)"
        string day_date FK "所属作息日"
        string device_id FK "关联设备 (两台Win11 / iPhone14 / 未来Mac)"
        int active_sec "当日设备真实活跃总秒数"
        string source "DESKTOP_BG_PROBE | IOS_SHORTCUT | MAC_KNOWLEDGEC"
        string raw_payload "可选: 快捷指令原始识别文本"
        datetime updated_at "最后同步时间"
    }

    EVENTS {
        string id PK "事件UUID (客户端可离线生成)"
        string day_date FK "归属作息日"
        string game_title "游戏事件名 (可为空)"
        string study_title "学习事件名 (可为空)"
        int total_game_sec "累计游戏秒数"
        int total_study_sec "累计学习秒数"
        string status "RUNNING | PAUSED_RELAY | SUCCESS | FAILED"
        string close_trigger "USER_FINISH | NEXT_EVENT | HARD_CUTOFF | OFFLINE_STUDY_FINISH"
        datetime created_at "创建时间"
        datetime closed_at "完结时间"
    }

    EVENT_SEGMENTS {
        string id PK "计时切片UUID"
        string event_id FK "关联事件ID"
        string device_id FK "执行设备ID"
        string phase "GAME | STUDY"
        datetime start_at "切片开始时间"
        datetime end_at "切片结束时间"
        int duration_sec "有效秒数"
        string stop_reason "MANUAL_PAUSE | RELAY_SWITCH | PREEMPTED | IDLE_TIMEOUT | USER_FINISH | HARD_CUTOFF"
        boolean synced "离线切片同步标记"
    }
```

---

### 3.4 Monorepo 工程目录规划（`d:\huhu\orange-time`）

前后端均高度统一（后端全 Go，前端全 React + TypeScript + TailwindCSS），目录结构清晰解耦：

```text
d:\huhu\orange-time\
├── go.work                        # Go Workspace 管理 shared / server / desktop
├── shared/
│   ├── go/                        # Go 共享包: 领域实体、事件成败状态机、WS消息协议
│   └── ui-types/                  # TypeScript 共享类型定义 (供桌面端与Web看板共用)
├── server/                        # Ubuntu 服务端 (Go + SQLite + Docker Compose)
│   ├── cmd/orange-time-server/    # 服务端入口 (内嵌构建后的 web-dashboard 静态资源)
│   ├── internal/
│   │   ├── coordinator/           # WebSocket 跨机互斥锁与活跃事件实时接力状态机
│   │   ├── cutoff/                # 作息分界点严格一刀切定时调度器
│   │   ├── iosparse/              # iPhone 屏幕使用时间文本解析器
│   │   ├── syncer/                # 笔记本离线事件与后台活跃时长幂等合并服务
│   │   └── storage/               # SQLite (WAL) 仓储实现
│   ├── web-dashboard/             # 每日统计看板前端 (React + TS + TailwindCSS + Vite)
│   ├── Dockerfile
│   └── docker-compose.yml
├── desktop/                       # 桌面客户端 (Wails v3 + Go + React + TS + TailwindCSS)
│   ├── main.go                    # Wails v3 应用、无边框置顶窗与 SystemTray 装配
│   ├── internal/
│   │   ├── appservice/            # 暴露给 React 前端的 Wails v3 Service 绑定
│   │   ├── bgtracker/             # 轨道A: 后台静默电脑活跃时长记录器
│   │   ├── eventtimer/            # 轨道B: 前台事件计时器 + 15~20m防挂机自动暂停
│   │   ├── offlinesync/           # 本地 SQLite 持久化与局域网重连自动同步协程
│   │   └── osprobe/               # 跨平台探针接口
│   │       ├── probe_windows.go   # Win11: Win32 + XInput + CoreAudio WASAPI + 穿透窗
│   │       └── probe_darwin.go    # macOS: Cocoa + CoreAudio + IOPM + MenuBar 预留
│   └── frontend/                  # 桌面计时器悬浮组件前端 (React + TS + TailwindCSS)
└── docs/
    ├── architecture.md            # 项目架构与协议文档
    └── ios-shortcut-guide.md      # iPhone 14 截屏分享快捷指令配置说明
```

---

## 四、 推荐分阶段开发路线（待启动编码时参考）

1. **阶段一：共享协议与 Ubuntu 服务端核心（`shared/` + `server/`）**
   - 完成 SQLite 表结构、三态事件状态机、WebSocket 跨机互斥与接力服务、作息分界点严格一刀切调度器、离线同步接口与 iPhone 屏幕时间文本解析接口。
2. **阶段二：Wails v3 桌面客户端内核与系统探针（`desktop/internal/`）**
   - 实现 Win11 系统探针（键鼠/手柄/音频/防息屏/锁屏检测 + macOS 接口骨架）、后台电脑活跃时长静默统计、本地离线 SQLite 存储与断网自动切换“外出纯学习模式”。
3. **阶段三：Wails v3 桌面悬浮计时组件 UI（`desktop/frontend/`）**
   - 使用 React + TypeScript + TailwindCSS 构建毛玻璃桌面胶囊组件（待机录入、同机/跨机接力、完结结算、游戏鼠标穿透模式与快捷键、开机自启与托盘菜单）。
4. **阶段四：Web 每日统计看板与 iPhone 快捷指令联调（`web-dashboard/` + `docs/`）**
   - 构建响应式每日账本看板（并列展示两台电脑 + iPhone 的每日设备活跃时长、事件成败时间轴与日历达标率），编写 Docker Compose 部署配置与 iPhone 14 快捷指令导入指南。
