# 照见 · 觉察与解脱

一款**本地优先（Local-First）**的 AI 个人成长与生命记录桌面应用。以「玩游戏的心态过人生」「觉察自身、重过程轻结果」为内核，帮助你卸下焦虑、照见真实、回归当下。

## 核心特点

- **零压交互，告别打卡负担**：不要求写日记或填行程。只需在**随心记**里和 AI 轻聊几句（含两阶段「随心问」与温和的心事回访），或一键点选 **5 档表情心情**，系统自动整理生成《今日一页》与行程时间轴。
- **角色演化与智慧映照**：人物画像从日常记录中自然“长出来”；针对真实情绪与执着瞬间提供**行为 ↔ 佛学智慧映照**（柔和白话 / 点睛映照 / 深入禅观三档可调），并定期生成 15 / 30 / 60 天《阶段人物志》。
- **本地优先与隐私边界**：零云端账号、零强制上传，所有数据归属本机 Vault（SQLite + 人类可读 Markdown）。可选的 L2 定期截屏观察默认关闭，开启后强制仅走本机离线模型且原图阅后即焚。
- **全插件同构微内核架构**：全面对齐 **DeepSeek Harness（`dsh`）** 官方架构，前后端双端同构运行 **Cordis v4** 微内核；主界面插槽、采集入口、AI Skill 与主题均以可热插拔插件运行，支持按 ID 整块替换式 `cordis.patch.yml` 配置与低门槛 DIY 扩展。

## 技术选型

- **双端微内核**：TypeScript + **Cordis v4**（Node 后端与 Browser 前端同构运行）
- **本地通信与后端**：原生 `node:http` + Cordis `webServer / connection`（强类型 Unary & Stream RPC）+ 边界 Zod 校验（需要 Python 生态时按需通过隔离桥接插件接入）
- **前端与插槽体系**：React 19 + Vite + Tailwind CSS v4 + `PLATFORM_MODULES` 单例共享表 + 5 类强类型 `ui-slots` + `ui-primitives` 原子组件库
- **本地存储**：`better-sqlite3`（原生参数化 SQL 的 TS 函数封装，唯一真相源）→ 本地 Markdown Vault（单向幂等导出）
- **AI 接入**：原生 `fetch` 统一 OpenAI 兼容协议 + 透明 SSE 流式（覆盖本机 Ollama / LM Studio 与主流云端 API，内建 `LOCAL_ONLY` 硬拦截）
- **桌面封装（V2）**：Tauri 2.0（薄原生壳 + 托管本地 Sidecar + 系统托盘）

## 工程目录结构

```text
zhaojian/
├── packages/                          # [公共 SDK 层] 宿主与插件共同 import 的契约与基础库
│   ├── shared/                        #   纯 TS 领域模型、RPC 契约与 3 处外部边界 Zod Schema（0 运行时依赖）
│   ├── ui-slots/                      #   前端 5 类强类型 UI 插槽内核（single / list / keyed / chain / hoc）
│   └── ui-primitives/                 #   温润静雅 React 原子组件库与 --zj-* CSS 主题变量
│
├── apps/                              # [可运行宿主层] 本地双端宿主进程与窗口外壳
│   ├── host/                          #   后端 Node.js 本地守护宿主（严格仅监听 127.0.0.1）
│   │   ├── src/
│   │   │   ├── base/                  #     L1 后端底座：storage.ts(SQLite→MD) / ai.ts / connection.ts / web-server.ts
│   │   │   ├── loader/                #     L2 插件加载与配置层：loader.ts(扫描/隔离回滚) / patch.ts(整块替换)
│   │   │   ├── cordis.d.ts            #     Server Cordis 服务接口类型扩展
│   │   │   ├── index.ts               #     Host 装配总入口
│   │   │   └── cli.ts                 #     命令行一键启动入口
│   │   └── tests/                     #     后端底座与故障隔离单测
│   │
│   ├── client/                        #   前端沙箱 GUI 宿主应用（浏览器 / V2 WebView）
│   │   ├── src/
│   │   │   ├── base/                  #     L1 前端底座：connection.ts / store.ts / platform.ts / context.ts
│   │   │   ├── loader/                #     L2 前端插件加载器：loader.ts（解析 __ZJ_BOOT__ 并热启停插件 Fiber）
│   │   │   ├── system/                #     宿主系统管理面板（不可卸载）：plugin-center.tsx / settings-and-onboarding.tsx
│   │   │   ├── shell/                 #     L4 空白窗口骨架：AppShell.tsx（零硬编码业务，纯消费 ui-slots）
│   │   │   └── main.tsx               #     Client 启动总入口
│   │   └── index.html                 #     HTML 入口（配合宿主同步注入 __ZJ_BOOT__ 与 importmap 共享单例）
│   │
│   └── desktop/                       #   [V2 规划] L4 Tauri 2.0 桌面薄壳（托管 host Sidecar + 系统托盘）
│
├── plugins/                           # [L3 统一插件层] 所有内置业务插件、样板插件与新增开发插件（垂直切分，严禁跨插件 import）
│   ├── demo.echo/                     #   最小双端热插拔参考样板插件（package.json + server/ + client/）
│   ├── capture.mood-picker/           #   [V1] 5 档表情心情与留白心情日历
│   ├── capture.mind-chat/             #   [V1] 随心记流式对话界面
│   ├── skill.mind-ask/                #   [V1] 随心问确定性状态机（含 assets/questions.yaml）
│   ├── wisdom.buddhism/               #   [V1] 佛学智慧映照（含 assets/prompts/）
│   ├── core.daily-page/               #   [V1] 《今日一页》瀑布流汇总与稀疏态降级
│   └── theme.serene-light/            #   [V1] 温润静雅默认主题
│
├── scripts/                           # 照见专属 0-Token AST 架构守卫（arch_lint.mjs，由 rail check 自动执行）
├── Makefile                           # 统一薄入口（make check / make format / make review / make build）
├── tests/                             # 跨端集成验收（E2E）与工程护栏自测（Vitest）
├── docs/                              # 产品需求、路线图、技术架构与目录设计文档
├── kanban/                            # 任务与熔断状态看板（BOARD.md）
└── package.json                       # npm workspaces 根配置与统一脚本入口
```

> **运行期本机数据目录**：个人隐私数据不存放在代码仓库内，统一保存在 `~/.zhaojian/vault/`（含唯一真相库 `data.db`、插件配置覆盖层 `cordis.patch.yml`、单向导出的 `daily/` & `moods/` Markdown 档案及运行期外部插件目录 `plugins/`）。

## 快速启动

> 环境要求：Node.js `>= 22.0.0`（使用内置 `npm workspaces`，无需额外安装全局工具）。

```bash
# 1. 安装依赖
npm install

# 2. 构建前端并一键启动本地服务（仅监听 127.0.0.1:3721，自动打开浏览器）
npm run build && npm start

# 开发模式（前后端并行热更新）
npm run dev
```

如需参考插件写法或开发新功能插件，可对照 `plugins/demo.echo/` 直接在 `plugins/<plugin-id>/` 下创建同构插件目录（按需包含 `package.json`、`server/`、`client/` 与 `assets/`），宿主启动时会自动扫描挂载并支持在「插件中心」免重启热启停。

## 测试与质量门禁

```bash
# 运行全部自动化测试用例（Vitest）
npm test

# 运行完整确定性质量门禁（Biome Lint/Format + 严格 tsc + arch_lint + 全量单测 + 防改测试守卫）
make check

# 运行两段式省 Token 代码评审（先过 make check，再输出精简 Diff 与风险清单）
make review
```

## 项目状态与文档

当前已完成 **V1 · M1.1**（双端 Cordis v4 工程骨架与 6 道确定性门禁），即将按定稿目录结构收拢重构并推进 V1 · M1.2 核心业务插件，核心文档如下：

- [产品需求文档（PRD V1.4）](docs/prd.md)
- [版本发展路线图（Roadmap V1.1）](docs/roadmap.md)
- [技术架构设计（Tech Design V3.0）](docs/tech_design.md)
- [目录架构分析与定稿方案](docs/directory_architecture_analysis.md)
- [项目入口与门禁红线（AGENTS.md）](AGENTS.md)
- [任务看板（kanban/BOARD.md）](kanban/BOARD.md)
