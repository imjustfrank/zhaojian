<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p align="center">
  <img src="./assets/readme/hero-zh.svg" width="100%" alt="照见 · 觉察与解脱 — 本地优先、零压交互的 AI 个人成长与生命记录应用，支持 5 档心情点选、随心记轻聊、今日一页与 4 套温润主题">
</p>

**照见（Zhaojian）** 是一款**本地优先（Local-First）**的 AI 个人成长与生命记录应用。它以「觉察自身、重过程轻结果」为内核——没有打卡连胜、没有未完成待办；想起来时点一下心情或轻聊几句，所有数据 100% 留在本机。

## 为什么不同

- **零压日常闭环**：一键点选 5 档表情心情，或在**随心记**里与 AI 轻聊（内置确定性「随心问」状态机：每日上限 `0~5` 问、跳过不重复、低心情优先关心、结束态不追问）；按需生成《今日一页》，哪怕整天留白或只点过一次心情也能温柔成页。
- **三档佛学智慧映照 + 4 套温润主题**：外置 `gentle`（柔和白话）/ `insight`（点睛映照）/ `zen`（深入禅观）三档模板（无模型时自动本地降级）；内置宣纸浅白、暖杏素笺、青岚素墨、静夜墨纸 4 套 `--zj-*` 语义色板，设置页实时切换并持久化。
- **双源分治与零侵入数据主权**：高频结构化交互（心情、对话、信号）以 SQLite 为真相源；长文笔记与周期沉淀档案以本地 Markdown 为真相源，可将「用户文档目录」原地指向本机已有笔记文件夹（不拷贝、不向外部目录写入插件文件）。
- **双端同构热插拔微内核**：前后端同构运行 **Cordis v4** 微内核，7 个内置插件统一收口于 `plugins/` 单一入口；支持在插件中心免重启热启停、LIFO 零残留卸载与异常回滚隔离（`ERROR_ISOLATED`）。

## 架构与数据流

<p align="center">
  <img src="./assets/readme/architecture-zh.svg" width="100%" alt="照见双端 Cordis v4 微内核架构与 ~/.zhaojian/{config,data,docs} 本地三层双源存储图">
</p>

- **严格本地回环**：后端仅绑定 `127.0.0.1` 并校验 `Host` / `Origin` 与随机会话令牌；`LOCAL_ONLY` 插件硬拦截非回环外网地址。
- **单一插件入口**：所有插件位于 `plugins/<plugin-id>/`，后端由 `tsx` 加载，前端由 `esbuild` 按需内存转译并通过 `importmap` 共享宿主的唯一 React / Cordis / UI 单例。
- **清晰三层本机目录（`~/.zhaojian/`）**：
  - `config/cordis.patch.yml`：唯一配置（AI 模型、偏好、用户文档目录、插件启停与独立 config）
  - `data/zhaojian.db`：SQLite 结构化流水真相源 + Markdown 元数据索引（及按需 `data/plugins/<id>/`）
  - `docs/user/` 与 `docs/plugins/<id>/`：用户自有 Markdown（可原地映射外部目录）与插件专属归档严格分离

## 快速开始

> 环境要求：Node.js `>= 22.0.0`（使用内置 `npm workspaces`，无需额外全局工具）。

```bash
# 1. 安装依赖
npm install

# 2. 构建前端并一键启动本地服务（监听 127.0.0.1:3721，自动打开浏览器）
npm run build && npm start

# 开发模式（前后端并行热更新）
npm run dev
```

首次打开后，可在「设置」页配置本机 Ollama（默认 `http://127.0.0.1:11434/v1`）或任意 OpenAI 兼容模型 API；即使暂不配置模型，所有核心插件也提供温润的本地离线体验。

## 内置插件一览

| 插件 ID | 名称 | 核心能力 |
| :--- | :--- | :--- |
| `capture.mood-picker` | 心情点选 | 5 档表情一键记录、标签/备注、单条删除、留白月历与 `mood.todaySummary` |
| `capture.mind-chat` | 随心记 | Stream RPC 打字机流式轻聊、快捷回复、跳过/结束、单条删除与首页卡片 |
| `skill.mind-ask` | 随心问 | 确定性状态机（每日 `0~5` 问上限、跳过不重复、郁闷先关心、弱依赖心情插件） |
| `wisdom.buddhism` | 佛学智慧映照 | 三档外置模板（`gentle` / `insight` / `zen`）与无模型本地降级映照 |
| `core.daily-page` | 今日一页 | 按需生成、缓存、重生成、按日回看、稀疏/留白降级与 `docs/plugins/core.daily-page/` 归档 |
| `theme.serene-light` | 温润浅色主题 | 4 套温润配色（宣纸浅白 / 暖杏素笺 / 青岚素墨 / 静夜墨纸），设置页实时切换 |
| `demo.echo` | 回声卡片 | 最小双端 TS/TSX 热插拔开发参考样板 |

## 工程结构与质量门禁

<details>
<summary>展开查看完整仓库目录树（Monorepo + 统一 plugins/ 入口）</summary>

```text
zhaojian/
├── packages/
│   ├── shared/              # 纯 TS 领域模型、RPC 契约与外部边界 Zod Schema（0 运行时依赖）
│   ├── ui-slots/            # 前端 5 类强类型 UI 插槽内核（single / list / keyed / chain / hoc）
│   └── ui-primitives/       # 温润 React 原子组件库与 --zj-* CSS 主题变量
├── apps/
│   ├── host/                # Node.js 本地守护宿主（storage / ai / connection / loader / platform-bridge）
│   └── client/              # 浏览器前端宿主（纯插槽 AppShell + 插件中心 + 设置与引导）
├── plugins/                 # 唯一插件入口（垂直切分，严禁跨插件直接 import）
├── assets/readme/           # README 专属纯 SVG 视觉资产
├── scripts/arch_lint.mjs    # 0-Token TypeScript AST 架构守卫
├── tests/                   # 跨端集成、并发稳定性、双源存储与插件回归测试（Vitest）
├── docs/                    # PRD、路线图、技术架构与目录设计文档
└── kanban/                  # 当前里程碑计划（PLAN.md）与任务看板（BOARD.md）
```

</details>

```bash
# 运行全部自动化测试（Vitest）
npm test

# 运行完整确定性质量门禁（Biome Lint/Format + 严格 tsc + arch_lint + 全量单测）
make check

# 运行两段式省 Token 代码评审
make review
```

## 当前进度与文档

**V1 · M1.1 + M1.2** 已全部完成（7 个内置插件、双源存储与命名空间隔离、双端热启停串行锁，12 组 31 条自动化测试全绿）。

- [产品需求文档（PRD）](docs/prd.md) · [版本路线图（Roadmap）](docs/roadmap.md) · [技术架构设计（Tech Design）](docs/tech_design.md)
- [目录架构分析](docs/directory_architecture_analysis.md) · [工程红线（AGENTS.md）](AGENTS.md) · [任务看板（BOARD.md）](kanban/BOARD.md)
