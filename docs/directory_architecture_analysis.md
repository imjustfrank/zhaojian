# 「照见」项目目录架构分析与最终定稿方案

> **文档目的**：站在熟悉 **C++ 系统 / 客户端开发**、初次接触 TypeScript Monorepo 与双端插件微内核的视角，结合 DeepSeek Harness（`dsh`）架构理念与真实源码依赖链，用大白话梳理目录设计原理，消除概念重名与层级倒挂，并给出最终定稿的工程目录架构。

---

## 一、核心架构的大白话解读（C++ 视角 3 分钟速通）

如果用传统“做网站（前端网页 + 云服务器）”的思路看「照见」，会觉得“微内核、插槽、Patch”很绕；但如果用 **C++ 本地桌面软件（如 VS Code，或 Qt 主程序 + 本地后台守护进程 + 动态库插件系统）** 的视角看，全盘逻辑非常直白：

1. **本机双进程模型（`apps/host` + `apps/client`）**：
   - **`apps/host` ≈ 本地后台守护进程（Daemon / ServiceHost）**：跑在 Node.js 中，严格仅监听 `127.0.0.1`（外网无法连接），独占本机文件读写、SQLite 数据库句柄（`~/.zhaojian/vault/data.db`）和 AI 请求网关，并通过随机令牌 `X-Zhaojian-Token` 防跨站访问。
   - **`apps/client` ≈ 沙箱 GUI 客户端进程**：跑在浏览器（V2 跑在 Tauri 桌面窗口 WebView）中，无权直连磁盘，一切数据读写都通过本机 RPC 交给 `host`。
2. **双端 `Cordis v4` 微内核 ≈ 跨模块的“智能指针 + RAII 析构栈”**：
   - C++ 动态库插件系统最怕 `dlopen` 加载后到处注册全局回调、定时器和菜单，结果 `dlclose` 热卸载时漏删指针导致野指针崩溃。
   - 前后端同构运行 `Cordis v4`，把每个插件包进独立的 `Fiber` 对象：一方面按需注入服务接口指针（`inject`，支持弱依赖 `optional` 缺失时自动优雅降级）；另一方面通过 `ctx.effect` 登记析构回调——用户在插件中心关闭插件时，前后端 `Fiber` 同步按 **LIFO（后进先出）** 自动把后端 RPC、事件监听与前端 UI 卡片 **100% 清零**。
3. **单向数据双轨制 ≈ “SQLite 唯一真相源 → Markdown 单向打印”**：
   - 所有增删改查 **100% 只走 `apps/host/src/base/storage.ts` 读写 SQLite**；每次写库后顺手把记录单向覆盖导出为 `~/.zhaojian/vault/` 下的可读 `.md` 文件。绝不做双向同步，彻底杜绝状态冲突。

---

## 二、目录设计关键问题与评审决策（为什么这么改？）

在评审 M1.1 初始骨架源码时，共识别并收口了 **6 项核心目录设计决策**：

### 1. 保留 `apps/host` + `apps/client` 与顶层 3 个 `packages/`（克制拆包）
- **为什么不叫 `frontend` / `backend`**：`host` / `client` 更贴合本机资源宿主与 GUI 客户端的职责边界，V2 增加 `apps/desktop/`（Tauri 2.0 桌面壳）时也能自然并列。
- **为什么 `packages/` 只留 3 个包（`shared` / `ui-slots` / `ui-primitives`）**：
  - 在 `npm workspaces` 中，`packages/` ≈ C++ 的**公共 `include/` + 基础 SDK 动态库**，宿主与插件在编译期必须显式 `import` 这些类型契约、插槽容器和基础 React 控件，因此必须独立成包。
  - 而后端的 `storage`、`ai` 服务是在运行期通过 Cordis 依赖注入从 `ctx.storage`、`ctx.ai` 获取实例（类似 C++ 运行期传入虚基类指针 `IStorage*`），插件无需编译期直接 `import` 后端实现类，因此留在 `apps/host/src/base/` 内部最清爽，避免了盲目照搬 `dsh` 拆出 50+ 个子包的构建负担。

### 2. 后端 `apps/host/src/kernel/` → 改名为 `loader/`（消除“双内核”重名）
- 底层的第三方库 `cordis` 已经是 **L0 微内核（Kernel）**；而原 `apps/host/src/kernel/` 里的 `loader.ts` 和 `patch.ts` 实际承担的是 **L2 插件扫描、故障隔离回滚与 `cordis.patch.yml` 配置整块替换**，改名为 **`loader/`** 名副其实。
- 同时保持 `apps/host/src/base/storage.ts` 原路径不变，与 `scripts/arch_lint.mjs` 中的 `ARCH-02` 静态守卫规则（仅允许该文件导入 `better-sqlite3`）无缝衔接。

### 3. 前端 `apps/client/src/runtime/` → 解耦拆分为 `base/` + `loader/`（消除 L1→L2 逆向依赖）
- 原前端没有 `base/` 目录，且原 `runtime/boot.ts` 中的 `ClientRuntime` 类同时混装了 **L1 状态与路由底座**（`currentRoute`、`preferences`、`useSyncExternalStore` 订阅仓库）和 **L2 插件挂载器**，导致 `runtime/context.ts` 反向依赖 `boot.ts`。
- **定稿拆法**：
  - **L1 `apps/client/src/base/`**：放 `connection.ts`（RPC 通信）、`store.ts`（路由/偏好/插件状态响应式仓库）、`platform.ts`（挂载 `window.__ZJ_PLATFORM__` 共享单例表）与 `context.ts`（仅依赖 L1 基础接口）；
  - **L2 `apps/client/src/loader/`**：只放纯粹的 `loader.ts`（解析 `window.__ZJ_BOOT__`、动态挂载与卸载前端插件 `Fiber`），严格单向依赖 `base/`，与后端 `host/src/{base,loader}` 形成 **1:1 镜像对称**。

### 4. 前端 `apps/client/src/builtin/` → 改名为 `system/`（消除“双内置插件”混淆）
- 「插件中心」与「模型设置 / 30 秒首次引导」在后端对应焊死在宿主根 `Fiber` 上的系统级 RPC，**绝不可被用户卸载**（否则一旦禁用插件中心就无法再开启任何插件，相当于**焊死在主板上的 BIOS 设置面板**）。
- 将其从 `builtin/` 改名为 **`system/`**，避免与根目录 `plugins/`（官方出厂预装、但随时可热禁用的业务功能插件，相当于插在主板插槽上的独立板卡）撞名。

### 5. 取消顶层 `examples/` 目录，所有插件统一归入根目录 `plugins/`
- **为什么去掉 `examples/`**：单独建一个 `examples/vault-plugins/demo-echo/` 会人为制造“插件到底放哪儿”的目录分叉。把最小参考样板插件直接放进 **`plugins/demo.echo/`** 后，全仓库所有插件（官方核心业务插件、参考样板插件、以及后续开发者新增或调试的自定义插件）**只认 `plugins/` 这一个统一目录**，遵循完全一致的垂直切分结构（`package.json` + 可选 `server/` + 可选 `client/` + 可选 `assets/`）。
- 用户或开发者想新增插件时，直接在 `plugins/<plugin-id>/` 下参照 `plugins/demo.echo/` 开发即可，全栈只保留 `plugins/` 这一个插件入口，避免与本机数据目录混杂。

### 6. 打通 `plugins/*` 的 `.ts/.tsx` 源码转译与 `PLATFORM_MODULES` `importmap` 桥接
- 浏览器原生 `import()` 只能执行编译后的标准 ESM `.js`，不能直接执行 `.tsx` 源码；同时静态架构守卫 `scripts/arch_lint.mjs` 专门针对 `.ts` / `.tsx` AST 检查跨插件导入（`ARCH-01`）、越权调库（`ARCH-02`）与私调 `fetch`（`ARCH-04`）。
- 因此 `plugins/*` 统一使用 TypeScript / TSX 编写源码（享受严格类型检查与 `arch_lint` 守卫），配合 `apps/client/index.html` 的 `PLATFORM_MODULES` `importmap` 共享单例桥接与统一轻量转译链路输出标准 ESM，兼顾开发体验与运行期零多实例冲突。

---

## 三、最终定稿目录结构与架构映射

### 1. 定稿工程目录树

```text
zhaojian/
├── packages/                          # [公共 SDK 层] 宿主与插件共同 import 的契约与基础库（≈ C++ 公共 include/ + 基础动态库）
│   ├── shared/                        #   纯 TS 领域模型、RPC 契约与 3 处外部边界 Zod Schema（types.ts 0 运行时依赖）
│   ├── ui-slots/                      #   前端 5 类强类型 UI 插槽内核（single / list / keyed / chain / hoc）
│   └── ui-primitives/                 #   统一温润视觉风格的 React 原子组件与 --zj-* CSS 主题变量
│
├── apps/                              # [可运行宿主层] 本地双端宿主进程与窗口外壳（≈ C++ 可执行程序源码）
│   ├── host/                          #   后端 Node.js 本地守护宿主（严格仅监听 127.0.0.1，独占磁盘/SQLite/AI）
│   │   ├── src/
│   │   │   ├── base/                  #     L1 后端底座：storage.ts(SQLite→MD) / ai.ts / connection.ts / web-server.ts
│   │   │   ├── loader/                #     L2 插件加载与配置层（原 kernel/）：loader.ts(扫描/隔离回滚) / patch.ts(整块替换)
│   │   │   ├── cordis.d.ts            #     Server Cordis 服务接口类型声明
│   │   │   ├── index.ts               #     Host 装配总入口（启动 L0 Cordis → 挂载 base → 注册系统 RPC → 启动 loader）
│   │   │   └── cli.ts                 #     命令行一键启动入口（npm start）
│   │   └── tests/                     #     Host 底座与故障隔离单元测试
│   │
│   ├── client/                        #   前端沙箱 GUI 宿主应用（运行于浏览器 / V2 WebView，无权直连磁盘）
│   │   ├── src/
│   │   │   ├── base/                  #     L1 前端底座（从原 runtime/ 解耦）：connection.ts / store.ts / platform.ts / context.ts
│   │   │   ├── loader/                #     L2 前端插件加载器（单向依赖 base/）：loader.ts（热启停前端插件 Fiber）
│   │   │   ├── system/                #     宿主焊死系统管理面板（原 builtin/，不可卸载）：plugin-center.tsx / settings-and-onboarding.tsx
│   │   │   ├── shell/                 #     L4 空白窗口骨架：AppShell.tsx（零业务代码，纯消费 ui-slots）
│   │   │   └── main.tsx               #     Client 启动总入口
│   │   └── index.html                 #     HTML 入口（配合宿主注入 window.__ZJ_BOOT__ 与 importmap 共享单例）
│   │
│   └── desktop/                       #   [V2 规划] L4 Tauri 2.0 桌面原生薄壳（托管 host Sidecar + 系统托盘）
│
├── plugins/                           # [L3 统一插件层] 所有官方插件、参考样板与新增扩展插件（垂直切分，严禁跨插件直接 import）
│   ├── demo.echo/                     #   最小双端热插拔参考样板插件（原 examples/vault-plugins/demo-echo 迁入）
│   ├── capture.mood-picker/           #   [M1.2] 5 档表情心情与留白心情日历
│   ├── capture.mind-chat/             #   [M1.2] 随心记流式对话界面
│   ├── skill.mind-ask/                #   [M1.2] 随心问确定性状态机（含 assets/questions.yaml）
│   ├── wisdom.buddhism/               #   [M1.2] 佛学智慧映照（含 assets/prompts/）
│   ├── core.daily-page/               #   [M1.2] 《今日一页》瀑布流汇总与稀疏态降级
│   └── theme.serene-light/            #   [M1.2] 温润静雅默认主题
│
├── scripts/                           # 照见专属 0-Token AST 架构守卫（arch_lint.mjs，由 rail check 自动执行）
├── Makefile                           # 统一薄入口（make check / make format / make review / make build）
├── tests/                             # 跨端集成验收（E2E）与工程护栏自测（Vitest）
├── docs/                              # 产品需求、路线图、技术架构与目录定稿文档
├── kanban/                            # 任务与熔断状态看板（BOARD.md）
└── package.json                       # npm workspaces 根配置与统一命令入口
```

*(注：运行期个人配置与数据不在仓库内，统一保存在本机 `~/.zhaojian/` 并按职责极简三分：`config/cordis.patch.yml` 存唯一配置；`data/zhaojian.db`（及按需 `data/plugins/<plugin-id>/`）存高频结构化真相源与 MD 元数据索引；`docs/` 顶层严格两分——`docs/user/` 存用户自有/外部原地映射的 Markdown（不拷贝、零侵入），`docs/plugins/<plugin-id>/` 按插件 ID 严格隔离各插件产出的 Markdown；所有插件代码统一归属仓库 `plugins/` 单一入口。)*

---

### 2. 五层架构与定稿目录对照表（C++ 视角速查）

| 架构层级 | 职能一句话 | 对应位置 | C++ 类比 |
| :--- | :--- | :--- | :--- |
| **L0 微内核** | 依赖注入调度 + 插件卸载时 LIFO 自动清理 | 第三方库 `cordis`（由 `host` 和 `client` 各自实例化） | 跨模块 RAII 容器 / 插件总线 |
| **L1 底座与 SDK** | 读库、调 AI、RPC 通信、路由状态仓、UI 插槽与基础控件 | `packages/*` + `apps/host/src/base/` + `apps/client/src/base/` | HAL 系统调用层 + 公共 SDK 头文件 + 基础控件库 |
| **L2 装配加载** | 扫描插件、应用 Patch 配置、运行期启停与异常隔离 | `apps/host/src/loader/` + `apps/client/src/loader/` + `cordis.patch.yml` | 插件 DLL 加载器 + 启动配置文件 |
| **L3 业务插件与系统页** | 所有可插拔产品功能 + 焊死不可卸载的系统控制面板 | `plugins/*`（可热插拔）+ `apps/client/src/system/`（系统设置与插件中心） | 业务功能动态库（`.so`/`.dll`）+ 主板内置 BIOS 面板 |
| **L4 宿主外壳** | 给用户交互的窗口载体 | `apps/client/src/shell/` + 浏览器（V2 为 `apps/desktop/`） | 平台窗口外壳（换壳不动核心） |

---

### 3. 重构落地的工程验收要点

1. **保持 `apps/host/src/base/storage.ts` 路径不动**：确保 `ARCH-02` 静态守卫持续锁定唯一 SQLite 读写入口。
2. **仅更新测试相对导入路径、严禁删减既有断言**：在更新 `apps/host/tests/host-base.test.ts` 与 `tests/m1-1-e2e.test.ts`（将样板路径指向 `plugins/demo.echo`）时，保持全部用例与 `expect()` 断言完整，严格通过 `make check`（`rail check` 内置防改测试守卫）校验。
3. **先 `npm run build` 再跑 `make check`**：由于 `tests/m1-1-e2e.test.ts` 直接读取 `apps/client/dist` 验证首屏 `window.__ZJ_BOOT__` 注入，凡修改 `apps/client/src/` 后必须先执行 `npm run build` 刷新构建产物，再跑全量确定性门禁验收。
