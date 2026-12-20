# 照见（zhaojian）中英文双语 README 更新计划（CARD-17）

## 目标描述
为 `zhaojian` 仓库建立同步于最新代码现状的中英文双语 README：默认中文 [README.md](../README.md) + 英文对等版 [README.en.md](../README.en.md)，顶部提供语言互跳，并同步刷新 `~/.zhaojian/{config,data,docs}` 双源存储模型、7 个已交付内置插件清单与最新项目进度。

## 明确边界（本次不做什么）
1. 不修改任何 TypeScript / TSX 源码或测试文件。
2. 不翻译 `docs/` 目录下的内部 PRD / Tech Design / Roadmap 文档。
3. 不引入额外文档站构建工具。

## 前置验收标准（AC）
1. `README.md` 与 `README.en.md` 顶部互跳链接准确有效。
2. 两份文档章节结构对等，目录、技术栈、插件与命令均与仓库真实代码 100% 一致，无旧 `vault/plugins` 或 `Tailwind` 残留。
3. `make check` 全量门禁保持 100% 通过。

## 看板卡片与里程碑检查点
- **`CARD-17` 更新中英文双语 README（默认中文 `README.md` + `README.en.md`）** `[tier: low | route: single | scope: README.md,README.en.md | depends: none]`
- **人工里程碑检查点**：人工预览 `README.md` 与 `README.en.md` 排版与英文措辞。
