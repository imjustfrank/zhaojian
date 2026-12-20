# 照见 · 觉察与解脱 —— 技术架构设计文档（Tech Design V3.0）

> [!NOTE]
> **产品名称**：**照见**（副标题：**觉察与解脱**）
> **关联文档**：[产品需求文档（PRD V1.4）](prd.md) ｜ [版本发展路线图（Roadmap V1.1）](roadmap.md)
> **文档定位**：全面对齐 **DeepSeek Harness（`dsh`）官方同构插件架构**，采用 **「前后端双端 Cordis v4 + 轻量 RPC/Stream 连接层 + 平台共享模块表与 UI 原子库 + 按 ID 整块替换式 Patch 配置」** 方案；同时面向 C++ 系统开发背景提供清晰的架构分层解析与核心运行原理图。

### 版本变更记录

| 版本 | 变更 | 原因 |
| :--- | :--- | :--- |
| V1.0 | 初版设计（Python FastAPI + React + Tauri 2.0，自研插件内核） | 规划全插件微内核与本地优先形态 |
| V2.0 | 切换为全栈 TypeScript + 后端 Cordis v4 + Fastify + Drizzle/Query/Zustand | 首次引入原版 Cordis v4，统一前后端语言 |
| **V3.0** | **全面对齐 DeepSeek Harness 官方实现原理**：① 升级为**前后端双端同构 Cordis v4**；② 移除 Fastify，改用原生 `node:http` + Cordis `webServer/connection`（Unary & Stream RPC 动态表）；③ 前端对齐 **`PLATFORM_MODULES` + `ui-primitives` + 5 类强类型 `ui-slots` + `window.__ZJ_BOOT__`**，砍掉 Query/Zustand/Motion/Recharts 黑盒；④ 数据层采用 **`better-sqlite3` 原生参数化 SQL 的 TS 函数封装**（去掉 Drizzle ORM）；⑤ 新增 **DSH 架构五层分层与 4 张核心原理图** | 消除 Fastify 冻结路由无法热卸载与前端插件 React 多实例/样式丢失陷阱，以单一核心原语贯彻到底，既更纯粹优雅又更简单透明 |

---

## 一、设计目标与第一性取舍

1. **单一核心原语贯彻到底（拒绝“多框架拼盘”）**
   * 不再在后端套重型 HTTP 框架（如 Fastify）、不在数据库套黑盒 ORM（如 Drizzle）、不在前端堆多层状态缓存框架（如 TanStack Query + Zustand）。
   * 全系统从后端（Node.js）到前端（Browser）只认 **Cordis v4** 这一个组件与生命周期原语（用 C++ 类比：**全系统统一使用同一套带依赖感知的跨模块 RAII 容器**）。
2. **纯本机隐私闭环与渐进式交付**
   * **V1**：单命令本地启动，仅监听 `127.0.0.1`，浏览器直连使用，零打包阻塞、极速迭代。
   * **V2**：使用 **Tauri 2.0** 封装为轻量桌面客户端（优先 macOS），托管本地进程并提供系统托盘。
   * **100% 本地数据主权**：零云端账号、零遥测，数据全部保存在用户本机 `~/.zhaojian/vault/`。
3. **学 DeepSeek Harness 之骨，去 Coding Agent 之重**
   * **完整吸收 `dsh` 的 6 大插件骨架**：前后端双端 Cordis、`connection` RPC/Stream 通道、`PLATFORM_MODULES` 单例共享、`ui-primitives` 原子 UI 库、5 类强类型 `ui-slots`、以及 `base + 按 ID 整块替换式 cordis.patch.yml` 配置树与故障回滚隔离。
   * **坚决不搬 `dsh` 的重型编程外设**：不引入终端模拟器、Shell 沙盒与多节点远程网关，保持「照见」温润、安静、轻盈的气质。
4. **开放跨语言边界（不排斥 Python）**
   * 主体保持全栈 TypeScript 单运行时极简；未来 V3 若特定插件（如高级本地视觉/语音算法）需调用 Python 独有生态，通过标准 **Cordis 桥接插件**按需拉起本地 Python 子进程或 MCP 服务，并在插件卸载时由 `ctx.effect` 自动销毁进程。

---

## 二、DeepSeek Harness 架构原理与「照见」五层分层设计

为了让熟悉 C++ 客户端/系统架构、但初次接触 **DeepSeek Harness（`dsh`）** 的开发者能一眼看透全局，本节将整套架构拆解为 **5 个清晰的纵向层级** 与 **4 张核心运行原理图**。

### 2.1 五层纵向架构分层图（Layered Architecture）

在 C++ 系统设计中，优秀的架构通常由「内核原语 → 系统服务层 → 装配配置层 → 业务模块层 → 宿主窗口壳」自底向上严格单向依赖。`dsh` 的设计完美契合这一经典分层：

```mermaid
flowchart TB
    subgraph L4["L4 · 宿主交付外壳层 (Host Surface)"]
        S1["V1: 本地浏览器窗口 (单命令启动直连 127.0.0.1)"]
        S2["V2+: Tauri 2.0 桌面薄壳 (WebView + 系统托盘 + 进程守护)"]
    end

    subgraph L3["L3 · 全平等业务与界面插件层 (Everything is a Plugin)"]
        P1["capture.mood-picker\n(server RPC + client 日历/选择器)"]
        P2["capture.mind-chat & skill.mind-ask\n(流式对话 + 确定性提问状态机)"]
        P3["wisdom.buddhism & DIY 流派\n(外置三档 Prompt + 映照管道)"]
        P4["core.daily-page\n(今日一页汇总 + 稀疏态降级)"]
        P5["V2/V3 扩展插件群\n(心事回访 / 角色画像 / 日记 / L2 截屏)"]
    end

    subgraph L2["L2 · 配置装配与 Bundle 层 (Declarative Assembly)"]
        B1["内置预设 Bundle\n(极简无压默认包 / V2 经典记录包)"]
        B2["用户覆盖层 ~/.zhaojian/config/cordis.patch.yml\n(按插件 ID 整块替换 config / disabled 开关 / docsDir)"]
    end

    subgraph L1["L1 · 基础底座服务层 (zhaojian-base · 对标 dsh-base)"]
        direction LR
        subgraph L1_BE["后端底座服务 (挂载于 Server ctx)"]
            BE1["webServer & connection\n(node:http + 动态 RPC/Stream 表 + Origin 准入 + __ZJ_BOOT__)"]
            BE2["storage\n(better-sqlite3 结构化真相源 + docsDir MD 真相源与增量索引)"]
            BE3["ai\n(原生 fetch OpenAI/Ollama 兼容层 + LOCAL_ONLY 硬拦截)"]
            BE4["pluginLoader\n(扫描统一 plugins/ 入口 + 异常捕获回滚隔离)"]
        end
        subgraph L1_FE["前端底座服务 (挂载于 Client ctx)"]
            FE1["clientConnection\n(强类型 Unary RPC & Stream RPC 客户端)"]
            FE2["slots (ui-slots)\n(single / list / keyed / chain / hoc 五类插槽)"]
            FE3["clientStore\n(基于 useSyncExternalStore 的轻量响应式状态)"]
            FE4["PLATFORM_MODULES & ui-primitives\n(importmap 共享唯一 React/Cordis + 原子 UI 组件库)"]
        end
    end

    subgraph L0["L0 · 双端同构时空微内核层 (Cordis v4 Kernel — 前后端同构运行)"]
        K["Context 上下文容器 ｜ Fiber 生命周期状态机 (PENDING / ACTIVE / DISPOSED)\ninject 响应式依赖注入 ｜ ctx.effect 可逆副作用 LIFO 回滚栈 ｜ 强类型事件管道"]
    end

    L4 --> L3
    L3 --> L2
    L2 --> L1
    L1_BE --> L0
    L1_FE --> L0
```

#### 逐层核心职责（C++ 视角对照）

| 层级 | 名称 | 核心职责与 C++ 类比 |
| :--- | :--- | :--- |
| **L0** | **双端同构微内核层（Cordis v4）** | **前后端各自运行同一个 Cordis 内核**。它不关心任何网络、数据库或界面，只做两件事：① **动态依赖调度（`inject`）**；② **跨模块 RAII（`Fiber` + `ctx.effect`）**——任何插件注册的回调、句柄、UI 节点都挂在自己的 `Fiber` 析构栈上，插件停用时按 LIFO（后进先出）100% 逆序自动销毁。 |
| **L1** | **基础底座层（`zhaojian-base`）** | 对标 `dsh-base`，相当于操作系统的**系统调用层（Syscalls / HAL）**。应用启动时最先加载，把数据库读写、大模型调用、前后端 RPC 通信、前端 UI 插槽容器注册成全局基础服务，供上层插件按需 `inject` 使用。 |
| **L2** | **配置装配层（`Bundle + Patch`）** | 决定“当前把哪些插件装进内存、传什么构造参数”。采用 `dsh` 验证过的**按插件唯一 `id` 整块替换 `config`（Whole-Entry Replacement）**策略，不做复杂的深层递归合并，规则只有一句话，零黑盒。 |
| **L3** | **业务与界面插件层** | 真正的**「一切皆插件」**。心情、随心记、随心问、佛学映照、《今日一页》乃至插件中心本身，全都是平等的 L3 插件。一个完整功能插件可以同时包含 `server` 子模块（处理数据与 AI）和 `client` 子模块（往插槽塞界面）。 |
| **L4** | **宿主交付外壳层** | 最外层的窗口载体。因为 L0~L3 完全基于标准 Web 与本地回环通信，所以 V1 直接用系统浏览器就能跑通全部功能，V2 套上 Tauri 2.0 桌面壳时 L0~L3 **无需改一行架构代码**。 |

---

### 2.2 原理图一：前后端「双端 Cordis」启动、共享单例与 RPC 通信全链路

这是 `dsh` 最精妙的设计之一：它用 **`window.__ZJ_BOOT__` 同步注入 + `PLATFORM_MODULES` 共享模块表 + 统一 `connection` RPC**，一次性解决了“首屏异步握手闪烁”“外部插件 React 多实例崩溃”和“REST 接口碎片化”三大难题：

```mermaid
sequenceDiagram
    autonumber
    participant Node as 后端宿主 (Server Cordis)
    participant Base as 底座服务 (zhaojian-base)
    participant Browser as 浏览器页面 (HTML + importmap)
    participant Client as 前端客户端 (Client Cordis + Slots)

    Note over Node,Base: 1. 后端冷启动装配
    Node->>Base: 启动 Server Cordis，挂载 storage / ai / webServer / connection
    Node->>Node: 读取默认 Bundle 与 vault/cordis.patch.yml
    Node->>Base: 激活各插件后端 Fiber，将 RPC 方法注册进动态 Map

    Note over Base,Client: 2. 首屏零闪烁同步引导 (对标 dsh index-tap)
    Browser->>Base: GET http://127.0.0.1:PORT/
    Base-->>Browser: 返回 index.html（内嵌 importmap 锁定 PLATFORM_MODULES 并同步注入 window.__ZJ_BOOT__）
    Browser->>Client: 启动 Client Cordis，挂载 clientConnection / slots / clientStore
    Client->>Base: 动态 import() 加载激活插件的 client 入口（共享宿主唯一 React 单例）
    Client->>Client: 各前端插件 Fiber 激活，向 slots 注册导航、首页卡片与页面路由

    Note over Client,Base: 3. 运行期强类型 RPC / Stream 交互（免去零散 REST 与缓存库）
    Client->>Base: Unary RPC: connection.call('mood.log', payload)
    Base->>Base: Host/Origin 与令牌校验 → Zod 校验 → TS SQL 函数写 SQLite → 单向导出 Markdown
    Base-->>Client: 返回结果并推送状态事件，前端订阅组件精准局部重绘

    Client->>Base: Stream RPC: connection.stream('mindChat.send', payload)
    Base-->>Client: 持续推送 AI 打字机 Token 流 (StreamChunk) 直至完成
```

#### 为什么这套机制对 C++ 开发者极其友好？
* **为什么砍掉 Fastify 改用 `webServer + connection`？**
  Fastify 在启动后就会把路由基数树冻结在内存里，**不支持运行期删除路由**，且自带的 `avvio` 插件生命周期会与 Cordis 打架。而对齐 `dsh` 后，`connection` 内部本质上就是一个受 Cordis `Fiber` 托管的 `Map<rpcName, Handler>`（就像 C++ 里的 `std::unordered_map<std::string, std::function<...>>`）：插件加载时插入函数指针，插件禁用时 `ctx.effect` 析构函数直接 `map.delete(name)`，**O(1) 真正零残留热卸载**！
* **为什么外部前端插件不会再触发 React 多实例崩溃或 Tailwind 样式丢失？**
  1. 宿主在 `index.html` 通过浏览器标准 `<script type="importmap">` 暴露 **`PLATFORM_MODULES`**（包含唯一的 `react`、`react-dom`、`react/jsx-runtime`、`cordis`、`@zhaojian/ui-slots`、`@zhaojian/ui-primitives`）。无论是内置插件还是未来 `vault/plugins/` 里的外部 DIY 插件，加载时 `import React from 'react'` 全部解析到**宿主内存里唯一的那份实例**。
  2. 宿主直接提供 `@zhaojian/ui-primitives`（按钮、卡片、弹窗、输入框、标签、Markdown 视图等纯 React 原子组件 + 语义化 CSS 变量如 `var(--zj-surface)`）。外部插件直接拼装这些原子组件，无需依赖 Tailwind JIT 编译器重新扫描外部目录，视觉天然温润统一。

---

### 2.3 原理图二：插件 `Fiber` 生命周期、弱依赖自动降级与故障隔离

在 `dsh` / Cordis 中，每一个加载的插件实例都被包装在一个独立的 **`Fiber`** 状态机中（前后端皆同），并配有 Loader 层的异常捕获回滚保护（Rollback Safety）：

```mermaid
stateDiagram-v2
    [*] --> Loading: Loader 读取插件模块与 config
    Loading --> ERROR_ISOLATED: 语法或 Schema 错误（捕获拦截并保留旧版，不崩宿主）
    Loading --> PENDING: 模块合法，检查 inject 强依赖

    PENDING --> ACTIVE: 所有 required 强依赖就绪，执行 apply(ctx, config)
    ACTIVE --> PENDING: 上游强依赖停用（自动按 LIFO 回滚本插件全部 ctx.effect）

    ACTIVE --> ACTIVE: optional 弱依赖启停（平滑降级或恢复，内核零硬编码 if）
    ACTIVE --> ERROR_ISOLATED: apply() 抛错（立即 LIFO 回滚已登记 effect 并隔离该 Fiber）

    ACTIVE --> DISPOSED: 插件中心热禁用或卸载（双端同步 LIFO 清零 RPC、监听、定时器与 UI 插槽）
    PENDING --> DISPOSED: 用户禁用或卸载
    ERROR_ISOLATED --> Loading: 修复插件后点击重载
    DISPOSED --> [*]
```

* **对照 PRD「降级可用原则」的工程落地**：例如 `skill.mind-ask`（随心问）声明 `inject: { required: ['storage', 'ai'], optional: ['mood'] }`。当用户在插件中心关掉 `capture.mood-picker` 时，`skill.mind-ask` 不会崩溃，只是 `ctx.get('mood')` 返回 `undefined`，自动退化为不参考当日心情的轻问模式；而 `capture.mood-picker` 自己在后端的 RPC 接口和在前端的侧边栏入口、首页心情卡片则在同一瞬间被双端 `Fiber` 干净摘除。

---

### 2.4 原理图三：前端 5 类强类型 UI 插槽（`ui-slots`）组合模型

对标 `@deepseek-ai/dsh-client-ui-slots`，我们不把前端插槽写成简陋的字符串数组，而是将扩展点抽象为 **5 种具有明确组合语义的强类型插槽容器**（通过 TypeScript `SlotMap` 声明合并在编译期检查类型与冲突）：

```mermaid
flowchart LR
    subgraph Plugins["客户端各插件 (Client Cordis Fibers)"]
        P_Mood["capture.mood-picker"]
        P_Chat["capture.mind-chat"]
        P_Daily["core.daily-page"]
        P_DIY["DIY: widget.pomodoro / quote"]
    end

    subgraph Slots["@zhaojian/ui-slots 五类强类型插槽语义"]
        S_Single["1. single (独占槽)\n同一时刻仅允许 1 个占用者，冲突即告警\n例: shell.header-brand"]
        S_List["2. list (有序列表槽)\n按 order 排序渲染多项\n例: sidebar.nav / home.widgets / settings.sections"]
        S_Keyed["3. keyed (按键分发槽)\n按唯一 key 精确路由匹配渲染器\n例: page.routes ('/mood', '/chat', '/daily')"]
        S_Chain["4. chain (职责链自选槽)\n候选渲染器按序自检是否接管当前数据\n例: chat.message-renderer (摘录消息 vs 普通消息)"]
        S_Hoc["5. hoc (外层洋葱包裹/浮层槽)\n嵌套包裹在主界面外层\n例: shell.overlay (温和首次引导 / 全局悬浮小工具)"]
    end

    P_Mood -->|"注册菜单 & 首页心情卡"| S_List
    P_Mood -->|"注册 '/mood' 日历页"| S_Keyed
    P_Chat -->|"注册菜单 & '/chat' 页"| S_Keyed
    P_Chat -->|"自定义消息渲染"| S_Chain
    P_Daily -->|"注册今日一页卡片 & '/daily'"| S_List
    P_DIY -->|"挂载全局悬浮挂件"| S_Hoc
```

---

## 三、技术栈选型（极简透明版）

在全面对齐 `dsh` 官方架构后，我们果断砍掉了所有与 Cordis 职责重叠或制造黑盒的第三方库：

| 层次 | 最终选型 | 选型与简化理由（C++ 工程师透明准则） |
| :--- | :--- | :--- |
| **双端微内核** | **TypeScript + Cordis v4（Server & Client 同构）** | 全系统唯一的组件化、依赖注入（`inject`）、可逆副作用（`ctx.effect`）与事件管道内核 |
| **本地通信与服务层** | **原生 `node:http` + Cordis `webServer / connection`（Unary & Stream RPC）** | 替代 Fastify。基于 `Map` 动态注册 RPC 与流式通道，100% 支持 O(1) 运行期热卸载；内置 `127.0.0.1` 绑定、`Origin/Host` 防跨站校验与 `window.__ZJ_BOOT__` 同步引导 |
| **边界数据校验** | **Zod（仅限 3 个外部不可信边界）** | 仅在 **① RPC/HTTP 入参、② `cordis.patch.yml` / 插件清单读取、③ LLM 结构化 JSON 输出** 三处做运行期校验；内部模块间一律传纯 TS `interface / type`（编译后 0 运行时开销） |
| **本地双轨存储** | **`better-sqlite3`（原生参数化 SQL 的 TS 函数封装）→ 本地 Markdown Vault** | **去掉 Drizzle ORM**，直接用 TS 强类型函数封装干净的参数化 SQL（`?` 绑定），配合 `PRAGMA user_version`（~20 行）管理表结构版本；**SQLite 为唯一真相源，Markdown 为单向幂等导出**。（*注：不换 Node 22 内置 `node:sqlite`，因其默认未编译 SQLite FTS5 全文检索模块*） |
| **AI 与隐私网关** | **Node 22 原生 `fetch` + ~60 行透明 SSE 解析器** | 统一走 **OpenAI 兼容协议**（覆盖云端 API 与本机 Ollama / LM Studio），零黑盒 AI SDK；架构层对 `LOCAL_ONLY` 插件硬校验回环 URL |
| **前端视图与插槽** | **React 19 + Vite + Tailwind CSS v4 + Lucide Icons** | 配合自研极薄的 `@zhaojian/ui-slots`（5 类插槽）与 `@zhaojian/ui-primitives`（基础原子组件 + 按需极少量 Radix 无障碍原语） |
| **前端状态与动效** | **`clientStore`（`useSyncExternalStore`）+ 原生 CSS Transitions / SVG** | **砍掉 TanStack Query、Zustand、Framer Motion、Recharts**。本机毫秒级 RPC + ~50 行 `useSyncExternalStore` 响应式服务足够干净；心情日历用纯 CSS Grid，V2 角色轮廓用 ~50 行原生 SVG |
| **桌面打包（V2）** | **Tauri 2.0（薄原生壳 + 托管本地 Node Sidecar）** | V1 先以单命令本地 Web 极速交付；V2 封装为双击即用的桌面应用（优先 macOS） |
| **自动化测试** | **Vitest（核心必配）+ Playwright（按需端到端）** | Vitest 在内存 SQLite 与无端口内存 RPC 下毫秒级验证双端 Fiber 热卸载零残留、提问状态机与 Markdown 单向投影幂等性 |

---

## 四、插件包规范、配置 Patch 与事件调度约定

### 4.1 统一插件目录结构（单一 `plugins/` 入口）

每个插件都是一个自包含目录，通过 `package.json` 中的 `zhaojian` 字段声明前后端入口、权限与默认配置（对齐 `dsh` 的 `dsh.bundle` / `dsh.client` 约定）：

```text
plugins/capture.mood-picker/
├── package.json           # 标准元信息 + "zhaojian" 扩展声明（id / inject / permissions / server / client）
├── server/
│   └── index.ts           # [可选] 后端 Cordis 插件：注册 RPC、SQLite 读写钩子、事件处理器
├── client/
│   └── index.tsx          # [可选] 前端 Cordis 插件：向 slots 注册导航、首页卡片、路由页
└── assets/                # [可选] 声明式题库 (YAML/JSON)、Prompt 模板 (MD)、主题 CSS 变量
```

`package.json` 中的 `zhaojian` 清单示例：

```json
{
  "name": "@zhaojian-plugin/skill-mind-ask",
  "version": "1.0.0",
  "zhaojian": {
    "id": "skill.mind-ask",
    "title": "随心问",
    "category": "skill",
    "privacyLevel": "USER_CONFIGURED",
    "permissions": ["signals:read", "signals:write", "ai:chat"],
    "inject": {
      "required": ["storage", "ai", "connection"],
      "optional": ["mood"]
    },
    "server": "./dist/server/index.js",
    "client": "./dist/client/index.js",
    "defaultConfig": {
      "dailyQuestionLimit": 5,
      "questionsFile": "./assets/questions.yaml"
    }
  }
}
```

> **统一入口说明**：所有插件均位于仓库 `plugins/<id>/` 单一入口下，后端由 `tsx` 加载、前端经 `platform-bridge` 按需转译为标准 ESM `.js` 并通过 `importmap` 共享唯一的 `PLATFORM_MODULES` 实例；本机 `~/.zhaojian/` 仅按 `config/`、`data/`、`docs/` 三分保存配置、数据库与 Markdown 文档，不加载外部代码。

### 4.2 分层配置与 `cordis.patch.yml`（整块替换、零深合并黑盒）

完全对齐 `dsh` 官方配置合并语义，按以下顺序自底向上求值：
1. **底座默认层**：`zhaojian-base`（核心服务默认参数）；
2. **预设 Bundle 层**：如 `bundle.minimal`（V1 默认启用的 L0 核心插件列表及默认 `config`）；
3. **用户覆盖层（`~/.zhaojian/config/cordis.patch.yml`）**：用户在界面上的所有启停、模型配置、文档目录与参数调整均持久化于此。

```yaml
# ~/.zhaojian/config/cordis.patch.yml 示例
patches:
  # 1. 按 ID 定位已有插件：整块替换 config（Whole-Entry Replacement，不做递归深合并）
  - id: ai
    config:
      baseUrl: "http://127.0.0.1:11434/v1"
      apiKey: ""
      model: "qwen2.5:14b"

  - id: wisdom.buddhism
    config:
      density: "insight" # gentle | insight | zen

  # 2. 一键禁用某个插件（触发双端 Fiber LIFO 卸载，上游弱依赖自动降级）
  - id: capture.mood-picker
    disabled: true
```

### 4.3 Cordis 事件调度语义规范（避坑约束）

为防止误用 Cordis 事件调度导致“第二个插件不执行”，内核统一规范业务扩展钩子的调度模式：

| 调度模式 | Cordis API / 包装 | 精确行为语义 | 在「照见」中的典型用途 |
| :--- | :--- | :--- | :--- |
| **并行通知** | `await ctx.parallel(event, payload)` | 所有监听插件并发执行，不短路 | `mood:logged`、`signal:created` 广播通知 |
| **熔断拦截** | `ctx.bail(event, payload)` | 按序执行，**任一插件返回非 `undefined` 值即刻短路拦截** | `privacy:before_external_ai`（`LOCAL_ONLY` 隐私硬拦截）、回访红线否决 |
| **洋葱瀑布流** | `await ctx.waterfall(event, draft, next)` | 每个插件加工 `draft` 后**必须调用 `return next(updatedDraft)`** 传给下一棒 | `daily_page:assemble`（心情 → 经历要点 → 觉察 → 佛学/DIY 智慧流派依次往《今日一页》追加区块）、`mind_ask:build_context` |

---

## 五、核心领域模型与 SQLite / Markdown 双轨存储

### 5.1 核心纯 TS 领域契约（`@zhaojian/shared`）

内部传递零运行时开销的纯 TypeScript 接口：

| 实体 | 职责 | 关键字段 |
| :--- | :--- | :--- |
| **`LifeSignal`** | 统一生命信号信封（屏蔽一切输入来源差异） | `id`, `capturedAt`, `timeRange?`, `sourcePluginId`, `tier ('L0'~'L3')`, `kind ('subjective' \| 'objective')`, `content`, `reasoningTrace?`, `moodHint?`, `rawMediaBurned` |
| **`MoodEntry`** | 5 档表情心情记录 | `id`, `recordedAt`, `level (1~5)`, `tags[]`, `note?` |
| **`ChatMessage`** | 随心记对话消息与提问状态 | `id`, `sessionDate`, `role`, `content`, `questionId?`, `quickReplies?`, `skipped?`, `createdAt` |
| **`OpenThread`** | 随心问阶段二「心事线索」（V2 启用） | `id`, `topicSummary`, `firstSeenAt`, `status ('pending' \| 'revisited' \| 'eased' \| 'closed')`, `revisitHistory[]`, `skipCount` |
| **`DailyPage`** | 按需生成并缓存的《今日一页》 | `date`, `moodFlow[]`, `highlights[]`, `extractedItinerary?[]`, `reflection`, `wisdomMapping?`, `mirrorReply`, `generatedAt` |
| **`CharacterProfile`** | 演化中的虚拟角色画像（V2 启用完整演化） | `nickname?`, `baseInfo`, `dimensions?`, `stateTags[]`, `observedTraits[]`, `wisdomDensity`, `dailyQuestionLimit` |

### 5.2 数据层与 AI 记忆分层规范（双源分治 + 插件命名空间隔离）

1. **按数据性质分治真相源（Hybrid Source of Truth）**：
   * **高频结构化交互流水（SQLite `data/zhaojian.db` 为唯一真相源）**：`MoodEntry`、`ChatMessage`、`LifeSignal`、`OpenThread` 及 `documents` 元数据索引。所有查询、统计与状态机 100% 走预编译参数化 SQL（`better-sqlite3` + `PRAGMA user_version`）；喂给 AI 时在**纯内存**中动态渲染为极简 Markdown 上下文，用完即焚、不落盘碎片副本。
   * **长文与高密度沉淀档案（Markdown `docs/` 为唯一真相源）**：顶层严格只分 **`user/`** 与 **`plugins/<plugin-id>/`** 两区，禁止插件在根目录乱建文件夹：
     * `docs/user/`（或用户指定的本机已有外部目录，原地映射不拷贝、零 `plugins/` 侵入）：用户日记、周记、随笔与历史笔记。
     * `docs/plugins/<plugin-id>/`：由底座 `writePluginDocument(pluginId, ...)` 强制隔离的插件专属产出区——例如 `core.daily-page/YYYY-MM-DD.md`（每日总结）、`core.profile/profile.md`（永远唯一 1 份的当前活体画像）、`growth.reports/YYYY-MM.md`（按阶段留存的历史画像与 AI 总结快照，专用于跨阶段对比、看见用户成长）。
2. **最简同步与防文件爆炸铁律**：
   * 不引入 `fs.watch` 后台监听，仅在宿主启动、App 内读写及用户手动点击「刷新文档索引」时增量同步 `documents` 索引（按 `owner` 区分 `'user'` 与具体 `<plugin-id>`）。
   * 生命周期铁律：**临时原料留内存、活体状态单文件覆盖、周期归档按日期唯一命名、阶段成长快照按月留档不覆盖旧阶段**。

```text
~/.zhaojian/
├── config/
│   └── cordis.patch.yml            # 唯一运行期配置（AI / 偏好 / userDocsDir / 插件启停与 config）
├── data/
│   ├── zhaojian.db (+ -wal / -shm) # 结构化流水真相源 + documents 元数据索引
│   └── plugins/<plugin-id>/        # [按需] 插件私有非文本文件/缓存
└── docs/
    ├── user/                       # 用户自有 Markdown（或原地映射用户本机已有目录，不拷贝）
    └── plugins/
        ├── core.daily-page/        # 《今日一页》插件专属（YYYY-MM-DD.md）
        ├── core.profile/           # 角色画像插件专属（V2：唯一 1 份 profile.md）
        └── growth.reports/         # 阶段复盘插件专属（V2：YYYY-MM.md 成长时间轴快照）
```

---

## 六、本机隐私与安全边界

1. **严格回环监听与跨站防护**：`webServer` 强制仅绑定 `127.0.0.1`；`connection` 层强制校验 `Host` / `Origin` 白名单与启动随机会话令牌（注入于 `window.__ZJ_BOOT__`），彻底阻断浏览器恶意网页通过 CSRF / DNS Rebinding 访问本机接口。
2. **`LOCAL_ONLY` 架构层硬拦截与“阅后即焚”**：凡插件声明 `privacyLevel: "LOCAL_ONLY"`（如 V3 定期截屏、未来摄像头），`ai` 服务在发请求前强制校验目标 `baseUrl` 必须为本机回环地址（`127.0.0.1` / `localhost` / `[::1]`），违者直接由 `bail` 钩子熔断；原始图像帧仅驻留内存缓冲区，提炼文字后即刻释放并标记 `rawMediaBurned = true`。
3. **跨语言 Python 桥接隔离（V3+ 按需）**：需要 Python 生态的插件必须通过 `ctx.effect` 启动受控本地子进程或 MCP 连接，禁用插件时由 `Fiber` 析构回调强制终止并确认子进程退出，杜绝后台孤儿进程。

---

## 七、精简 Monorepo 目录结构与测试策略

### 7.1 工程目录蓝图（克制拆包，拒绝多级构建内耗）

```text
zhaojian/
├── docs/                            # 产品、路线图、技术架构与目录设计文档
│   ├── prd.md
│   ├── roadmap.md
│   ├── tech_design.md
│   └── directory_architecture_analysis.md
├── packages/                        # [公共 SDK 层] 宿主与插件共同 import 的契约与基础库
│   ├── shared/                      # 0 运行时依赖的纯 TS 领域接口、RPC 契约与 3 处边界 Zod Schema
│   ├── ui-slots/                    # 对标 dsh-client-ui-slots：强类型 5 类插槽内核（纯 TS，与业务解耦）
│   └── ui-primitives/               # 对标 dsh-client-ui-primitives：温润静雅基础 React 原子组件与主题变量
├── apps/                            # [可运行宿主层] 本地双端宿主进程与窗口外壳
│   ├── host/                        # 后端 Node 宿主：Server Cordis + src/base/ (web-server/connection/storage/ai) + src/loader/ (loader/patch)
│   ├── client/                      # 前端 Web 宿主：Client Cordis + src/base/ + src/loader/ + src/system/ (插件中心/引导) + src/shell/
│   └── desktop/                     # [V2] Tauri 2.0 薄原生壳（托管 host Sidecar + 系统托盘）
├── plugins/                         # [统一插件层] 所有内置插件、参考样板与新增开发插件（双端同构，严禁跨插件直接 import）
│   ├── demo.echo/                   # [V1] 最小双端热插拔参考样板插件
│   ├── capture.mood-picker/         # [V1] 5 档表情心情 + 留白心情日历
│   ├── capture.mind-chat/           # [V1] 随心记流式对话界面
│   ├── skill.mind-ask/              # [V1/V2] 随心问确定性状态机 + assets/questions.yaml
│   ├── wisdom.buddhism/             # [V1] 佛学智慧映照 + assets/prompts/
│   ├── core.daily-page/             # [V1] 《今日一页》瀑布流汇总与稀疏态降级
│   └── theme.serene-light/          # [V1] 温润静雅默认主题
├── scripts/                         # 照见专属 0-Token AST 架构守卫（arch_lint.mjs，由 rail check 自动执行）
├── Makefile                         # 统一薄入口（make check / make format / make review / make build）
├── tests/                           # 跨端集成验收（E2E）与工程护栏自测
└── package.json                     # npm workspaces 根配置：npm run dev / npm start (一键启动) / npm test
```

### 7.2 自动化测试策略

* **双端微内核与插件隔离单测（Vitest，毫秒级无端口运行）**：
  1. **双端热启停零残留测试**：加载测试插件 → 验证后端 RPC、事件监听与前端 `ui-slots` 项生效 → 禁用插件 → 断言 RPC 表、事件表与 UI 插槽 100% 清零；
  2. **故障隔离测试（Rollback Safety）**：加载故意抛错的坏插件 → 断言 Loader 安全捕获并标记 `ERROR_ISOLATED`，其余插件与宿主完全正常；
  3. **弱依赖降级与瀑布流拼装测试**：禁用 `capture.mood-picker` → 断言 `skill.mind-ask` 与 `core.daily-page` 无报错自动降级；验证 `waterfall` 正确串联多流派智慧插件；
  4. **确定性状态机与单向投影测试**：验证每日 5 问上限、跳过不重复、SQLite 增删后 Markdown 幂等重导出。
* **端到端闭环测试（Playwright）**：验证首屏 `window.__ZJ_BOOT__` 零闪烁启动、30 秒首次模型连接测试、点心情、流式轻聊、《今日一页》按需生成与插件中心热开关。

---

## 八、三版本演进总览

详细里程碑与验收标准（DoD）见 **[版本发展路线图（docs/roadmap.md）](roadmap.md)**：

| 版本 | 核心目标 | 架构与生态演进焦点 |
| :--- | :--- | :--- |
| **V1 · 骨架立住，镜子能照** | 本地 Web 单命令一键启动；跑通 DSH 双端 Cordis 生态 + L0 每日闭环 | 双端 Cordis v4 + `zhaojian-base`（RPC/Stream + 原生 SQL 封装 + 单向 Markdown + OpenAI/Ollama 网关）+ `PLATFORM_MODULES` / `ui-slots` / `ui-primitives` + `cordis.patch.yml` + `plugins/` 统一插件目录（5 核心插件 + 默认主题 + `demo.echo` 样板插件） |
| **V2 · 生态长丰满，住进日常** | 内核零业务改动，纯增纵向记忆与可选插件 + 桌面常驻 | 新增 `memory.open-thread`（7 条硬编码回访红线）、`core.character-profile`、`insight.periodic-report`、日记/行程/摘录/语音/FTS5 `trigram` 检索插件、预设 Bundle 与插件脚手架 + **Tauri 2.0 桌面端（优先 macOS）** |
| **V3 · 自生长生态，千人千面** | 高敏无感观察插件 + DSH 式 AI Creator Mode | 新增 `capture.screen-observer`（`LOCAL_ONLY` + 阅后即焚 + 空闲/pHash 控能耗）、首页自由拖拽画布、**对话生成并热挂载插件（Creator Mode）** 及按需 Python 桥接插件 |
