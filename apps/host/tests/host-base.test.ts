import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createHostApp, type HostApp } from '../src/index.ts'
import type { DiscoveredPlugin } from '../src/loader/loader.ts'
import { resolvePluginPatches } from '../src/loader/patch.ts'

const activeApps: HostApp[] = []
const tempDirs: string[] = []

function makeTempVault(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zj-host-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (activeApps.length > 0) {
    const app = activeApps.pop()
    if (app) await app.dispose()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('apps/host Server Cordis v4 与 zhaojian-base 底座', () => {
  it('插件热启用与热禁用触发 O(1) LIFO 零残留回滚（RPC 与事件完全清零）', async () => {
    const vaultDir = makeTempVault()
    let eventCount = 0

    const samplePlugin: DiscoveredPlugin = {
      source: 'builtin',
      rootDir: vaultDir,
      manifest: {
        id: 'test.echo',
        title: 'Echo 测试插件',
        version: '0.1.0',
        category: 'diy',
        privacyLevel: 'USER_CONFIGURED',
        permissions: [],
        inject: { required: ['connection'] },
      },
      serverModule: {
        apply(ctx) {
          ctx.connection.registerRpc(ctx, 'test.echo', 'test.ping', (params) => ({
            pong: params,
          }))
          ctx.on('signal:created', () => {
            eventCount += 1
          })
        },
      },
    }

    const app = await createHostApp({
      vaultDir,
      dbPath: ':memory:',
      startHttp: false,
      inMemoryPlugins: [samplePlugin],
    })
    activeApps.push(app)

    expect(app.ctx.connection.hasRpc('test.ping')).toBe(true)
    const res = await app.ctx.connection.invokeUnary('test.ping', { hello: 'world' })
    expect(res).toEqual({ pong: { hello: 'world' } })

    await app.ctx.parallel('signal:created', { id: 's1', sourcePluginId: 'test.echo' })
    expect(eventCount).toBe(1)

    // Hot disable -> RPC & event listener must be cleanly removed
    const disabled = await app.ctx.pluginManager.togglePlugin('test.echo', false)
    expect(disabled.status).toBe('DISPOSED')
    expect(app.ctx.connection.hasRpc('test.ping')).toBe(false)

    await app.ctx.parallel('signal:created', { id: 's2', sourcePluginId: 'test.echo' })
    expect(eventCount).toBe(1)

    // Hot re-enable -> works again cleanly
    const reenabled = await app.ctx.pluginManager.togglePlugin('test.echo', true)
    expect(reenabled.status).toBe('ACTIVE')
    expect(app.ctx.connection.hasRpc('test.ping')).toBe(true)
  })

  it('故障隔离（Rollback Safety）：初始化抛错的坏插件被标为 ERROR_ISOLATED 且不拖垮宿主', async () => {
    const vaultDir = makeTempVault()
    const badPlugin: DiscoveredPlugin = {
      source: 'vault',
      rootDir: vaultDir,
      manifest: {
        id: 'test.broken',
        title: '故意故障插件',
        version: '0.1.0',
        category: 'diy',
        privacyLevel: 'USER_CONFIGURED',
        permissions: [],
      },
      serverModule: {
        apply(ctx) {
          ctx.connection.registerRpc(ctx, 'test.broken', 'broken.rpc', () => 'never')
          throw new Error('模拟插件初始化崩溃')
        },
      },
    }

    const app = await createHostApp({
      vaultDir,
      dbPath: ':memory:',
      startHttp: false,
      inMemoryPlugins: [badPlugin],
    })
    activeApps.push(app)

    const info = app.ctx.pluginManager.listPlugins().find((p) => p.id === 'test.broken')
    expect(info?.status).toBe('ERROR_ISOLATED')
    expect(info?.errorMessage).toContain('模拟插件初始化崩溃')
    // Partially registered RPC before throw must be rolled back
    expect(app.ctx.connection.hasRpc('broken.rpc')).toBe(false)
    // Core system RPCs remain unaffected
    expect(app.ctx.connection.hasRpc('plugins.list')).toBe(true)
  })

  it('cordis.patch.yml 按插件 ID 整块替换 config（无深合并黑盒）', () => {
    const defaults = new Map<string, Record<string, unknown>>([
      ['wisdom.buddhism', { density: 'insight', extraDefault: true }],
    ])
    const resolved = resolvePluginPatches(defaults, {
      patches: [
        { id: 'wisdom.buddhism', config: { density: 'zen' } },
        { insert: { id: 'wisdom.stoicism', path: './plugins/stoicism', config: { tone: 'warm' } } },
      ],
    })

    // Whole-entry replacement: extraDefault is NOT preserved
    expect(resolved.get('wisdom.buddhism')?.config).toEqual({ density: 'zen' })
    expect(resolved.get('wisdom.stoicism')?.insertPath).toBe('./plugins/stoicism')
  })

  it('StorageService 保证 SQLite 唯一真相源 → Markdown Vault 单向幂等投影', async () => {
    const vaultDir = makeTempVault()
    const app = await createHostApp({ vaultDir, dbPath: ':memory:', startHttp: false })
    activeApps.push(app)

    const ts = new Date('2026-12-18T10:30:00').getTime()
    app.ctx.storage.insertMood({
      id: 'm1',
      recordedAt: ts,
      level: 4,
      tags: ['工作'],
      note: '上午很专注',
    })

    const moodMdPath = path.join(vaultDir, 'moods', '2026-12.md')
    expect(fs.existsSync(moodMdPath)).toBe(true)
    expect(fs.readFileSync(moodMdPath, 'utf8')).toContain('上午很专注')

    // Deleting from SQLite re-projects Markdown cleanly
    expect(app.ctx.storage.deleteMood('m1')).toBe(true)
    expect(fs.readFileSync(moodMdPath, 'utf8')).toContain('本月暂无记录')

    app.ctx.storage.saveDailyPage({
      date: '2026-12-18',
      moodFlow: [],
      highlights: ['完成了 M1.1 底座'],
      reflection: '步步踏实，不急不躁。',
      wisdomMapping: '应无所住而生其心。',
      mirrorReply: '今天走得很稳。',
      generatedAt: ts,
    })

    const dailyMdPath = path.join(vaultDir, 'daily', '2026-12-18.md')
    expect(fs.readFileSync(dailyMdPath, 'utf8')).toContain('应无所住而生其心')
  })

  it('AiService 对 LOCAL_ONLY 插件强制拦截非回环外网 URL', async () => {
    const vaultDir = makeTempVault()
    const app = await createHostApp({ vaultDir, dbPath: ':memory:', startHttp: false })
    activeApps.push(app)

    app.ctx.ai.updateConfig({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
    })

    expect(() =>
      app.ctx.ai.assertPrivacyBoundary({
        callerPluginId: 'capture.screen-observer',
        privacyLevel: 'LOCAL_ONLY',
      }),
    ).toThrow('LOCAL_ONLY')

    // Loopback URL passes privacy boundary check
    app.ctx.ai.updateConfig({
      baseUrl: 'http://127.0.0.1:11434/v1',
      apiKey: '',
      model: 'qwen2.5:14b',
    })
    expect(() =>
      app.ctx.ai.assertPrivacyBoundary({
        callerPluginId: 'capture.screen-observer',
        privacyLevel: 'LOCAL_ONLY',
      }),
    ).not.toThrow()
  })

  it('webServer 仅绑定 127.0.0.1 并校验会话令牌与 RPC 通道', async () => {
    const vaultDir = makeTempVault()
    const app = await createHostApp({ vaultDir, dbPath: ':memory:', port: 0, startHttp: true })
    activeApps.push(app)

    const baseUrl = app.server?.url ?? ''
    expect(baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)

    const unauth = await fetch(`${baseUrl}/api/rpc/plugins.list`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect(unauth.status).toBe(401)

    const authed = await fetch(`${baseUrl}/api/rpc/plugins.list`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Zhaojian-Token': app.token,
      },
      body: '{}',
    })
    expect(authed.status).toBe(200)
    const body = (await authed.json()) as { ok: boolean; data: unknown[] }
    expect(body.ok).toBe(true)
    expect(Array.isArray(body.data)).toBe(true)
  })
})
