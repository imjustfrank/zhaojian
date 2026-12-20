# 照见 · 觉察与解脱 —— 版本发展路线图（Roadmap V1.1）

> [!NOTE]
> **产品名称**：**照见**（副标题：**觉察与解脱**）
> **关联文档**：[产品需求文档（PRD V1.4）](prd.md) ｜ [技术架构设计（Tech Design V3.0）](tech_design.md)
> **架构定调**：全面对齐 **DeepSeek Harness（`dsh`）官方同构插件架构**——采用 **「前后端双端同构 Cordis v4 + 轻量 RPC/Stream 连接层 + 平台共享模块表与 UI 原子库 + 按 ID 整块替换式 Patch 配置」**，辅以 **`better-sqlite3` 原生参数化 SQL 的 TS 函数封装 → Markdown 单向投影**。从 V1 起立住纯粹的全插件生态骨架，同时遵循**第一性原理（可靠、简单、快速落地）**分三版推进。

---

## 一、总战略与第一性取舍

1. **为什么直接采用 DeepSeek Harness 官方同构插件模式？**
   - 「一切皆插件」是系统的运行时骨架，无法在单体代码上后期打补丁长出来。
   - 对齐 `dsh` 官方实践后，全系统从后端到前端只使用 **Cordis v4** 这一个组件与生命周期原语（跨模块 RAII 容器），**去掉了与 Cordis 冲突或重叠的 Fastify、Drizzle ORM、TanStack Query、Zustand、Framer Motion 与 Recharts**——架构更纯粹、第三方黑盒更少，从根源上消除了“运行期无法卸载路由”与“外部前端插件 React 多实例崩溃 / 样式丢失”两大隐患。
2. **如何保证简单、可靠、快速落地？**
   - **骨架一次立正，业务按真实数据周期分版上架**：
     - **V1（0 天数据即可验证）**：跑通双端 Cordis v4 生态底座 + 5 个 L0 核心插件 + 1 个外部 DIY 样板插件，以单命令本地 Web 形态极速交付；
     - **V2（需 1~2 周纵向数据积累）**：**内核零业务改动**，纯增心事回访、角色演化、周期报告及日记/行程等可选插件，并封装 **Tauri 2.0 桌面端**；
     - **V3（高系统权限与自生长生态）**：新增 L2 定期截屏无感观察插件、拖拽画布与 DSH 式 **AI Creator Mode（对话生成并热挂载插件）**。
   - **不排斥 Python 生态**：主体保持全栈 TypeScript 单运行时极简；未来 V3 若特定插件需要 Python 独有算法库，以标准 **Cordis 桥接插件（子进程或 MCP）** 按需接入，由 `ctx.effect` 自动销毁进程。

---

## 二、第一版（V1）：双端 Cordis 生态冷启动 + L0 极简日常闭环

> **核心定位：「骨架立住，镜子能照」**
> 面向种子用户（创作者本人）的**本地 Web 单命令一键启动版**。内核零业务逻辑，前后端功能全部以标准 Cordis 插件运行；同时验证“双端插件热启停零残留”与“每日 30 秒 ~ 3 分钟零压觉察闭环”。

### 2.1 功能范围

#### A. 双端 Cordis v4 微内核与 `zhaojian-base` 底座（对标 `dsh-base`）
* **前后端双端同构 Cordis v4**：
  * Server 端（Node.js）与 Client 端（Browser）各自运行 Cordis v4，统一由 `Fiber`（`PENDING ↔ ACTIVE ↔ DISPOSED`）托管依赖装配（`inject` 强/弱依赖自动降级）与 `ctx.effect(...)` LIFO 可逆副作用回滚；
  * Loader 内置**异常捕获与回滚隔离（Rollback Safety）**：坏插件语法或初始化报错仅隔离为 `ERROR_ISOLATED`，绝不拖垮宿主。
* **轻量本地通信层（`webServer & connection`）**：
  * 基于原生 `node:http` + 动态 `Map` 提供 **Unary RPC（普通调用）** 与 **Stream RPC（AI 流式输出与状态推送）**，随 `Fiber` 销毁 O(1) 热卸载；
  * 强制绑定 `127.0.0.1`，内置 `Host / Origin` 校验、随机连接令牌与首屏 `window.__ZJ_BOOT__` 同步注入（零握手闪烁）。
* **前端共享模块、原子组件与 5 类强类型插槽**：
  * `PLATFORM_MODULES`（通过 `<script type="importmap">` 暴露宿主唯一的 `react`、`react-dom`、`react/jsx-runtime`、`cordis`、`ui-slots`、`ui-primitives` 单例）；
  * `@zhaojian/ui-slots`：支持 `single`（独占）、`list`（有序列表）、`keyed`（路由/按键分发）、`chain`（职责链自选）、`hoc`（全局浮层如 `shell.overlay`）5 种组合语义；
  * `@zhaojian/ui-primitives`：温润静雅基础 React 原子组件 + 语义化主题变量；
  * 内置**插件中心**（权限/依赖查看与免重启热启停）及**极简设置页 + 可跳过 30 秒首次引导**（图形化模型配置与「测试连接」、可选称呼、默认智慧浓度、每日提问上限 0~5）。
* **极简透明的数据、配置与 AI 底座**：
  * **数据层**：`better-sqlite3` + 原生参数化 SQL 的 TS 函数封装 + `PRAGMA user_version`；采用**按数据性质分治的双源模型**：高频结构化交互（心情、对话、信号）以 `data/zhaojian.db` 为唯一真相源，长文/日记以用户 `docs/`（可原地指向本机已有 MD 文件夹，不拷贝）为唯一真相源、SQLite 仅存轻量索引；Zod 仅在外部不可信边界校验；
  * **配置层**：默认预设 Bundle + **按插件 `id` 整块替换 `config` 的 `~/.zhaojian/config/cordis.patch.yml`**（含 `disabled` 开关与 `docsDir`，零深合并黑盒）；
  * **AI 网关**：Node 22 原生 `fetch` + ~60 行透明 SSE 解析器实现**统一 OpenAI 兼容协议**（覆盖主流云端 API 与本机 Ollama / LM Studio），内建 `LOCAL_ONLY` 回环 URL 硬拦截；
  * **单命令一键启动**：`npm start` 单进程托管静态前端资源、自动选空闲端口并打开默认浏览器。

#### B. 首批官方核心插件与 DIY 验证样板
| 插件 ID | 职责与核心机制（双端 Cordis 插件） |
| :--- | :--- |
| `capture.mood-picker` | 5 档表情心情一键点选（可选标签/备注）+ 纯 CSS Grid 留白心情日历 + 单条删除；参与 `daily_page:assemble` 与 `mind_ask:build_context` 瀑布流 |
| `capture.mind-chat` | 随心记 Stream RPC 流式对话界面（支持自由倾诉、快捷回复选项、跳过/结束、单条删除） |
| `skill.mind-ask` | 随心问（初识阶段）：**确定性 TS 状态机**硬控每日上限 5 问、跳过不重复、郁闷先关心、结束态不追问；外置 `questions.yaml`（20~30 题显式前置交付物）；**弱依赖 `mood`**（关闭心情插件自动优雅降级） |
| `wisdom.buddhism` | 外置三档浓度 Prompt 模板（柔和白话 / 点睛映照 / 深入禅观），通过 `daily_page:assemble` 洋葱瀑布流挂载映照 |
| `core.daily-page` | 《今日一页》**按需触发生成 + 缓存 + 最小纠错/手动重生成** + 按日回看；覆盖全天留白与仅点心情的稀疏态；以自然事件要点呈现“今日发生了什么”（避免强造时间戳幻觉） |
| `theme.serene-light` | 温润静雅默认主题 Token 插件 |
| `demo.echo`（参考样板插件） | 统一置于 `plugins/demo.echo/` 的最小双端热插拔样板插件（后续新增或开发插件均直接在 `plugins/` 单一入口内扩展，支持免重启热启停与干净卸载） |

> [!IMPORTANT]
> **V1 明确边界（不做过度工程）**：
> 1. 暂不做 Tauri 2.0 桌面打包（留到 V2）；
> 2. 暂不做逐轮对话后的后台 LLM 信号提取与静默烦心事预标记（避免阻塞本地 Ollama 单队列及产生不可见“盲盒标签”；V1 以轻量规则直写 `LifeSignal`，在《今日一页》单次 LLM 汇总）；
> 3. 暂不做首页自由拖拽编排、L2 截屏观察、角色五维演化与 15/30 天周期报告。

### 2.2 V1 里程碑与验收标准（DoD）

| 里程碑 | 核心交付物 | 验收要点 |
| :--- | :--- | :--- |
| **M1.1 双端微内核与 `zhaojian-base`** | Server/Client 双端 Cordis v4 + RPC/Stream 连接层 + `PLATFORM_MODULES` / `ui-slots` / `ui-primitives` + 原生 SQL 封装与单向 Markdown 导出 + OpenAI 兼容网关 + `cordis.patch.yml` 加载器 + 插件中心与模型连接测试 | Vitest 自动化验证：① 插件双端热加载与禁用后 RPC、事件、UI 插槽 100% 零残留；② 故意抛错的坏插件被安全隔离为 `ERROR_ISOLATED` 不崩宿主 |
| **M1.2 首批核心插件闭环** | 先定稿 20~30 题 `questions.yaml` 与三档智慧 Prompt；上架 5 个核心业务插件与默认主题跑通 L0 全链路 | 关掉 `capture.mood-picker` 时随心问与今日一页无报错降级；Stream RPC 流式回复丝滑；5 问状态机准确；仅点心情也能产出真诚的轻版《今日一页》 |
| **M1.3 插件扩展验证与日用验收（V1 完成）** | `plugins/` 统一插件入口扩展与免重启热启停生效；`npm start` 单命令一键启动就绪 | 创作者连续 **7~14 天**真实日用：点心情 < 3 秒、轻聊 3 问 < 2 分钟、覆盖稀疏态与断更留白、本地 `data.db` 与每日 `.md` 档案清晰无损 |

---

## 三、第二版（V2）：官方插件矩阵扩张 + 桌面常驻 + 插件工具链

> **核心定位：「生态长丰满，住进日常」**
> 积累 1~2 周真实数据后，**双端微内核零业务改动，纯靠“新增插件 + 封装桌面壳”**，补齐跨周期心事回访与角色演化，并通过 Tauri 桌面端让非技术朋友双击即用。

### 3.1 功能范围

1. **纵向记忆与角色演化插件群**：
   * `memory.open-thread`（接入 `skill.mind-ask` 阶段二）：心事线索识别与温和回访；**7 条回访红线在 TS 调度层硬编码执行**；支持对 V1 历史记录一键回溯冷启动，并在界面中透明可查、可删、可设“不再提起”。
   * `core.character-profile`：“长出来”的虚拟角色档案面板（定性轮廓 + ~50 行原生 SVG 轻量五维图 + 透明推导依据，无倒扣，单条可删改）。
   * `insight.periodic-report`：15 / 30 / 60 天《阶段人物志 / 觉察报告》，汇总情绪规律与心事松动轨迹，标注数据覆盖度并适配稀疏数据。
2. **官方可选插件与预设 Bundle**：
   * 上架可选插件：`capture.daily-diary`（每日日记）、`capture.itinerary`（每日行程）、`capture.excerpts`（摘录备忘）、`capture.voice-input`（轻量语音转文字——优先浏览器/系统听写或 API，不捆绑百兆本地模型权重）、`core.timeline`（基于 SQLite 内置 FTS5 `trigram` 的中文全文检索时间轴）及主题插件（`theme.zen-dark` / `theme.light-rpg`）。
   * 上线引导期 **预设 Bundle 一键切换**（极简无压包 / 经典记录包）。
3. **Tauri 2.0 桌面端与插件脚手架**：
   * **Tauri 2.0 桌面客户端（优先 macOS）**：薄原生壳托管本地 Node Sidecar、系统托盘常驻、托盘快捷点心情、关闭窗口收回托盘、退出时干净回收进程。
   * **发布插件开发模板与 CLI**：提供一键构建外部双端插件（自动配置 `PLATFORM_MODULES` externals）与 Lv.1 零代码包校验工具。

### 3.2 V2 里程碑与预期

| 里程碑 | 核心交付物 | 预期结果 |
| :--- | :--- | :--- |
| **M2.1 记忆与画像插件群** | `memory.open-thread`、`core.character-profile`、`insight.periodic-report`（先在本地 Web 验证） | 验证“零改内核、纯增插件”扩展力；使用满 15 天产出首份有触动感的《阶段人物志》 |
| **M2.2 可选套件与插件 CLI** | 日记/行程/摘录/语音/FTS5 检索/暗色主题插件、预设 Bundle 与插件脚手架 | 同时满足极简与主动记录两类偏好；外部双端 React 插件可 10 分钟打包热挂载 |
| **M2.3 桌面端交付（V2 完成）** | macOS Tauri 2.0 安装包与系统托盘体验（跑顺后扩 Windows） | 彻底告别终端命令，成为日常顺手打开的温润桌面软件 |

---

## 四、第三版（V3）：L2 无感感知插件 + DSH 式 AI Creator Mode

> **核心定位：「自生长的个人生命生态，千人千面」**
> 叠加客观行为观察视角（「自认的我 vs 真实的我」），并落地 DeepSeek Harness 最具标志性的 **AI 创造模式（一句话生成并热挂载双端插件）**。

### 4.1 功能范围

1. **L2 本机无感观察插件（`capture.screen-observer`，默认关闭）**：
   * 依托 Tauri 原生能力低频截屏解读注意力节律与场景，补充时间轴与随心问上下文；
   * **绝对隐私硬隔离**：声明 `privacyLevel: "LOCAL_ONLY"`，AI 网关通过 `bail` 钩子强制锁死本机离线视觉模型（如 Ollama VLM），原图内存处理后即刻释放（`rawMediaBurned = true`），配敏感窗口黑名单、托盘一键暂停与透明推理日志；
   * **能耗控制护栏**：内置**锁屏/键鼠空闲跳过** + **pHash 画面变化检测**，画面无变化不触发推理；
   * **按需 Python 桥接**：若特定观察/分析扩展需要 Python 库，通过标准 Cordis 桥接插件拉起受控子进程或 MCP，由 `ctx.effect` 托管退出。
2. **DSH 式 AI 创造模式（Creator Mode）与自由画布**：
   * 用户可直接通过自然语言请求生成个人小工具或新映照流派（如基于 `shell.overlay` 浮层槽生成“呼吸冥想浮窗”或新增“阿德勒心理学流派”），AI 生成合规代码/配置并自动打包挂载进 `vault/plugins/` + `cordis.patch.yml`，免重启即刻生效；
   * 升级首页插槽画布支持自由拖拽排布与显隐定制。
3. **远期扩展插件插槽**：外部只读导入（日历 / 运动睡眠）、L3 摄像头神态感知（`LOCAL_ONLY` + 阅后即焚）、可选端到端加密同步插件。

### 4.2 V3 里程碑与预期

| 里程碑 | 核心交付物 | 预期结果 |
| :--- | :--- | :--- |
| **M3.1 L2 无感观察与隐私闭环** | `capture.screen-observer` + `LOCAL_ONLY` 硬拦截 + 空闲/pHash 控能耗 + 阅后即焚审计 | 开启后发热可控、隐私零外泄，温和呈现主客观对照素材 |
| **M3.2 自由画布与 AI Creator Mode** | 拖拽画布 + 自然语言生成/编译/权限确认/双端热挂载插件闭环 | 跑通 DeepSeek Harness 标志性的“对话即创造应用功能”体验 |
| **M3.3 开放生态成熟（V3 完成）** | 外部只读导入/同步扩展插件样板与共享目录规范 | 形成安全、轻盈、可自生长的本地生命觉察生态 |
