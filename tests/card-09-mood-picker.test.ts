import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { MoodEntry } from '@zhaojian/shared/types'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { PLATFORM_MODULES } from '../apps/client/src/base/platform.ts'
import { ClientPluginLoader, type ClientPluginModule } from '../apps/client/src/loader/loader.ts'
import { PLATFORM_IMPORT_MAP } from '../apps/host/src/base/platform-bridge.ts'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'
import {
  exportMonthMoodsMarkdown,
  type MoodDeleteResult,
  type MoodListResult,
  type TodayMoodSummary,
} from '../plugins/capture.mood-picker/server/index.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILTIN_PLUGINS = path.join(ROOT, 'plugins')
const CLIENT_DIST = path.join(ROOT, 'apps', 'client', 'dist')

const apps: HostApp[] = []
const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (apps.length > 0) {
    const app = apps.pop()
    if (app) await app.dispose()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('CARD-09: capture.mood-picker 双端插件、留白月历与 Markdown 幂等导出', () => {
  it('支持 5 档心情记录、按月查询、单条删除、今日摘要与 mood/YYYY-MM.md 单向幂等导出', async () => {
    const vaultDir = makeTempDir('zj-card09-mood-')
    const app = await createHostApp({
      vaultDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    const pluginInfo = app.ctx.pluginManager
      .listPlugins()
      .find((p) => p.id === 'capture.mood-picker')
    expect(pluginInfo?.status).toBe('ACTIVE')
    expect(pluginInfo?.privacyLevel).toBe('LOCAL_ONLY')

    const loggedEvents: Array<{ id: string; level: number; recordedAt: number }> = []
    app.ctx.on('mood:logged', (payload) => {
      loggedEvents.push(payload)
    })

    const marchTs1 = new Date('2026-03-08T09:15:00').getTime()
    const marchTs2 = new Date('2026-03-18T21:30:00').getTime()
    const aprilTs = new Date('2026-04-02T14:00:00').getTime()

    const first = (await app.ctx.connection.invokeUnary('mood.record', {
      level: 1,
      tags: ['工作', '独处'],
      note: '今天有点疲惫，想早点休息',
      recordedAt: marchTs1,
    })) as MoodEntry
    expect(first.id).toBeTruthy()
    expect(first.level).toBe(1)
    expect(first.tags).toEqual(['工作', '独处'])
    expect(first.note).toBe('今天有点疲惫，想早点休息')

    const second = (await app.ctx.connection.invokeUnary('mood.record', {
      level: 5,
      tags: ['运动'],
      note: '夜跑后神清气爽',
      recordedAt: marchTs2,
    })) as MoodEntry
    expect(second.level).toBe(5)

    await app.ctx.connection.invokeUnary('mood.record', {
      level: 4,
      tags: ['天气'],
      recordedAt: aprilTs,
    })

    expect(loggedEvents).toHaveLength(3)
    expect(loggedEvents[0]?.id).toBe(first.id)

    // 按月查询仅返回目标月份记录且按时间升序
    const marchList = (await app.ctx.connection.invokeUnary('mood.list', {
      yearMonth: '2026-03',
    })) as MoodListResult
    expect(marchList.yearMonth).toBe('2026-03')
    expect(marchList.entries).toHaveLength(2)
    expect(marchList.entries[0]?.id).toBe(first.id)
    expect(marchList.entries[1]?.id).toBe(second.id)

    // 今日摘要供下游对话与今日一页插件消费
    const summary = (await app.ctx.connection.invokeUnary('mood.todaySummary', {
      date: '2026-03-08',
    })) as TodayMoodSummary
    expect(summary.count).toBe(1)
    expect(summary.latestLevel).toBe(1)
    expect(summary.hasLowMood).toBe(true)
    expect(summary.summaryText).toContain('😞 郁闷')

    // SQLite -> mood/YYYY-MM.md 单向幂等导出
    const marchMdPath = path.join(vaultDir, 'mood', '2026-03.md')
    expect(fs.existsSync(marchMdPath)).toBe(true)
    const content1 = fs.readFileSync(marchMdPath, 'utf8')
    expect(content1).toContain('# 心情记录 · 2026-03')
    expect(content1).toContain('2026-03-08 09:15')
    expect(content1).toContain('😞 郁闷 [工作 / 独处] — 今天有点疲惫，想早点休息')
    expect(content1).toContain('😄 开心 [运动] — 夜跑后神清气爽')

    // 重复导出完全幂等
    const exportedPath = exportMonthMoodsMarkdown(app.ctx.storage, '2026-03')
    expect(exportedPath).toBe(marchMdPath)
    expect(fs.readFileSync(marchMdPath, 'utf8')).toBe(content1)

    // 单条删除同步更新 SQLite 与 mood/2026-03.md
    const del1 = (await app.ctx.connection.invokeUnary('mood.delete', {
      id: first.id,
    })) as MoodDeleteResult
    expect(del1).toEqual({ id: first.id, deleted: true })

    const afterDelList = (await app.ctx.connection.invokeUnary('mood.list', {
      yearMonth: '2026-03',
    })) as MoodListResult
    expect(afterDelList.entries).toHaveLength(1)
    expect(afterDelList.entries[0]?.id).toBe(second.id)

    const contentAfterDel1 = fs.readFileSync(marchMdPath, 'utf8')
    expect(contentAfterDel1).not.toContain('今天有点疲惫')
    expect(contentAfterDel1).toContain('夜跑后神清气爽')

    // 删除该月最后一条后，Markdown 优雅呈现空态
    await app.ctx.connection.invokeUnary('mood.delete', { id: second.id })
    const contentEmpty = fs.readFileSync(marchMdPath, 'utf8')
    expect(contentEmpty).toContain('*本月暂无记录*')
  })

  it('前端 TSX 挂载首页卡片与 /mood 留白日历，热卸载后前后端零残留', async () => {
    const vaultDir = makeTempDir('zj-card09-hot-')
    const app = await createHostApp({
      vaultDir,
      dbPath: ':memory:',
      port: 0,
      builtinPluginsDir: BUILTIN_PLUGINS,
      clientDistDir: CLIENT_DIST,
      startHttp: true,
    })
    apps.push(app)

    const baseUrl = app.server?.url ?? ''
    const boot = app.getBootPayload(baseUrl)
    const moodInfo = boot.plugins.find((p) => p.id === 'capture.mood-picker')
    expect(moodInfo?.status).toBe('ACTIVE')
    expect(moodInfo?.clientEntryUrl).toBe('/static/plugins/capture.mood-picker/client/index.js')

    // 拉取服务端按需转译的 TSX ESM 产物，验证 React 单例保持 external
    const clientRes = await fetch(`${baseUrl}${moodInfo?.clientEntryUrl}`)
    expect(clientRes.status).toBe(200)
    const transpiledCode = await clientRes.text()
    expect(transpiledCode).toContain('@zhaojian/ui-primitives')
    expect(transpiledCode).toContain('react/jsx-runtime')
    expect(transpiledCode).not.toContain(
      '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE',
    )

    // 模拟浏览器 importmap 共享宿主单实例，执行前端插件 apply
    const g = globalThis as { __ZJ_PLATFORM__?: Record<string, unknown> }
    g.__ZJ_PLATFORM__ = { ...PLATFORM_MODULES }

    const runtimeDir = makeTempDir('zj-card09-runtime-')
    let rewrittenCode = transpiledCode
    for (const [specifier, urlPath] of Object.entries(PLATFORM_IMPORT_MAP)) {
      const shimRes = await fetch(`${baseUrl}${urlPath}`)
      const shimFile = path.join(runtimeDir, `${path.basename(urlPath, '.js')}.mjs`)
      fs.writeFileSync(shimFile, await shimRes.text())
      rewrittenCode = rewrittenCode.replaceAll(
        JSON.stringify(specifier),
        JSON.stringify(pathToFileURL(shimFile).href),
      )
    }

    const pluginBundleFile = path.join(runtimeDir, 'mood-picker-client.mjs')
    fs.writeFileSync(pluginBundleFile, rewrittenCode)
    const moodClientMod = (await import(pathToFileURL(pluginBundleFile).href)) as ClientPluginModule

    const loader = new ClientPluginLoader(boot)
    await loader.mountSystemPlugin('capture.mood-picker', (host) => {
      void moodClientMod.apply(host)
    })

    // 校验 3 类 UI 插槽均已正确注册
    const widgets = loader.slots.getList('home.widgets')
    const navItems = loader.slots.getList('sidebar.nav')
    const moodRoute = loader.slots.getKeyed('page.routes', '/mood')
    expect(widgets.some((w) => w.id === 'widget.mood-picker')).toBe(true)
    expect(navItems.some((n) => n.id === 'nav.mood' && n.route === '/mood')).toBe(true)
    expect(moodRoute?.title).toBe('心情日历')
    expect(loader.slots.countByPlugin('capture.mood-picker')).toBe(3)

    // 渲染首页卡片与 /mood 日历页（验证 React hooks 零冲突 + 无催促文案）
    const widgetComp = widgets.find((w) => w.id === 'widget.mood-picker')?.component
    expect(widgetComp).toBeDefined()
    if (widgetComp) {
      const widgetHtml = renderToStaticMarkup(React.createElement(widgetComp))
      expect(widgetHtml).toContain('一键记心情')
      expect(widgetHtml).toContain('郁闷')
      expect(widgetHtml).toContain('开心')
    }

    if (moodRoute) {
      const pageHtml = renderToStaticMarkup(React.createElement(moodRoute.component))
      expect(pageHtml).toContain('心情日历')
      expect(pageHtml).toContain('安静留白')
      expect(pageHtml).not.toContain('漏打卡')
      expect(pageHtml).not.toContain('未打卡')
    }

    // 热禁用 -> 前端插槽与后端 RPC 全部归零，零残留
    const disabled = await loader.togglePlugin('capture.mood-picker', false)
    expect(disabled.status).toBe('DISPOSED')
    expect(loader.slots.countByPlugin('capture.mood-picker')).toBe(0)
    expect(loader.slots.getList('home.widgets')).toHaveLength(0)
    expect(loader.slots.getList('sidebar.nav')).toHaveLength(0)
    expect(loader.slots.getKeyed('page.routes', '/mood')).toBeUndefined()
    expect(app.ctx.connection.hasRpc('mood.record')).toBe(false)
    expect(app.ctx.connection.hasRpc('mood.list')).toBe(false)
    expect(app.ctx.connection.hasRpc('mood.delete')).toBe(false)
    expect(app.ctx.connection.hasRpc('mood.todaySummary')).toBe(false)
  })
})
