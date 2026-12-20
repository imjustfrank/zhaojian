import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ClientPluginLoader } from '../apps/client/src/loader/loader.ts'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'
import { readPatchFile } from '../apps/host/src/loader/patch.ts'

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

describe('CARD-15: 双端热启停单行道串行锁与高频并发稳定性', () => {
  it('后端对同插件高频交替并发与跨插件并发启停严格串行，零 ERROR_ISOLATED 且配置一致', async () => {
    const homeDir = makeTempDir('zj-card15-host-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    // Fire rapid interleaved toggles for demo.echo + theme.serene-light concurrently
    const results = await Promise.all([
      app.ctx.pluginManager.togglePlugin('demo.echo', false),
      app.ctx.pluginManager.togglePlugin('theme.serene-light', false),
      app.ctx.pluginManager.togglePlugin('demo.echo', true),
      app.ctx.pluginManager.togglePlugin('demo.echo', false),
      app.ctx.pluginManager.togglePlugin('theme.serene-light', true),
      app.ctx.pluginManager.togglePlugin('demo.echo', true),
    ])

    for (const r of results) {
      expect(r.status).not.toBe('ERROR_ISOLATED')
      expect(r.errorMessage).toBeUndefined()
    }

    // Final states match the last call in the serial queue
    const echo = app.ctx.pluginManager.listPlugins().find((p) => p.id === 'demo.echo')
    const theme = app.ctx.pluginManager.listPlugins().find((p) => p.id === 'theme.serene-light')
    expect(echo?.status).toBe('ACTIVE')
    expect(echo?.enabled).toBe(true)
    expect(theme?.status).toBe('ACTIVE')
    expect(theme?.enabled).toBe(true)
    expect(app.ctx.connection.hasRpc('demo.echo')).toBe(true)
    expect(app.ctx.connection.hasRpc('theme.serene-light.info')).toBe(true)

    // Verify cordis.patch.yml matches final state cleanly
    const patch = readPatchFile(app.configDir)
    expect(patch.patches.find((p) => p.id === 'demo.echo')?.disabled).toBe(false)
    expect(patch.patches.find((p) => p.id === 'theme.serene-light')?.disabled).toBe(false)
  })

  it('前端 ClientPluginLoader 并发启停严格串行，最终停用后无幽灵 Fiber 或插槽残留', async () => {
    const homeDir = makeTempDir('zj-card15-client-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      port: 0,
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: true,
    })
    apps.push(app)

    const boot = app.getBootPayload(app.server?.url ?? '')
    const loader = new ClientPluginLoader(boot)

    // Simulate a mounted frontend plugin slot
    await loader.mountSystemPlugin('demo.echo', (host) => {
      host.ctx.effect(() =>
        host.slots.registerList('home.widgets', 'demo.echo', {
          id: 'widget.demo-echo-test',
          title: 'Echo',
          component: () => null,
        }),
      )
    })
    expect(loader.slots.countByPlugin('demo.echo')).toBe(1)

    // Concurrently fire disable -> enable -> disable (ending in disabled)
    const [r1, r2, r3] = await Promise.all([
      loader.togglePlugin('demo.echo', false),
      loader.togglePlugin('demo.echo', true),
      loader.togglePlugin('demo.echo', false),
    ])

    expect(r1.status).toBe('DISPOSED')
    expect(r2.status).toBe('ACTIVE')
    expect(r3.status).toBe('DISPOSED')
    expect(loader.slots.countByPlugin('demo.echo')).toBe(0)
    expect(app.ctx.connection.hasRpc('demo.echo')).toBe(false)

    const stored = loader.store.listPlugins().find((p) => p.id === 'demo.echo')
    expect(stored?.enabled).toBe(false)
    expect(stored?.status).toBe('DISPOSED')
  })
})
