# 照见 · 觉察与解脱 —— 技术架构设计文档（Tech Design V1.0）

> [!NOTE]
> **产品名称**：**照见**（副标题：**觉察与解脱**）
> **前置产品文档**：[v1/prd.md](file:///Users/zmf/Project/temp/life-mirror/v1/prd.md)（PRD V1.4）
> **文档定位**：明确 V1 阶段的**场景目标**、**技术栈选型**与**“一切皆插件”全插件微内核架构**，为工程落地与用户 DIY 扩展提供清晰蓝图。

---

## 一、场景与架构目标

本架构围绕四个核心场景目标设计，不做过早的跨端（手机 App / 桌面原生壳）过度设计，先把 **PC 本机网页端** 做美、做稳、做活：

1. **PC 桌面端交付（Tauri 2.0 打包），纯本机隐私闭环**
   * 开发期为标准 PC 网页前后端分离架构，交付时使用 **Tauri 2.0** 打包为轻量级 PC 桌面客户端（macOS / Windows），双击即用、自带系统托盘，无需用户手动敲命令启服务。
   * 底层由 Tauri 拉起本机 FastAPI 伴随进程（Sidecar），仅监听 `127.0.0.1`，**零云端账号、零数据上传、零遥测**；所有数据、记忆档案与插件均存储在用户本机目录（Vault），支持随时用本地编辑器直接阅读和备份。
2. **高颜值、温润无压的网页体验**
   * 采用 PC 网页端成熟且审美上限高的现代 UI 技术栈，打造类似 Notion / Linear 的细腻排版、留白与柔和微动效，契合产品“松绑、治愈、无压”的气质。
3. **完全的前后端解耦与高可测性**
   * 前端专注优雅交互与插件视图渲染，后端专注本机文件读写、数据持久化、AI 编排与插件后端逻辑；双方通过标准的 **REST / SSE + OpenAPI 强类型契约** 通信，各自独立开发与自动化测试。
4. **全插件模式（一切皆插件 · 仿 Obsidian 本地插件体系）**
   * **不管是主界面（导航、首页卡片、页面、主题）还是具体功能（随心记、心情、日记、行程、佛学映照、本地截屏），全部以插件形式存在**。
   * 引导期用户可按个人习惯自由勾选插件（如想写每日日记、每日行程的用户可一键开启对应插件），也支持用户把 DIY 插件放入本机目录即可安装运行。

---

## 二、技术栈选型

### 2.1 技术栈总览

| 层次 | 选型 | 选型理由 |
| :--- | :--- | :--- |
| **桌面打包外壳** | **Tauri 2.0（薄原生壳 + Sidecar）** | 体积小、内存省，把 Web 界面与本机 FastAPI 打包成双击即用的桌面应用；同时原生提供系统托盘、开机自启与后续截屏/前台窗口检测能力 |
| **前端框架** | **React 19 + TypeScript + Vite** | 生态最成熟；Vite 原生 ESM 对动态加载本地前端插件极其友好，开发热更新极快 |
| **样式与组件库** | **Tailwind CSS v4 + shadcn/ui（基于 Radix UI）** | 当前 PC Web 端质感与无障碍标杆，组件源码完全可控，极易定制温润静雅/禅意/轻 RPG 等多套主题 |
| **动效与视觉** | **Motion（Framer Motion）+ Lucide Icons + Recharts / ECharts** | 克制柔和的页面过渡与心情反馈动效；极简线性图标；柔和无压的五维雷达图与心情日历热力图 |
| **前端状态与请求** | **TanStack Query + Zustand + OpenAPI TS 自动生成客户端** | 服务端状态与本地 UI 状态分离；直接基于后端 OpenAPI Schema 生成类型安全客户端，彻底前后端解耦 |
| **本机后端框架** | **Python 3.12+ + FastAPI + Pydantic v2 + Uvicorn** | **① 极易测试**（`pytest` + `httpx` 原生异步测试）；**② 前后端彻底解耦**（自动输出 OpenAPI 文档与强校验）；**③ 天然贴合本地 AI / 视觉 / 数据处理生态** |
| **本地双轨存储** | **SQLite（SQLAlchemy / SQLModel + aiosqlite + FTS5）+ 本地 Markdown/JSON Vault** | 零外部数据库依赖，单文件可备份；SQLite 负责毫秒级检索与插件表，Markdown Vault 保证生命记录永久人类可读 |
| **AI 能力接入** | **本机优先（Ollama / LM Studio）+ 自配云端 API（OpenAI 兼容 / Gemini / Claude）** | 经由后端统一 `ModelRouter` 调度，支持视觉/高敏插件强制走本机离线模型（`LOCAL_ONLY`） |

### 2.2 为什么选择「Tauri 2.0 + React + FastAPI」组合？

* **用户零门槛启动**：相比“自己开终端 + 打开浏览器”，Tauri 打包后双击图标即可启动，主窗口关闭时自动收回系统托盘，关闭应用时自动清理本机后端进程，无残留。
* **测试极简**：开发与测试阶段不依赖 Tauri 外壳，前端可直接在浏览器调试，后端所有业务、Skill 对话逻辑、插件路由都可用 `pytest` + 内存 SQLite + Mock AI 网关在毫秒级跑完测试。
* **契约清晰**：FastAPI 基于 Pydantic 模型自动生成 `/openapi.json`，前端一键同步 TypeScript 类型定义，前后端彻底解耦。
* **本地 AI 与系统能力兼得**：Tauri 薄壳负责托盘、文件系统授权、截屏/前台窗口避让等系统级交互；Python 后端负责业务微内核、动态插件与本地 AI / 视觉 / 语音生态，各司其职。

---

## 三、总体架构：前后端解耦 + 全插件微内核

系统采用 **「极薄微内核（Microkernel）+ 本地插件生态」** 架构。内核本身不写死任何具体业务功能（不写死随心记、心情、日记或佛学映照），只负责基础设施与插件编排。

```mermaid
flowchart TB
    subgraph Desktop["Tauri 2.0 PC 桌面壳（macOS / Windows）"]
        Tray["原生薄壳能力\n应用生命周期 / 系统托盘 / 托盘一键暂停观察 / 敏感窗口检测"]
        subgraph FE["WebView · 前端微内核 (React + Vite + Tailwind + shadcn/ui)"]
            Shell["App Shell 宿主框架"]
            Slots["UI 插槽引擎\n侧边栏 / 首页画布 / 主路由 / 悬浮入口 / 设置"]
            FEPluginLoader["前端插件动态加载器 (ESM)"]
            DesignSys["共享设计系统 & 主题 Token"]
        end
    end

    API["本地 HTTP REST / SSE 契约边界\nTauri 拉起 FastAPI Sidecar · 仅监听 127.0.0.1 + 启动随机 Token"]

    subgraph BE["本机后端微内核 (Python + FastAPI)"]
        PM["插件管理器 (PluginManager)\n扫描内置 & 本地 DIY 插件 / 启停 / 依赖"]
        RouterMount["动态路由挂载器\n/api/plugins/{plugin_id}/*"]
        EventBus["领域事件总线 (EventBus)\nsignal.created / mood.logged / day.ended"]
        StorageGW["本地存储网关\nSQLite 读写 + Markdown Vault 镜像"]
        AIGW["AI 能力与隐私路由网关\nLOCAL_ONLY (Ollama) / USER_CONFIGURED"]
    end

    subgraph LocalFS["用户本机目录 (~/.life-mirror/vault/)"]
        DB[("SQLite 数据库\ndata.db")]
        MD["人类可读文件\ndaily/ moods/ chats/ profile.md"]
        LocalPlugins["本地插件目录\nplugins/ (官方可选 + 用户 DIY)"]
    end

    Shell --> Slots
    Shell --> FEPluginLoader
    FEPluginLoader --> Slots
    FEPluginLoader --> DesignSys
    Tray -. "拉起 / 守护 / 优雅退出" .-> BE
    FE <--> API
    API <--> BE
    PM --> RouterMount
    PM --> EventBus
    RouterMount --> StorageGW
    RouterMount --> AIGW
    EventBus --> StorageGW
    StorageGW --> DB
    StorageGW --> MD
    PM --> LocalPlugins
    FEPluginLoader -. "从本地服务加载插件前端包" .-> RouterMount
```

### 微内核的 5 项核心职责

| 职责模块 | 所在侧 | 说明 |
| :--- | :--- | :--- |
| **1. 插件管理器** | 后端主导，前端同步 | 扫描内置与用户本机 `plugins/` 目录，校验 `manifest.json`，按依赖拓扑加载、管理 `Profile + Patch` 配置，并在禁用/卸载时统一回滚副作用 |
| **2. UI 插槽与布局引擎** | 前端 | 提供标准插槽（主导航、首页画布 Widgets、主页面、右侧抽屉、设置页、主题变量），主界面完全由已启用插件拼装，支持热挂载与热卸载 |
| **3. 统一信号与多模式事件总线** | 后端 | 定义标准 `LifeSignal` 与领域事件，支持**广播（`emit`）**与**瀑布流管道（`waterfall`）**，让下游插件无耦合地协同拼装上下文与《今日一页》 |
| **4. 本地存储网关** | 后端 | 提供公共领域表（`LifeSignal`、`MoodEntry`、`OpenThread`、`CharacterProfile`）读写 API，以及每个插件独立的私有 KV/数据表空间与 Markdown 导出 |
| **5. AI 与隐私网关** | 后端 | 统一管理模型配置与隐私分级路由，插件直接调用 `ctx.ai.complete(...)`，无需各自管理 API Key |

---

## 四、全插件模式设计（一切皆插件）

### 4.1 官方内置插件全景清单

所有功能均以标准插件实现，仅在“默认是否启用”和“引导期推荐位置”上做区分：

| 插件类别 | 插件 ID | 功能说明 | V1 默认状态 |
| :--- | :--- | :--- | :--- |
| **主界面 / 视图插件** | `core.home-canvas` | 首页自由画布，承载各插件注册的 Widget 卡片，支持拖拽与显隐 | **默认启用** |
| | `core.daily-page` | 《今日一页》自动汇总视图（心情流动、经历、觉察、智慧映照） | **默认启用** |
| | `core.character-profile` | 虚拟角色档案、无压五维雷达图、流动状态标签与透明评估记录 | **默认启用** |
| | `core.timeline` | 全程人生时间轴与全文检索 | **默认启用** |
| **基础交互插件（L0）** | `capture.mind-chat` | 随心记（对话式入口，含自由倾诉与求助） | **默认启用** |
| | `capture.mood-picker` | 5 档表情心情选择 + 心情日历 | **默认启用** |
| **引导可选采集插件** | `capture.daily-diary` | 每日日记插件（满足偏好主动写日记的用户，支持自由/引导模式） | **引导可选** |
| | `capture.itinerary` | 每日行程时间轴插件（满足偏好手动记录或微调行程的用户） | **引导可选** |
| | `capture.excerpts` | 摘录与轻量备忘插件（好句子、书影音感悟） | **引导可选** |
| | `capture.voice-input` | 语音转文字输入插件（L1） | **引导可选** |
| | `capture.screen-observer` | 本机定期截屏分析插件（L2，强制本机模型、原图阅后即焚） | **进阶可选（默认关闭）** |
| **AI 认知与 Skill 插件** | `skill.mind-ask` | **随心问 Skill**：阶段一默认初始题库 + 阶段二心事线索（`OpenThread`）温和回访 | **默认启用** |
| | `wisdom.buddhism` | 行为 ↔ 佛学智慧映照（柔和白话 / 点睛映照 / 深入禅观三档） | **默认启用** |
| | `insight.periodic-report` | 15 / 30 / 60 天《阶段人物志 / 觉察报告》生成器 | **默认启用** |
| **主题与外观插件** | `theme.serene-light` | 温润静雅默认主题（柔和纸张质感与留白） | **默认启用** |
| | `theme.zen-dark` | 东方禅意夜间主题 | **可选切换** |
| | `theme.light-rpg` | 轻 RPG 角色卡风格主题 | **可选切换** |

> [!TIP]
> **引导期预设组合（Onboarding Presets）**：首次使用时，用户不需要逐个理解几十个插件，可一键选择预设包，后续随时在插件中心开关或安装 DIY 插件：
> * **极简无压包（默认）**：随心记 + 随心问 + 5 档心情 + 今日一页 + 角色档案 + 佛学智慧映照
> * **经典记录包**：在默认基础上额外开启「每日日记」+「每日行程」+「摘录备忘」
> * **深度觉察包**：额外开启「本机定期截屏观察」

---

### 4.2 本地插件安装与运行机制（仿 Obsidian 本地信任模式）

采用与 **Obsidian 本地插件** 相同的本地信任运行模型：插件安装在用户本机目录，前后端直接同进程加载，换取**零割裂的视觉融合、极佳的性能与极低的 DIY 门槛**。

#### 本地插件目录结构
任意插件（官方或用户 DIY）都是一个独立文件夹，放置在 `~/.life-mirror/vault/plugins/<plugin-id>/`：

```text
plugins/capture.daily-diary/
├── manifest.json          # 插件元信息、声明的插槽、权限与配置项 Schema
├── frontend/
│   └── index.js           # [可选] 编译好的标准 ES Module，向宿主注册页面/Widget/设置项
├── backend/
│   └── plugin.py          # [可选] Python 模块，暴露 FastAPI APIRouter 与事件钩子
└── assets/                # [可选] 声明式题库 (YAML)、Prompt 模板、图标、主题 CSS
```

#### `manifest.json` 契约示例

```json
{
  "id": "capture.daily-diary",
  "name": "每日日记",
  "version": "1.0.0",
  "category": "capture",
  "description": "面向偏好主动书写的轻量日记插件，自动融入今日一页与角色画像",
  "inject": ["storage", "event_bus"],
  "optionalInject": ["ai"],
  "permissions": ["signals:write", "storage:own", "ai:chat"],
  "privacyLevel": "USER_CONFIGURED",
  "frontend": {
    "entry": "frontend/index.js",
    "slots": ["sidebar:nav", "home:widget", "page:route", "settings:panel"]
  },
  "backend": {
    "entry": "backend/plugin.py",
    "routePrefix": "/api/plugins/capture.daily-diary"
  },
  "settingsSchema": {
    "defaultMode": { "type": "enum", "options": ["free", "guided"], "default": "free" }
  }
}
```

#### 前后端协同加载流程

1. **后端启动加载**：
   * FastAPI 启动时扫描内置插件目录与本机 `vault/plugins/` 目录，读取已启用插件的 `manifest.json`。
   * 若存在 `backend/plugin.py`，动态加载并调用其 `register(ctx: PluginContext)`：挂载独立 `APIRouter` 到 `/api/plugins/{id}/...`，订阅 `EventBus` 事件（如 `signal.created`），或注册后台定时任务。
   * 同时将各插件的 `frontend/` 目录通过静态资源端点 `/static/plugins/{id}/` 暴露给浏览器。
2. **前端动态挂载**：
   * 浏览器打开页面后，App Shell 请求 `GET /api/kernel/bootstrap`，拿到已启用插件清单与用户布局配置。
   * 前端插件加载器通过原生动态 `import('/static/plugins/{id}/index.js')` 加载各插件，并向插件注入宿主共享依赖（React 实例、shadcn/ui 基础组件、Tailwind 主题变量、API 客户端、Slot 注册方法），避免插件重复打包导致样式或状态冲突。
   * 插件调用 `host.registerNav(...)`、`host.registerWidget(...)`、`host.registerRoute(...)` 后，主界面即时渲染成型。

---

### 4.3 插件运行时四大核心机制（借鉴 DSH / Cordis 思想）

为避免“全插件架构”在长期演进中变成难以维护的钩子泥潭，我们在 Python 微内核与前端宿主中引入四项轻量但关键的运行时机制：

1. **强依赖 / 弱依赖声明与自动降级（`inject` / `optionalInject`）**
   * 插件在 `manifest.json` 中显式声明强依赖（`inject`）与可选依赖（`optionalInject`），内核自动按拓扑顺序加载，避免写死启动顺序。
   * 例如 `skill.mind-ask`（随心问）强依赖 `storage`、`ai`，弱依赖 `capture.mood-picker`、`capture.screen-observer`；当用户关闭心情或截屏插件时，随心问自动优雅降级而不报错，内核里零硬编码判断。
2. **可逆副作用与免重启热启停（Reversible Effects）**
   * 插件注册的一切资源——后端 FastAPI 路由、事件监听、后台定时任务，以及前端的导航项、首页 Widget、页面路由——全部通过 `PluginContext`（如 `ctx.on(...)`、`ctx.add_router(...)`、`ctx.effect(cleanup)`）托管在当前插件的生命周期上。
   * 当用户在插件中心一键关闭或卸载某插件时，内核自动逆序执行该插件的清理栈，**所有副作用干净回滚、零残留**，无需重启应用。
3. **多模式事件总线：`emit` + `waterfall` 瀑布流管道**
   * **广播模式（`emit`）**：用于通知类事件（如 `signal.created`、`mood.logged`），各订阅插件并行响应。
   * **瀑布流管道（`waterfall`）**：用于需要多插件接力加工的场景，例如 `daily_page:assemble`（拼装《今日一页》）与 `mind_ask:build_context`（组装随心问上下文）。内核发起管道后，已启用的心情、随心记、可选的日记/行程、佛学智慧乃至用户 DIY 插件依次按优先级往上下文里追加内容，彻底解耦。
4. **分层配置：`Profile` + `user.patch.yaml` 覆盖层**
   * 官方的引导期预设组合（极简无压包 / 经典记录包 / 深度觉察包）定义为标准 **Profile**。
   * 用户后续的所有个性化修改（启停插件、调整参数、替换随心问题库、覆盖首页布局或智慧流派）统一落在独立的本机覆盖文件 `vault/user.patch.yaml` 中，不修改官方插件本体——**未来升级应用或更新官方插件时，用户定制永不被覆盖**。

---

### 4.4 面向用户的三级 DIY 门槛

为了让非专业开发者也能定制，全插件体系支持三种渐进式 DIY 方式：

| 级别 | 形态 | 适用人群 | 能做什么 |
| :--- | :--- | :--- | :--- |
| **Lv.1 零代码配置型** | 仅 `manifest.json` + YAML/Markdown/CSS | 所有用户 | 自定义随心问初始题库、新增智慧映照流派（如阿德勒心理学 / 斯多葛主义）、自定义心情表情包、定制配色主题 |
| **Lv.2 前端视图型** | `manifest.json` + 前端 ESM | 前端爱好者 / AI 辅助生成 | 制作自定义首页 Widget（如“今日一诗”“冥想计时器”“习惯微光”）、自定义可视化图表页 |
| **Lv.3 全栈功能型** | `manifest.json` + 前端 ESM + `plugin.py` | 开发者 / AI 辅助生成 | 编写全新采集源（如导入读书笔记、运动记录）、自定义本地 AI 分析流，产出标准 `LifeSignal` 自动融入全局 |

---

## 五、核心领域模型与前后端契约

所有采集类与认知类插件围绕 5 个极简的核心模型协作（由 FastAPI 使用 Pydantic v2 强类型定义，并自动生成前端 TS 类型）：

| 实体 | 职责 | 关键字段 |
| :--- | :--- | :--- |
| **`LifeSignal`** | 统一生命信号信封（屏蔽一切输入来源差异） | `id`, `captured_at`, `time_range?`, `source_plugin_id`, `tier (L0~L3)`, `kind (subjective/objective)`, `content`, `reasoning_trace?`, `mood_hint?`, `raw_media_burned` |
| **`MoodEntry`** | 5 档表情心情记录 | `id`, `recorded_at`, `level (1~5)`, `tags[]`, `note?` |
| **`OpenThread`** | 随心问阶段二「心事线索」 | `id`, `topic_summary`, `first_seen_at`, `status (pending/revisited/eased/closed)`, `revisit_history[]`, `skip_count` |
| **`DailyPage`** | 自动生成的《今日一页》 | `date`, `mood_flow[]`, `extracted_itinerary[]`, `reflection`, `wisdom_mapping`, `mirror_reply` |
| **`CharacterProfile`** | 演化中的虚拟角色画像 | `base_info`, `five_dimensions`, `state_tags[]`, `observed_traits[]`, `wisdom_density`, `enabled_plugins[]` |

---

## 六、本机隐私与安全边界

1. **严格回环监听与进程托管**：Tauri 启动时为本机 FastAPI Sidecar 分配空闲端口与随机访问 Token，后端强制仅绑定 `127.0.0.1`（拒绝 `0.0.0.0`），并随 Tauri 退出自动回收，防止局域网探测或孤儿进程残留。
2. **数据 100% 归属用户本地 Vault**：
   ```text
   ~/.life-mirror/vault/
   ├── config.json          # 全局基础配置与当前选中的 Profile
   ├── user.patch.yaml      # 用户级插件启停、参数与 DIY 覆盖层（升级官方插件永不覆盖）
   ├── data.db              # SQLite 主库（含 FTS5 全文检索）
   ├── profile.md           # 角色档案（人类可读）
   ├── daily/               # 每日一页 Markdown（2026-12-13.md）
   ├── reports/             # 15/30/60 天《阶段人物志》Markdown
   └── plugins/             # 用户本地安装与 DIY 插件目录
   ```
3. **高敏插件硬隔离与“阅后即焚”**：
   * 凡在 `manifest.json` 声明 `privacyLevel: "LOCAL_ONLY"` 的插件（如定期截屏、未来摄像头），`ModelRouter` 在架构层强制拦截外网 API 调用，仅允许路由至本机离线模型（如 Ollama）。
   * 视觉帧仅驻留内存缓冲区，经本机模型提炼出脱敏文字与推理过程后立即释放，不落盘，并在 `LifeSignal` 中记录 `raw_media_burned = true` 供审计。
4. **本地插件透明化**：插件在 `manifest.json` 中显式声明所需权限（如 `signals:read`、`ai:chat`、`fs:local`），用户在插件管理页可清晰查看、一键禁用或直接删除本地文件夹卸载。

---

## 七、工程目录结构与测试策略

### 7.1 仓库目录蓝图

```text
life-mirror/
├── v1/                              # V1 产品与技术设计文档
│   ├── prd.md
│   └── tech_design.md
├── backend/                         # Python + FastAPI 本机微内核
│   ├── app/
│   │   ├── main.py                  # FastAPI 入口、127.0.0.1 启动与生命周期
│   │   ├── kernel/                  # PluginManager / EventBus / ModelRouter / StorageGW
│   │   ├── models/                  # Pydantic v2 契约 & SQLModel 数据表
│   │   └── api/                     # 内核级接口 (/api/kernel/*, /openapi.json)
│   ├── tests/                       # pytest + httpx 自动化测试（核心与插件隔离单测）
│   └── pyproject.toml
├── frontend/                        # React + Vite + Tailwind + shadcn/ui 前端微内核
│   ├── src/
│   │   ├── shell/                   # App Shell、UI 插槽渲染引擎、布局管理
│   │   ├── plugin-runtime/          # 前端 ESM 插件加载器与宿主 SDK 注入
│   │   ├── components/ui/           # shadcn/ui 共享高颜值基础组件
│   │   ├── api/                     # 由 OpenAPI 自动生成的强类型客户端
│   │   └── styles/                  # Tailwind v4 与主题 CSS Variables
│   └── package.json
├── desktop/                         # Tauri 2.0 薄原生壳（打包 WebView + 托管 FastAPI Sidecar + 托盘）
│   ├── src-tauri/
│   │   ├── src/main.rs              # 仅保留极薄生命周期、托盘与 Sidecar 拉起逻辑
│   │   └── tauri.conf.json
├── packages/
│   └── plugin-sdk/                  # 官方前端/后端插件开发 SDK 与脚手架模板（服务 DIY）
└── plugins/                         # 官方内置插件库（与用户本地 DIY 插件结构完全一致）
    ├── core.home-canvas/
    ├── core.daily-page/
    ├── core.character-profile/
    ├── capture.mind-chat/
    ├── capture.mood-picker/
    ├── capture.daily-diary/         # 引导可选
    ├── capture.itinerary/           # 引导可选
    ├── capture.screen-observer/     # L2 可选
    ├── skill.mind-ask/              # 随心问 Skill（两阶段）
    ├── wisdom.buddhism/             # 佛学智慧映照
    └── theme.serene-light/          # 静雅默认主题
```

### 7.2 测试策略（发挥 FastAPI 优势）

* **内核与插件契约测试（Backend）**：使用 `pytest` + `httpx.AsyncClient` + 内存 SQLite + Mock `ModelRouter`，对每个官方插件的路由、事件响应、随心问两阶段状态机（`OpenThread` 识别与回访红线）进行快速单元测试。
* **前后端契约校验**：CI / 本地脚本自动导出 FastAPI OpenAPI Schema 并校验前端生成类型，确保解耦不脱节。
* **前端组件与交互验证**：核心 UI 插槽与主流程交互使用 Vitest / Playwright 覆盖。

---

## 八、V1 分阶段落地路线

| 阶段 | 目标与交付内容 |
| :--- | :--- |
| **Phase 1 · 微内核与插件底座** | 搭建 `backend/`（FastAPI 微内核、SQLite + Markdown Vault、PluginManager、EventBus、AI 网关）、`frontend/`（React + shadcn/ui App Shell、UI Slots、本地 ESM 插件加载器）与 `desktop/`（Tauri 2.0 打包与 Sidecar 托管） |
| **Phase 2 · 默认无压闭环（L0 核心插件）** | 实现默认启用的核心插件组：`capture.mind-chat`、`skill.mind-ask`（两阶段与默认题库）、`capture.mood-picker`、`core.daily-page`、`core.character-profile`、`wisdom.buddhism`、`insight.periodic-report`、`theme.serene-light` |
| **Phase 3 · 可选插件与 DIY 生态** | 补齐引导可选插件（`capture.daily-diary`、`capture.itinerary`、`capture.excerpts`、`capture.screen-observer`），发布 `@life-mirror/plugin-sdk` 与 2~3 个 DIY 示例插件（如零代码自定义题库、自定义智慧流派） |
