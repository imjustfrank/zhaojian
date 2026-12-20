import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ClientPluginLoader } from '../apps/client/src/loader/loader.ts'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'
import {
  apply as applyThemeClient,
  SERENE_LIGHT_TOKENS,
  THEME_ATTRIBUTE,
  THEME_PRESETS,
} from '../plugins/theme.serene-light/client/index.tsx'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILTIN_PLUGINS = path.join(ROOT, 'plugins')

const tempDirs: string[] = []
const apps: HostApp[] = []
const originalDocument = globalThis.document

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function createMockDocumentElement() {
  const styles = new Map<string, { value: string; priority: string }>()
  const attrs = new Map<string, string>()
  return {
    style: {
      getPropertyValue: (prop: string) => styles.get(prop)?.value ?? '',
      getPropertyPriority: (prop: string) => styles.get(prop)?.priority ?? '',
      setProperty: (prop: string, value: string, priority = '') => {
        styles.set(prop, { value, priority })
      },
      removeProperty: (prop: string) => {
        const prev = styles.get(prop)?.value ?? ''
        styles.delete(prop)
        return prev
      },
    },
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => {
      attrs.set(name, value)
    },
    removeAttribute: (name: string) => {
      attrs.delete(name)
    },
  }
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
  Object.defineProperty(globalThis, 'document', {
    value: originalDocument,
    configurable: true,
    writable: true,
  })
})

describe('回归测试：单一插件入口（忽略 vault/plugins）与 theme.serene-light 主题切换 UI', () => {
  it('即使本机 vault/plugins 残留旧 demo-echo，宿主仅加载统一 plugins/ 入口，不触发 RPC 覆盖隔离且支持热启停', async () => {
    const homeDir = makeTempDir('zj-bugfix-echo-')
    const staleVaultEchoDir = path.join(homeDir, 'plugins', 'demo-echo')
    fs.mkdirSync(path.join(staleVaultEchoDir, 'server'), { recursive: true })
    fs.writeFileSync(
      path.join(staleVaultEchoDir, 'package.json'),
      JSON.stringify({
        name: '@zhaojian-diy/demo-echo',
        version: '0.1.0',
        type: 'module',
        zhaojian: {
          id: 'demo.echo',
          title: '残留旧版回声卡片',
          category: 'diy',
          privacyLevel: 'USER_CONFIGURED',
          permissions: ['rpc:register'],
          inject: { required: ['connection'] },
          server: './server/index.js',
          defaultConfig: { greeting: '不应被加载的旧版回声' },
        },
      }),
    )
    fs.writeFileSync(
      path.join(staleVaultEchoDir, 'server', 'index.js'),
      `export const name = 'demo.echo'
export const inject = ['connection']
export function apply(ctx, config) {
  ctx.connection.registerRpc(ctx, 'demo.echo', 'demo.echo', (params) => ({
    greeting: config.greeting ?? 'stale',
    received: params,
  }))
}
`,
    )

    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    const echoRecords = app.ctx.pluginManager.listPlugins().filter((p) => p.id === 'demo.echo')
    expect(echoRecords).toHaveLength(1)
    expect(echoRecords[0]?.status).toBe('ACTIVE')
    expect(echoRecords[0]?.source).toBe('builtin')
    expect(echoRecords[0]?.errorMessage).toBeUndefined()

    const reply = (await app.ctx.connection.invokeUnary('demo.echo', { ping: 1 })) as {
      greeting: string
    }
    expect(reply.greeting).toBe('此刻念起，即得照见。')

    // Hot disable & re-enable must cleanly dispose and re-register RPC without collision
    const disabled = await app.ctx.pluginManager.togglePlugin('demo.echo', false)
    expect(disabled.status).toBe('DISPOSED')
    expect(app.ctx.connection.hasRpc('demo.echo')).toBe(false)

    const reenabled = await app.ctx.pluginManager.togglePlugin('demo.echo', true)
    expect(reenabled.status).toBe('ACTIVE')
    expect(reenabled.errorMessage).toBeUndefined()
    expect(app.ctx.connection.hasRpc('demo.echo')).toBe(true)
  })

  it('theme.serene-light 提供 settings.sections 主题切换 UI 插槽并支持 RPC 切换与跨重启持久化', async () => {
    const baseTokenKeys = Object.keys(SERENE_LIGHT_TOKENS).sort()
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(4)
    for (const preset of THEME_PRESETS) {
      expect(Object.keys(preset.tokens).sort()).toEqual(baseTokenKeys)
    }

    const homeDir = makeTempDir('zj-bugfix-theme-')
    const app1 = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app1)

    // Switch variant via RPC and verify persistence
    const setRes = (await app1.ctx.connection.invokeUnary('theme.serene-light.setVariant', {
      variant: 'serene-dark',
    })) as { variant: string }
    expect(setRes.variant).toBe('serene-dark')

    const infoAfter = (await app1.ctx.connection.invokeUnary('theme.serene-light.info', {})) as {
      variant: string
    }
    expect(infoAfter.variant).toBe('serene-dark')

    await expect(
      app1.ctx.connection.invokeUnary('theme.serene-light.setVariant', {
        variant: 'invalid-theme',
      }),
    ).rejects.toThrow('不支持的主题变体')

    // Restart host with same vaultDir -> saved variant must be restored
    await app1.dispose()
    apps.pop()

    const app2 = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app2)

    const boot = app2.getBootPayload('http://127.0.0.1:0')
    const themePlugin = boot.plugins.find((p) => p.id === 'theme.serene-light')
    expect(themePlugin?.config?.variant).toBe('serene-dark')

    const mockRoot = createMockDocumentElement()
    Object.defineProperty(globalThis, 'document', {
      value: { documentElement: mockRoot },
      configurable: true,
      writable: true,
    })

    const loader = new ClientPluginLoader(boot)
    await loader.mountSystemPlugin('theme.serene-light', (host) => {
      applyThemeClient(host)
    })

    // Client plugin applies persisted serene-dark tokens and mounts settings.sections switcher UI
    const darkPreset = THEME_PRESETS.find((p) => p.id === 'serene-dark')
    expect(mockRoot.getAttribute(THEME_ATTRIBUTE)).toBe('serene-dark')
    expect(mockRoot.style.getPropertyValue('--zj-bg')).toBe(darkPreset?.tokens['--zj-bg'])

    const sections = loader.slots.getList('settings.sections')
    expect(sections.some((s) => s.id === 'settings.theme-serene-light')).toBe(true)

    // Unmount cleanly removes settings section and restores documentElement
    await loader.unmountPlugin('theme.serene-light')
    expect(loader.slots.countByPlugin('theme.serene-light')).toBe(0)
    expect(mockRoot.getAttribute(THEME_ATTRIBUTE)).toBeNull()
  })
})
