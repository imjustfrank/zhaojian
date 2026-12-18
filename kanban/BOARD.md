# 照见（zhaojian）任务看板

> 熔断红线：同一报错连续失败 **3 次** 或单卡超过 **8 轮**，立即停机将卡片移入 `Blocked` 并记录报错指纹交给人处理。

## Todo
- *(M1.1 全部卡片已进入执行/完成态；下一步进入 M1.2 上架 5 个 L0 核心插件与 `questions.yaml`)*

## In Progress
- *(空；M1.1 已全部完成，下一阶段认领 M1.2 卡片)*

## Blocked
- *(暂无卡点)*

## Done
- **`CARD-01` 工程底座、TypeScript 严格规范与 6 道门禁初始化**：完成 `npm workspaces`、`tsconfig.base.json`、`biome.json`、`AGENTS.md`、`kanban/BOARD.md`、`.agents/hooks.json`、`scripts/` 6 道门禁与 4/4 护栏单测。
- **`CARD-02` 共享契约、5 类 UI 插槽与原子组件包**：完成 `@zhaojian/shared`（零依赖纯 TS 类型 + 3 边界 Zod）、`@zhaojian/ui-slots`（5 类强类型插槽 + 5/5 单测）与 `@zhaojian/ui-primitives`（温润原子组件 + CSS Token）。
- **`CARD-03` 后端宿主 `apps/host` 与 `zhaojian-base` 底座**：完成 Server Cordis v4、`cordis.patch.yml` 整块替换、`PluginManager` 故障隔离、原生 `node:http` RPC/Stream 连接层、`better-sqlite3` 原生 SQL → Markdown 单向投影、OpenAI/Ollama 兼容层与 `LOCAL_ONLY` 硬拦截（15/15 单测全绿）。
- **`CARD-04` 前端宿主 `apps/client`、插件中心与 30 秒引导**：完成 Client Cordis v4、`window.__ZJ_BOOT__` 同步引导、`PLATFORM_MODULES` 平台单例表、纯插槽 App Shell、插件中心热启停与设置/引导页（Vite 构建 55ms，全门禁通过）。
- **`CARD-05` M1.1 双端热插拔样板插件与端到端门禁验收**：落地 `examples/vault-plugins/demo-echo` 与 `tests/m1-1-e2e.test.ts`，6 道确定性门禁与 16/16 测试全绿。
