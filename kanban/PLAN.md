# 插件中心热启停稳定性与零抖动修复方案（CARD-15）

## 目标描述
彻底解决插件中心快速点击「热启用 / 热禁用」时的界面上下跳动误点与前后端异步并发竞态问题，按第一性原理做减法：删除顶部成功提示横幅、采用整页单锁 + 同步闸门防重入、前后端各加 1 条全局单行道彻底杜绝竞态与 `config/cordis.patch.yml` 并发写覆盖。

## 明确边界（本次不做什么）
1. 不引入悬浮 Toast 组件库或动画框架。
2. 不维护复杂的按插件 ID 锁表（`Map<id, Mutex>`）。
3. 不做乐观更新 + 失败回滚状态机。

## 前置验收标准（AC）
1. 快速连点同一按钮或交替点击多张卡片：卡片纵向位置 0 像素跳动，按钮横向宽度 0 像素抖动。
2. 任意开关切换期间整页开关短暂置灰防重入，切换完毕立刻恢复。
3. 并发压测（同插件交替切换 + 跨插件同时切换）下，前后端状态、RPC 注册表、UI 插槽与 `config/cordis.patch.yml` 100% 一致，无 `ERROR_ISOLATED`。
4. 全量门禁 `npm run format && npm run build && make check` 100% 通过。

## 看板卡片与里程碑检查点
- **`CARD-15` 插件中心零抖动 UI 与双端热启停单行道串行锁** `[tier: low | route: single | scope: apps/host/src/loader/loader.ts,apps/client/src/loader/loader.ts,apps/client/src/system/plugin-center.tsx,tests | depends: none]`
- **人工里程碑检查点**：完成后启动 `npm start` 在插件中心快速连点测试体感。
