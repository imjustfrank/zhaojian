# 照见（zhaojian）`docs/` 目录命名空间与插件隔离架构计划（CARD-16）

## 目标描述
按第一性原理（「常规归主干、特殊做隔离」+「按插件边界严格隔离」），将 `docs/` 顶层严格收敛为 `user/`（用户自有/外部原地映射，零侵入不拷贝）与 `plugins/<plugin-id>/`（各插件专属 Markdown 产出），并为 SQLite `documents` 索引补齐 `owner` 字段与插件专属文档安全 API，同时定稿架构文档中的 AI 记忆与成长对比闭环。

## 明确边界（本次不做什么）
1. 不实现具体业务插件 UI/业务逻辑（留给 `CARD-11` 及 V2）。
2. 不引入 `fs.watch` 后台监听。
3. 不修改 `config/` 与 `data/` 层路径结构。

## 前置验收标准（AC）
1. 默认启动后，`~/.zhaojian/docs/` 顶层仅存在 `user/` 与 `plugins/`。
2. 当用户将文档目录指向外部已有 Markdown 目录时，原目录原地映射为 `user/...`（不拷贝、不往外部目录写入 `plugins/`）。
3. 插件通过 `writePluginDocument(pluginId, ...)` 严格隔离在 `plugins/<plugin-id>/` 内；非法命名空间与路径穿越被硬拦截。
4. 全量门禁 `npm run format && npm run build && make check` 100% 通过。

## 看板卡片与里程碑检查点
- **`CARD-16` `docs/` 命名空间收敛（`user/` + `plugins/<plugin-id>/`）与 AI 记忆分层文档定稿** `[tier: medium | route: single | scope: packages/shared,apps/host,apps/client,tests,docs | depends: CARD-12]`
- **人工里程碑检查点**：完成后执行 `npm start` 验收 `docs/user` 与 `docs/plugins` 分层结构。
