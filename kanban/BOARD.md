# 照见（zhaojian）任务看板

> 熔断红线：同一报错连续失败 **3 次** 或单卡超过 **8 轮**，立即停机将卡片移入 `Blocked` 并记录报错指纹交给人处理。

## Todo
- **`CARD-06` 目录架构对称重构与样板插件统一归并 `plugins/`** `[tier: medium | route: single | scope: apps/host,apps/client,plugins/demo.echo,examples,tests/m1-1-e2e.test.ts | depends: CARD-05]`：将后端 `apps/host/src/kernel/` 重命名为 `loader/`（保持 `base/storage.ts` 路径不动）；将前端 `apps/client/src/runtime/` 解耦拆分为 `base/`（`connection.ts` / `store.ts` / `platform.ts` / `context.ts`，消除 L1→L2 逆向依赖）与 `loader/`（`loader.ts`），并将 `builtin/` 重命名为 `system/`；移除顶层 `examples/`，将样板插件迁入统一目录 `plugins/demo.echo/`，同步更新引用路径并通过 `npm run build` + `make check`。
- **`CARD-07` `plugins/` 统一 TSX 转译链路与 `PLATFORM_MODULES` `importmap` 桥接** `[tier: high | route: single | scope: apps/client,apps/host,plugins/demo.echo,tsconfig.json,package.json | depends: CARD-06]`：在 `apps/client/index.html` 与构建链路落地 `PLATFORM_MODULES` 的 `<script type="importmap">` 共享单例桥接；支持直接在 `plugins/<id>/` 下用 `.ts`/`.tsx` 开发双端插件（纳入严格 `tsc` 与 `scripts/arch_lint.mjs` 静态守卫检查）并输出标准 ESM，将 `plugins/demo.echo/` 升级为标准 TS/TSX 参考样板完成双端热启停验证。
- **`CARD-08` M1.2 前置声明式资产与默认主题插件（`theme.serene-light`）** `[tier: medium | route: parallel | scope: plugins/theme.serene-light,plugins/skill.mind-ask/assets,plugins/wisdom.buddhism/assets | depends: CARD-07]`：定稿初识阶段 20~30 题 `questions.yaml` 题库与佛学智慧三档浓度（`gentle` / `insight` / `zen`）Prompt 模板；在 `plugins/theme.serene-light/` 落地温润静雅默认主题插件并补充双端挂载/卸载单测。
- **`CARD-09` 心情采集与留白日历插件（`capture.mood-picker`）** `[tier: medium | route: parallel | scope: plugins/capture.mood-picker | depends: CARD-07]`：在 `plugins/capture.mood-picker/` 实现 5 档表情心情一键点选、标签/备注、单条删除与纯 CSS Grid 留白心情日历（注册首页卡片与 `/mood` 路由）；接入 `ctx.storage`（SQLite → 月度 Markdown 单向幂等导出）与瀑布流上下文钩子，补充增删幂等与热卸载零残留单测。
- **`CARD-10` 随心记流式对话与随心问状态机插件（`capture.mind-chat` & `skill.mind-ask`）** `[tier: medium | route: single | scope: plugins/capture.mind-chat,plugins/skill.mind-ask | depends: CARD-08,CARD-09]`：在 `plugins/capture.mind-chat/` 实现 Stream RPC 流式对话界面（支持自由倾诉、快捷回复、跳过/结束与单条删除）；在 `plugins/skill.mind-ask/` 实现确定性 TS 提问状态机（硬控每日上限 5 问、跳过不重复、低落先关怀，声明 `optional: ['mood']` 验证关闭心情插件时无报错自动降级）。
- **`CARD-11` 佛学智慧映照与《今日一页》瀑布流汇总插件（`wisdom.buddhism` & `core.daily-page`）** `[tier: medium | route: single | scope: plugins/wisdom.buddhism,plugins/core.daily-page | depends: CARD-08,CARD-09,CARD-10]`：在 `plugins/wisdom.buddhism/` 通过 `ctx.waterfall`（`daily_page:assemble`）挂载三档浓度智慧映照；在 `plugins/core.daily-page/` 实现《今日一页》按需生成、缓存、手动重生成与按日回看（覆盖全天留白与仅点心情稀疏态，单向导出 `daily/YYYY-MM-DD.md`），完成 M1.2 全链路与弱依赖降级集成验收。

## In Progress
- *(空；`RAIL-01` 与 `RAIL-02` 已完成，下一阶段认领 `CARD-06` 及后续 M1.2 卡片)*

## Blocked
- *(暂无卡点)*

## Done
- **`RAIL-01` 移除本地冗余护栏与配置，切换统一 `rail` 薄 `Makefile` 与 CI**：已清理本地冗余门禁/熔断/钩子脚本与本地 `biome.json`，接入统一薄 `Makefile`、`rail init` 软链托管与等价 CI 流程，精简 `tests/guardrails.test.ts` 仅保留 `arch_lint` 测试。
- **`RAIL-02` 同步项目文档门禁引用并为 `BOARD.md` 补齐标准路由标签**：已清理过时门禁引用并为 `CARD-06`~`CARD-11` 补齐路由标签。
- **`CARD-01` 工程底座、TypeScript 严格规范与 6 道门禁初始化**：完成 `npm workspaces`、`tsconfig.base.json`、`biome.json`、`AGENTS.md`、`kanban/BOARD.md`、`.agents/hooks.json`、`scripts/` 6 道门禁与 4/4 护栏单测。
- **`CARD-02` 共享契约、5 类 UI 插槽与原子组件包**：完成 `@zhaojian/shared`（零依赖纯 TS 类型 + 3 边界 Zod）、`@zhaojian/ui-slots`（5 类强类型插槽 + 5/5 单测）与 `@zhaojian/ui-primitives`（温润原子组件 + CSS Token）。
- **`CARD-03` 后端宿主 `apps/host` 与 `zhaojian-base` 底座**：完成 Server Cordis v4、`cordis.patch.yml` 整块替换、`PluginManager` 故障隔离、原生 `node:http` RPC/Stream 连接层、`better-sqlite3` 原生 SQL → Markdown 单向投影、OpenAI/Ollama 兼容层与 `LOCAL_ONLY` 硬拦截（15/15 单测全绿）。
- **`CARD-04` 前端宿主 `apps/client`、插件中心与 30 秒引导**：完成 Client Cordis v4、`window.__ZJ_BOOT__` 同步引导、`PLATFORM_MODULES` 平台单例表、纯插槽 App Shell、插件中心热启停与设置/引导页（Vite 构建 55ms，全门禁通过）。
- **`CARD-05` M1.1 双端热插拔样板插件与端到端门禁验收**：落地 `examples/vault-plugins/demo-echo` 与 `tests/m1-1-e2e.test.ts`，6 道确定性门禁与 16/16 测试全绿。
