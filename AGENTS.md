# 照见（zhaojian）项目总入口（AGENTS.md）

> **项目目的**：本地优先（Local-First）AI 个人成长与生命记录应用。采用对齐 DeepSeek Harness 的**全栈 TypeScript + 双端 Cordis v4** 完全插件架构，SQLite 为唯一真相源单向投影本地 Markdown Vault。

## 1. 目录结构与功能路由表（按需直达，严禁盲扫全库）

| 路径 | 负责功能 | 修改前按需查阅 |
| :--- | :--- | :--- |
| `docs/prd.md` & `docs/roadmap.md` & `docs/tech_design.md` | 产品需求、V1~V3 里程碑与双端 Cordis 五层架构设计 | 动手前确认版本边界与契约 |
| `packages/shared/` | 纯 TS 领域模型、RPC 契约与 3 处外部边界 Zod Schema | 禁止引入非边界第三方运行时依赖 |
| `packages/ui-slots/` & `packages/ui-primitives/` | 5 类强类型 UI 插槽内核与温润基础 React 原子组件 | 插件 UI 必须通过插槽与原子组件拼装 |
| `apps/host/` | 后端 Node 宿主：Server Cordis + `base/` 底座（RPC/SQLite/AI）+ `loader/` 加载器 | 数据库读写统一走 `storage` 底座服务 |
| `apps/client/` | 前端 Web 宿主：Client Cordis + `base/` + `loader/` + `system/` 系统面板 + `shell/` | 零硬编码业务，纯由 `ui-slots` 渲染 |
| `plugins/` | 统一插件目录（官方业务插件、`demo.echo` 样板与新增扩展插件，双端同构） | 严禁插件间直接跨目录 `import` |
| `scripts/arch_lint.mjs` & `Makefile` | 照见专属 AST 架构守卫 + 统一 `rail` 薄入口（`make check` / `make review`） | 架构红线已下沉为 0-Token 静态守卫 |
| `kanban/PLAN.md` & `kanban/BOARD.md` | 当前阶段设计计划（覆盖更新）与任务看板（Todo / In Progress / Blocked / Done） | 开工前先看计划，交付同步更新 |

## 2. 安全与协作红线（[SAFETY-LOCK] 消融测试不可删除）
- **严禁私自删改既有测试断言或加 `.skip`/`.only`**：只能新增测试，修改旧测试须人工授权（由 `rail check` 内置测试防篡改守卫强制拦截）。
- **死循环熔断**：同一报错连续 **3 次** 未解决，立即停机将报错写入 `kanban/BOARD.md` 的 `Blocked` 列交给人处理。
- **隐私与数据安全**：`LOCAL_ONLY` 插件严禁访问非回环外网地址；严禁删库、强推分支或硬重置。

## 3. 验收与常用命令
- 统一确定性门禁验收：`make check`（等价 `rail check`）｜ 两段式评审：`make review`
- 一键启动本地服务：`npm start` ｜ 单独跑测试：`npm test`
