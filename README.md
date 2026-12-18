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

## 项目状态与文档

当前已完成对齐 DeepSeek Harness 的架构定稿与三版本路线拆分，准备启动 V1 开发，核心文档如下：

- [产品需求文档（PRD V1.4）](docs/prd.md)
- [版本发展路线图（Roadmap V1.1）](docs/roadmap.md)
- [技术架构设计（Tech Design V3.0）](docs/tech_design.md)
