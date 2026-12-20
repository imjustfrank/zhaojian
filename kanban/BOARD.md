# 照见（zhaojian）任务看板

> 设计思路与本阶段全貌见 [kanban/PLAN.md](./PLAN.md)；熔断红线：同一报错连续失败 **3 次** 或单卡超过 **8 轮**，立即停机将卡片移入 `Blocked` 并记录报错指纹交给人处理。

## Todo
- **`CARD-07` 打通插件开发底子并升级样板插件（`demo.echo`）** `[tier: high | route: single | scope: apps/client,apps/host,plugins/demo.echo,tsconfig.json,package.json | depends: CARD-06]`：让 `plugins/` 里的插件可以直接用 TS/React 写界面、与主程序共用同一份界面框架不打架（通过 `importmap` 与 `PLATFORM_MODULES`），并纳入类型与架构检查；把 `plugins/demo.echo/` 升级为标准参考样板，验证装卸零残留。验收：`npm run build && make check`。
- **`CARD-08` 准备初识题库、三档映照文案与默认浅色主题（`theme.serene-light`）** `[tier: medium | route: parallel | scope: plugins/theme.serene-light,plugins/skill.mind-ask/assets,plugins/wisdom.buddhism/assets | depends: CARD-07]`：定稿 20~30 道初次见面轻问题（`questions.yaml`）和三档口味佛学映照文案（柔和白话 / 点睛映照 / 深入禅观）；做出温润浅色默认主题插件并补齐加载/卸载测试。验收：`npm run build && make check`。
- **`CARD-09` 一键记心情与留白心情日历（`capture.mood-picker`）** `[tier: medium | route: parallel | scope: plugins/capture.mood-picker | depends: CARD-07]`：做出 5 档表情一键选心情（可选标签、备注、单条删除）和留白心情月历（首页卡片 + `/mood` 页面）；数据写入本地数据库并按月自动导出 Markdown 笔记，供聊天和今日一页读取，补齐增删与卸载零残留测试。验收：`npm run build && make check`。
- **`CARD-10` 随心记聊天界面与“每日最多 5 问”对话规则（`capture.mind-chat` & `skill.mind-ask`）** `[tier: medium | route: single | scope: plugins/capture.mind-chat,plugins/skill.mind-ask | depends: CARD-08,CARD-09]`：做出流畅打字机效果的聊天界面（支持自由倾诉、点快捷选项、跳过/结束、单条删除）；用明确程序规则管住提问节奏（每天最多 5 问、跳过不重复、郁闷先关心）；同时验证关闭“心情”插件后照常运行不报错。验收：`npm run build && make check`。
- **`CARD-11` 佛学智慧映照与《今日一页》自动回顾（`wisdom.buddhism` & `core.daily-page`）** `[tier: medium | route: single | scope: plugins/wisdom.buddhism,plugins/core.daily-page | depends: CARD-08,CARD-09,CARD-10]`：接上三档佛学视角映照，做出《今日一页》按需生成、缓存、手动重生成与按日回看（一整天空白或只点一次心情也能温柔产出简版，并导出 `daily/YYYY-MM-DD.md`），完成 M1.2 全流程与模块热关闭验收。验收：`npm run build && make check`。

## In Progress
- *(空；`CARD-06` 已完成，下一阶段认领 `CARD-07` 及后续 M1.2 卡片)*

## Blocked
- *(暂无卡点)*

## Done
- **`CARD-06` 目录架构对称重构与样板插件统一归并 `plugins/`**：后端 `kernel/` 重命名为 `loader/`（保持 `base/storage.ts` 不动）；前端 `runtime/` 解耦拆分为零逆向依赖的 `base/`（`connection.ts` / `store.ts` / `platform.ts` / `context.ts`）与 `loader/`（`loader.ts`），`builtin/` 重命名为 `system/`；移除顶层 `examples/` 并将样板插件迁入 `plugins/demo.echo/`，`npm run build` + `make check` 全绿。
- **`RAIL-01` 移除本地冗余护栏与配置，切换统一 `rail` 薄 `Makefile` 与 CI**：已清理本地冗余门禁/熔断/钩子脚本与本地 `biome.json`，接入统一薄 `Makefile`、`rail init` 软链托管与等价 CI 流程，精简 `tests/guardrails.test.ts` 仅保留 `arch_lint` 测试。
- **`RAIL-02` 同步项目文档门禁引用并为 `BOARD.md` 补齐标准路由标签**：已清理过时门禁引用并为 `CARD-06`~`CARD-11` 补齐路由标签。
- **`CARD-01` 工程底座、TypeScript 严格规范与 6 道门禁初始化**：完成 `npm workspaces`、`tsconfig.base.json`、`biome.json`、`AGENTS.md`、`kanban/BOARD.md`、`.agents/hooks.json`、`scripts/` 6 道门禁与 4/4 护栏单测。
- **`CARD-02` 共享契约、5 类 UI 插槽与原子组件包**：完成 `@zhaojian/shared`（零依赖纯 TS 类型 + 3 边界 Zod）、`@zhaojian/ui-slots`（5 类强类型插槽 + 5/5 单测）与 `@zhaojian/ui-primitives`（温润原子组件 + CSS Token）。
- **`CARD-03` 后端宿主 `apps/host` 与 `zhaojian-base` 底座**：完成 Server Cordis v4、`cordis.patch.yml` 整块替换、`PluginManager` 故障隔离、原生 `node:http` RPC/Stream 连接层、`better-sqlite3` 原生 SQL → Markdown 单向投影、OpenAI/Ollama 兼容层与 `LOCAL_ONLY` 硬拦截（15/15 单测全绿）。
- **`CARD-04` 前端宿主 `apps/client`、插件中心与 30 秒引导**：完成 Client Cordis v4、`window.__ZJ_BOOT__` 同步引导、`PLATFORM_MODULES` 平台单例表、纯插槽 App Shell、插件中心热启停与设置/引导页（Vite 构建 55ms，全门禁通过）。
- **`CARD-05` M1.1 双端热插拔样板插件与端到端门禁验收**：落地 `examples/vault-plugins/demo-echo` 与 `tests/m1-1-e2e.test.ts`，6 道确定性门禁与 16/16 测试全绿。
