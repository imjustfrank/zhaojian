import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'
import type { DailyPageResponse } from '../plugins/core.daily-page/server/index.ts'
import type { WisdomReflectResult } from '../plugins/wisdom.buddhism/server/index.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILTIN_PLUGINS = path.join(ROOT, 'plugins')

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

describe('CARD-11: wisdom.buddhism 三档智慧映照与 core.daily-page 《今日一页》闭环', () => {
  it('支持全天留白与有记录态生成、缓存与手动重生成、归档至 docs/plugins/core.daily-page/ 与按日回看', async () => {
    const homeDir = makeTempDir('zj-card11-daily-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    // 1. Blank day graceful generation
    const blankDate = '2026-12-19'
    const blankRes = (await app.ctx.connection.invokeUnary('dailyPage.generate', {
      date: blankDate,
    })) as DailyPageResponse
    expect(blankRes.page).not.toBeNull()
    expect(blankRes.page?.reflection).toContain('留白')
    expect(blankRes.page?.wisdomMapping).toBeTruthy()
    expect(blankRes.docRelPath).toBe(`plugins/core.daily-page/${blankDate}.md`)
    expect(
      fs.existsSync(path.join(homeDir, 'docs', 'plugins', 'core.daily-page', `${blankDate}.md`)),
    ).toBe(true)

    // 2. Full day with mood + chat
    const activeDate = '2026-12-20'
    await app.ctx.connection.invokeUnary('mood.record', {
      level: 4,
      tags: ['专注'],
      note: '完成了今日一页插件',
      recordedAt: new Date(`${activeDate}T15:00:00`).getTime(),
    })
    for await (const _chunk of app.ctx.connection.invokeStream('chat.send', {
      date: activeDate,
      content: '今天把架构收敛得很干净，心里很踏实。',
    })) {
      // consume stream
    }

    const gen1 = (await app.ctx.connection.invokeUnary('dailyPage.generate', {
      date: activeDate,
    })) as DailyPageResponse
    expect(gen1.page?.moodFlow).toHaveLength(1)
    expect(gen1.page?.highlights.some((h) => h.includes('架构收敛'))).toBe(true)
    expect(gen1.page?.wisdomMapping).toBeTruthy()

    // Cached retrieval returns identical generatedAt
    const cached = (await app.ctx.connection.invokeUnary('dailyPage.generate', {
      date: activeDate,
      force: false,
    })) as DailyPageResponse
    expect(cached.page?.generatedAt).toBe(gen1.page?.generatedAt)

    // listDates returns both archived dates in descending order
    const dates = (await app.ctx.connection.invokeUnary('dailyPage.listDates', {})) as string[]
    expect(dates).toEqual([activeDate, blankDate])

    // Three wisdom densities all respond cleanly
    for (const density of ['gentle', 'insight', 'zen'] as const) {
      const w = (await app.ctx.connection.invokeUnary('wisdom.reflect', {
        date: activeDate,
        density,
        moodSummary: '不错',
      })) as WisdomReflectResult
      expect(w.density).toBe(density)
      expect(w.text.length).toBeGreaterThan(10)
    }
  })

  it('热关闭 wisdom.buddhism 与 capture.mood-picker 后，《今日一页》仍可无报错优雅降级', async () => {
    const homeDir = makeTempDir('zj-card11-degrade-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    await app.ctx.pluginManager.togglePlugin('wisdom.buddhism', false)
    await app.ctx.pluginManager.togglePlugin('capture.mood-picker', false)
    expect(app.ctx.connection.hasRpc('wisdom.reflect')).toBe(false)

    const date = '2026-12-20'
    const res = (await app.ctx.connection.invokeUnary('dailyPage.generate', {
      date,
      force: true,
    })) as DailyPageResponse
    expect(res.page).not.toBeNull()
    expect(res.page?.wisdomMapping).toBeUndefined()
    expect(res.page?.mirrorReply.length).toBeGreaterThan(0)
  })
})
