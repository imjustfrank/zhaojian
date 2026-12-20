# 照见（zhaojian）任务看板

> 设计思路与本阶段全貌见 [kanban/PLAN.md](./PLAN.md)；熔断红线：同一报错连续失败 **3 次** 或单卡超过 **8 轮**，立即停机将卡片移入 `Blocked` 并记录报错指纹交给人处理。

## Todo
- *(全部卡片已完成，等待下一里程碑规划)*

## In Progress
- *(空；M1.2 全部核心插件与架构收敛已完成)*

## Blocked
- *(暂无卡点)*

## Done
- **`CARD-17` 更新中英文双语 README（默认中文 `README.md` + `README.en.md`）**：更新默认中文 `README.md` 并新增对等英文版 `README.en.md`，顶部支持双向互跳，同步刷新 `~/.zhaojian/{config,data,docs}` 双源存储、7 个已交付插件清单与最新技术栈。
- **`CARD-11` 佛学智慧映照与《今日一页》自动回顾（`wisdom.buddhism` & `core.daily-page`）**：落地三档佛学映照插件（`gentle` / `insight` / `zen` 外置模板 + 无模型本地降级）与双端《今日一页》插件（按需生成、缓存、手动重生成、按日回看、全天留白与稀疏态温柔降级，按 `CARD-16` 规范归档至 `docs/plugins/core.daily-page/YYYY-MM-DD.md`），热关闭智慧/心情插件无报错降级。
- **`CARD-10` 随心记聊天界面与“每日最多 5 问”对话规则（`capture.mind-chat` & `skill.mind-ask`）**：落地 `skill.mind-ask` 确定性状态机（每日上限 0~5 问、跳过不重复、郁闷先关心、结束态不追问、弱依赖心情插件优雅降级）与 `capture.mind-chat` 双端流式聊天插件（打字机流式回应、快捷回复、跳过/结束、单条删除与首页卡片）。
- **`CARD-16` `docs/` 命名空间收敛（`user/` + `plugins/<plugin-id>/`）与 AI 记忆分层文档定稿**：确立 `docs/user/`（用户自有/外部目录原地映射，零侵入不拷贝）与 `docs/plugins/<plugin-id>/` 两分隔离结构，SQLite `documents` 新增 `owner` 字段与按 `owner` 过滤，底座提供插件专属安全文档 API，并同步定稿 `docs/tech_design.md` 中的 AI 记忆与成长对比闭环（10 组 27 条全绿）。
- **`CARD-15` 插件中心零抖动 UI 与双端热启停单行道串行锁**：删除顶部成功提示横幅根治卡片上下跳动，启用整页单锁 + 同步闸门与固定按钮宽度，并在 `PluginManagerService` 与 `ClientPluginLoader` 各加 1 条全局单行道，补齐双端并发压测，`npm run build && make check`（10 组 27 条）全绿。
- **`CARD-14` 回归测试补齐与架构文档同步**：同步更新全部旧 `vaultDir` / `mood(s)/*.md` 测试断言，新增 `tests/card-12-hybrid-storage.test.ts` 验证目录三分、原地索引、外部修改直读、路径穿越拦截与切换 `docsDir` 重扫，并同步更新 `docs/`。
- **`CARD-13` 清理心情插件 MD 双写并补齐设置页文档目录配置**：移除 `capture.mood-picker` 中 `exportMonthMoodsMarkdown` 双写逻辑；在设置页新增「文档目录（Markdown 真相源）」配置与「刷新文档索引」按钮，更新配置路径文案。
- **`CARD-12` 本机目录收敛与双源存储底座重构（`config / data / docs`）**：落地 `~/.zhaojian/{config,data,docs}` 极简三层架构，新增 SQLite `documents` 索引表、启动增量扫描、`docs.*`（`list/read/write/delete/sync`）RPC 与 `getPluginDataDir()`，移除心情自动 Markdown 投影。
- **`CARD-09` 一键记心情与留白心情日历（`capture.mood-picker`）**：落地双端心情插件（5 档表情一键点选、可选标签/备注、单条删除、`home.widgets` 卡片与 `/mood` 留白月历）、SQLite → `mood/YYYY-MM.md` 单向幂等导出与 `mood.todaySummary` 上下文接口，补齐 2 项集成测试，卸载零残留。
- **`CARD-08` 准备初识题库、三档映照文案与默认浅色主题（`theme.serene-light`）**：定稿 24 道初识轻问题（`questions.yaml`）与三档佛学映照模板（`gentle`/`insight`/`zen`），落地 `theme.serene-light` 双端浅色主题插件与 3 项集成测试，卸载后 CSS 变量零残留。
- **`CARD-07` 打通插件开发底子并升级样板插件（`demo.echo`）**：落地 `PLATFORM_MODULES` `<script type="importmap">` + `/static/platform/*.js` 单例桥接与 `.ts`/`.tsx` 内存 `esbuild` 转译管线，将 `plugins/demo.echo/` 升级为 TS/TSX 参考样板并补齐 3 项集成测试，`npm run build && make check`（16/16）全绿。
- **`CARD-06` 目录架构对称重构与样板插件统一归并 `plugins/`**：后端 `kernel/` 重命名为 `loader/`（保持 `base/storage.ts` 不动）；前端 `runtime/` 解耦拆分为零逆向依赖的 `base/`（`connection.ts` / `store.ts` / `platform.ts` / `context.ts`）与 `loader/`（`loader.ts`），`builtin/` 重命名为 `system/`；移除顶层 `examples/` 并将样板插件迁入 `plugins/demo.echo/`，`npm run build` + `make check` 全绿。
- **`RAIL-01` 移除本地冗余护栏与配置，切换统一 `rail` 薄 `Makefile` 与 CI**：已清理本地冗余门禁/熔断/钩子脚本与本地 `biome.json`，接入统一薄 `Makefile`、`rail init` 软链托管与等价 CI 流程，精简 `tests/guardrails.test.ts` 仅保留 `arch_lint` 测试。
- **`RAIL-02` 同步项目文档门禁引用并为 `BOARD.md` 补齐标准路由标签**：已清理过时门禁引用并为 `CARD-06`~`CARD-11` 补齐路由标签。
- **`CARD-01` 工程底座、TypeScript 严格规范与 6 道门禁初始化**：完成 `npm workspaces`、`tsconfig.base.json`、`biome.json`、`AGENTS.md`、`kanban/BOARD.md`、`.agents/hooks.json`、`scripts/` 6 道门禁与 4/4 护栏单测。
- **`CARD-02` 共享契约、5 类 UI 插槽与原子组件包**：完成 `@zhaojian/shared`（零依赖纯 TS 类型 + 3 边界 Zod）、`@zhaojian/ui-slots`（5 类强类型插槽 + 5/5 单测）与 `@zhaojian/ui-primitives`（温润原子组件 + CSS Token）。
- **`CARD-03` 后端宿主 `apps/host` 与 `zhaojian-base` 底座**：完成 Server Cordis v4、`cordis.patch.yml` 整块替换、`PluginManager` 故障隔离、原生 `node:http` RPC/Stream 连接层、`better-sqlite3` 原生 SQL → Markdown 单向投影、OpenAI/Ollama 兼容层与 `LOCAL_ONLY` 硬拦截（15/15 单测全绿）。
- **`CARD-04` 前端宿主 `apps/client`、插件中心与 30 秒引导**：完成 Client Cordis v4、`window.__ZJ_BOOT__` 同步引导、`PLATFORM_MODULES` 平台单例表、纯插槽 App Shell、插件中心热启停与设置/引导页（Vite 构建 55ms，全门禁通过）。
- **`CARD-05` M1.1 双端热插拔样板插件与端到端门禁验收**：落地 `examples/vault-plugins/demo-echo` 与 `tests/m1-1-e2e.test.ts`，6 道确定性门禁与 16/16 测试全绿。
