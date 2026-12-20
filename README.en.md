<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <img src="./assets/readme/hero-en.svg" width="100%" alt="Zhaojian · Awareness & Serenity — Local-first, zero-pressure AI personal growth and life reflection app with 5-level mood picker, streaming Mind Chat, Daily Page, and 4 serene themes">
</p>

**Zhaojian** is a **Local-First** AI personal growth and life-reflection application. Built around awareness and process over rigid outcomes—no streaks, no overdue checklists—just drop in to tap your mood or chat briefly, with 100% of your data owned locally.

## Why It's Different

- **Zero-Pressure Daily Loop**: Log your state in one tap with the 5-level **Mood Picker**, or talk briefly in **Mind Chat** (backed by a deterministic **Mind Ask** state machine: 0–5 prompts/day, no repeated skips, gentle check-ins on low-mood days, and clean session endings). Generate a calm **Daily Page** on demand—even for completely blank or mood-only days.
- **3-Depth Wisdom Reflection & 4 Serene Themes**: External prompt templates for *Gentle*, *Insight*, and *Zen* perspectives (with graceful offline fallback when no LLM is configured), paired with 4 curated `--zj-*` CSS-token palettes (*Serene Light*, *Warm Sand*, *Mist Blue*, *Serene Dark*) switchable live in Settings.
- **Hybrid Storage & Non-Intrusive Data Sovereignty**: High-frequency structured logs (moods, chats, signals) use SQLite as the single source of truth; long-form notes and periodic reflections live as plain Markdown. Point your user docs directory directly at an existing local notes folder—indexed in place with zero copying and zero plugin clutter.
- **Isomorphic Dual-End Plugin Microkernel**: Runs **Cordis v4** across both Node.js and the browser with all 7 built-in modules under a single `plugins/` directory, supporting flicker-free hot enable/disable without restart, LIFO zero-residue teardown, and fault rollback isolation (`ERROR_ISOLATED`).

## Architecture & Data Flow

<p align="center">
  <img src="./assets/readme/architecture-en.svg" width="100%" alt="Zhaojian dual-end Cordis v4 microkernel and ~/.zhaojian/{config,data,docs} 3-layer local hybrid storage diagram">
</p>

- **Loopback-Only Security**: The local host binds strictly to `127.0.0.1` with `Host` / `Origin` checks and a per-session random token; `LOCAL_ONLY` plugins hard-block non-loopback model URLs.
- **Single Plugin Entry Point**: Every plugin lives under `plugins/<plugin-id>/`. Server modules run via `tsx`; client TSX modules are transpiled in memory with `esbuild` and share host React / Cordis / UI singletons through `<script type="importmap">`.
- **3-Layer Local Home (`~/.zhaojian/`)**:
  - `config/cordis.patch.yml`: Single runtime config (AI endpoint, preferences, user docs dir, plugin toggles & configs)
  - `data/zhaojian.db`: SQLite source of truth for structured logs + incremental Markdown metadata index (plus on-demand `data/plugins/<id>/`)
  - `docs/user/` & `docs/plugins/<id>/`: Clean separation between user-owned Markdown (supports in-place external folders) and plugin-owned archives

## Quick Start

> Requirements: Node.js `>= 22.0.0` (uses built-in `npm workspaces`, no global tools required).

```bash
# 1. Install dependencies
npm install

# 2. Build client and launch the local host (binds 127.0.0.1:3721 and opens browser)
npm run build && npm start

# Development mode (parallel host & Vite HMR)
npm run dev
```

Configure local Ollama (`http://127.0.0.1:11434/v1` by default) or any OpenAI-compatible endpoint in **Settings**. Even without a model configured, every core plugin provides a calm offline experience.

## Built-in Plugins

| Plugin ID | Name | Capabilities |
| :--- | :--- | :--- |
| `capture.mood-picker` | Mood Picker | 5-level 1-tap logging, tags & notes, single-item delete, calm monthly calendar & `mood.todaySummary` |
| `capture.mind-chat` | Mind Chat | Stream RPC typewriter chat, quick replies, skip/end session, single-message delete & home widget |
| `skill.mind-ask` | Mind Ask | Deterministic state machine (0–5 daily cap, no repeated skips, low-mood care priority, soft mood dependency) |
| `wisdom.buddhism` | Buddhist Wisdom | 3 external prompt templates (`gentle` / `insight` / `zen`) with graceful offline fallback |
| `core.daily-page` | Daily Page | On-demand generation, caching, regeneration, date history, sparse fallback & `docs/plugins/core.daily-page/` archiving |
| `theme.serene-light` | Serene Theme | 4 curated palettes (Serene Light / Warm Sand / Mist Blue / Serene Dark) with live Settings switcher |
| `demo.echo` | Echo Card | Minimal dual-end TS/TSX reference plugin for hot-mount and zero-residue teardown |

## Repository Structure & Quality Gates

<details>
<summary>Expand full repository tree (Monorepo + unified plugins/ entry)</summary>

```text
zhaojian/
├── packages/
│   ├── shared/              # Pure TS domain models, RPC contracts & boundary Zod schemas (0 runtime deps)
│   ├── ui-slots/            # 5-kind typed frontend UI slot registry (single / list / keyed / chain / hoc)
│   └── ui-primitives/       # Calm React primitive components & --zj-* CSS theme tokens
├── apps/
│   ├── host/                # Local Node.js daemon (storage / ai / connection / loader / platform-bridge)
│   └── client/              # Sandboxed browser host (slot-driven AppShell + Plugin Center + Settings)
├── plugins/                 # Single plugin entry point (strictly isolated, no cross-plugin imports)
├── assets/readme/           # Project-native pure SVG README visuals
├── scripts/arch_lint.mjs    # 0-token TypeScript AST architecture guard
├── tests/                   # E2E, concurrency, hybrid storage & plugin regression suites (Vitest)
├── docs/                    # PRD, Roadmap, Tech Design & directory analysis (in Chinese)
└── kanban/                  # Active milestone plan (PLAN.md) & task board (BOARD.md)
```

</details>

```bash
# Run all automated tests (Vitest)
npm test

# Run full deterministic quality gate (Biome lint/format + strict tsc + arch_lint + full test suite)
make check

# Run two-stage token-efficient code review
make review
```

## Status & Documentation

**V1 · M1.1 & M1.2** are complete: all 7 built-in plugins, hybrid storage with `docs/{user,plugins}` namespace isolation, and serialized hot-toggle stability (12 test suites, 31 passing tests).

*Note: Design documentation below is maintained in Chinese.*

- [PRD](docs/prd.md) · [Roadmap](docs/roadmap.md) · [Tech Design](docs/tech_design.md)
- [Directory Architecture](docs/directory_architecture_analysis.md) · [Repository Guardrails (AGENTS.md)](AGENTS.md) · [Task Board (BOARD.md)](kanban/BOARD.md)
