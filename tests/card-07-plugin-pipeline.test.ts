import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as UIPrimitives from '@zhaojian/ui-primitives'
import * as UISlots from '@zhaojian/ui-slots'
import * as Cordis from 'cordis'
import * as React from 'react'
import * as ReactDOM from 'react-dom'
import * as ReactDOMClient from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import * as ReactJsxRuntime from 'react/jsx-runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { PLATFORM_MODULES } from '../apps/client/src/base/platform.ts'
import { ClientPluginLoader, type ClientPluginModule } from '../apps/client/src/loader/loader.ts'
import { PLATFORM_IMPORT_MAP } from '../apps/host/src/base/platform-bridge.ts'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const CLIENT_INDEX_HTML = path.join(ROOT, 'apps', 'client', 'index.html')
const CLIENT_DIST = path.join(ROOT, 'apps', 'client', 'dist')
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

describe('CARD-07: PLATFORM_MODULES importmap 桥接与双端 TS/TSX 插件转译链路', () => {
  it('index.html 与宿主首屏均在 module 脚本前注入一致的 importmap，且 /static/platform/* 严格复用宿主唯一实例', async () => {
    const sourceHtml = fs.readFileSync(CLIENT_INDEX_HTML, 'utf8')
    const importMapMatch = sourceHtml.match(
      /<script\s+type="importmap">\s*([\s\S]*?)\s*<\/script>/i,
    )
    expect(importMapMatch).not.toBeNull()
    const parsedSourceMap = JSON.parse(importMapMatch?.[1] ?? '{}') as {
      imports: Record<string, string>
    }
    expect(parsedSourceMap.imports).toEqual(PLATFORM_IMPORT_MAP)

    const homeDir = makeTempDir('zj-card07-importmap-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      port: 0,
      clientDistDir: CLIENT_DIST,
      startHttp: true,
    })
    apps.push(app)

    const baseUrl = app.server?.url ?? ''
    const htmlRes = await fetch(`${baseUrl}/`)
    expect(htmlRes.status).toBe(200)
    const servedHtml = await htmlRes.text()
    const importMapIdx = servedHtml.indexOf('type="importmap"')
    const moduleIdx = servedHtml.indexOf('type="module"')
    expect(importMapIdx).toBeGreaterThan(-1)
    if (moduleIdx > -1) {
      expect(importMapIdx).toBeLessThan(moduleIdx)
    }

    // Populate globalThis.__ZJ_PLATFORM__ and execute served ESM shims directly
    const g = globalThis as { __ZJ_PLATFORM__?: Record<string, unknown> }
    g.__ZJ_PLATFORM__ = { ...PLATFORM_MODULES }

    const shimDir = makeTempDir('zj-card07-shims-')
    const resolvedShimFiles = new Map<string, string>()

    for (const [specifier, urlPath] of Object.entries(PLATFORM_IMPORT_MAP)) {
      const res = await fetch(`${baseUrl}${urlPath}`)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain('text/javascript')
      const code = await res.text()
      const fileName = `${path.basename(urlPath, '.js')}.mjs`
      const absFile = path.join(shimDir, fileName)
      fs.writeFileSync(absFile, code)
      resolvedShimFiles.set(specifier, absFile)
    }

    const reactShim = (await import(
      pathToFileURL(resolvedShimFiles.get('react') ?? '').href
    )) as typeof React
    expect(reactShim.useState).toBe(React.useState)
    expect(reactShim.createElement).toBe(React.createElement)

    const reactDomShim = (await import(
      pathToFileURL(resolvedShimFiles.get('react-dom') ?? '').href
    )) as typeof ReactDOM
    expect(reactDomShim.createPortal).toBe(ReactDOM.createPortal)

    const reactDomClientShim = (await import(
      pathToFileURL(resolvedShimFiles.get('react-dom/client') ?? '').href
    )) as typeof ReactDOMClient
    expect(reactDomClientShim.createRoot).toBe(ReactDOMClient.createRoot)

    const jsxShim = (await import(
      pathToFileURL(resolvedShimFiles.get('react/jsx-runtime') ?? '').href
    )) as typeof ReactJsxRuntime
    expect(jsxShim.jsx).toBe(ReactJsxRuntime.jsx)
    expect(jsxShim.jsxs).toBe(ReactJsxRuntime.jsxs)
    expect(jsxShim.Fragment).toBe(ReactJsxRuntime.Fragment)

    const cordisShim = (await import(
      pathToFileURL(resolvedShimFiles.get('cordis') ?? '').href
    )) as typeof Cordis
    expect(cordisShim.Context).toBe(Cordis.Context)

    const slotsShim = (await import(
      pathToFileURL(resolvedShimFiles.get('@zhaojian/ui-slots') ?? '').href
    )) as typeof UISlots
    expect(slotsShim.SlotsRegistry).toBe(UISlots.SlotsRegistry)

    const primitivesShim = (await import(
      pathToFileURL(resolvedShimFiles.get('@zhaojian/ui-primitives') ?? '').href
    )) as typeof UIPrimitives
    expect(primitivesShim.Card).toBe(UIPrimitives.Card)
    expect(primitivesShim.Button).toBe(UIPrimitives.Button)
  })

  it('内置 TS/TSX 样板 plugins/demo.echo 零多实例渲染、双端 RPC 通信与热卸载零残留', async () => {
    const homeDir = makeTempDir('zj-card07-echo-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      port: 0,
      builtinPluginsDir: BUILTIN_PLUGINS,
      clientDistDir: CLIENT_DIST,
      startHttp: true,
    })
    apps.push(app)

    const baseUrl = app.server?.url ?? ''
    const boot = app.getBootPayload(baseUrl)
    const echoInfo = boot.plugins.find((p) => p.id === 'demo.echo')
    expect(echoInfo?.status).toBe('ACTIVE')
    expect(echoInfo?.clientEntryUrl).toBe('/static/plugins/demo.echo/client/index.js')

    // Fetch transpiled TSX ESM bundle
    const clientRes = await fetch(`${baseUrl}${echoInfo?.clientEntryUrl}`)
    expect(clientRes.status).toBe(200)
    const transpiledCode = await clientRes.text()
    expect(transpiledCode).toContain('DemoEchoWidget')
    // Must keep React & ui-primitives external (not bundled twice!)
    expect(transpiledCode).toContain('@zhaojian/ui-primitives')
    expect(transpiledCode).toContain('react/jsx-runtime')
    expect(transpiledCode).not.toContain(
      '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE',
    )

    // Simulate browser importmap resolution to verify actual React hook execution + ClientPluginLoader lifecycle
    const g = globalThis as { __ZJ_PLATFORM__?: Record<string, unknown> }
    g.__ZJ_PLATFORM__ = { ...PLATFORM_MODULES }

    const runtimeDir = makeTempDir('zj-card07-runtime-')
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

    const pluginBundleFile = path.join(runtimeDir, 'demo-echo-client.mjs')
    fs.writeFileSync(pluginBundleFile, rewrittenCode)
    const demoClientMod = (await import(pathToFileURL(pluginBundleFile).href)) as ClientPluginModule

    const loader = new ClientPluginLoader(boot)
    await loader.mountSystemPlugin('demo.echo', (host) => {
      void demoClientMod.apply(host)
    })

    const widgets = loader.slots.getList('home.widgets')
    expect(widgets).toHaveLength(1)
    expect(widgets[0]?.id).toBe('widget.demo-echo')

    // Render widget with shared React 19 singleton (useState hook would throw if dual React existed!)
    const WidgetComp = widgets[0]?.component
    expect(WidgetComp).toBeDefined()
    if (WidgetComp) {
      const markup = renderToStaticMarkup(React.createElement(WidgetComp))
      expect(markup).toContain('回声卡片（DIY 样板插件）')
      expect(markup).toContain('发送回声')
    }

    // Verify backend TS plugin RPC round-trip via ClientConnection
    const rpcReply = await loader.connection.call<{
      greeting: string
      received: { ping: string }
    }>('demo.echo', { ping: 'card-07' })
    expect(rpcReply.greeting).toContain('此刻念起')
    expect(rpcReply.received.ping).toBe('card-07')

    // Hot disable -> frontend slot and backend RPC both drop to zero residue
    const disabled = await loader.togglePlugin('demo.echo', false)
    expect(disabled.status).toBe('DISPOSED')
    expect(loader.slots.countByPlugin('demo.echo')).toBe(0)
    expect(loader.slots.getList('home.widgets')).toHaveLength(0)
    expect(app.ctx.connection.hasRpc('demo.echo')).toBe(false)
  })

  it('支持多文件 TSX 插件打包与子文件修改热更新缓存失效', async () => {
    const homeDir = makeTempDir('zj-card07-multifile-')
    const pluginsRoot = makeTempDir('zj-card07-plugins-')
    const pluginDir = path.join(pluginsRoot, 'multi-tsx')
    fs.mkdirSync(path.join(pluginDir, 'client'), { recursive: true })
    fs.mkdirSync(path.join(pluginDir, 'server'), { recursive: true })

    fs.writeFileSync(
      path.join(pluginDir, 'package.json'),
      JSON.stringify({
        name: '@zhaojian-diy/multi-tsx',
        version: '0.1.0',
        type: 'module',
        zhaojian: {
          id: 'test.multi-tsx',
          title: '多文件 TSX 测试插件',
          category: 'diy',
          server: './server/index.ts',
          client: './client/index.tsx',
        },
      }),
    )

    fs.writeFileSync(
      path.join(pluginDir, 'server', 'index.ts'),
      `import type { Context } from 'cordis'
export function apply(ctx: Context): void {
  ctx.connection.registerRpc(ctx, 'test.multi-tsx', 'test.multi', () => ({ ok: true }))
}
`,
    )

    const subViewFile = path.join(pluginDir, 'client', 'SubView.tsx')
    fs.writeFileSync(
      subViewFile,
      `import { Badge } from '@zhaojian/ui-primitives'
export function SubView() {
  return <Badge tone="success">阶段一文案</Badge>
}
`,
    )

    fs.writeFileSync(
      path.join(pluginDir, 'client', 'index.tsx'),
      `import { Card } from '@zhaojian/ui-primitives'
import { SubView } from './SubView.tsx'
export function apply() {
  return function MultiWidget() {
    return <Card title="多文件卡片"><SubView /></Card>
  }
}
`,
    )

    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      port: 0,
      builtinPluginsDir: pluginsRoot,
      startHttp: true,
    })
    apps.push(app)

    const baseUrl = app.server?.url ?? ''
    const res1 = await fetch(`${baseUrl}/static/plugins/test.multi-tsx/client/index.js`)
    expect(res1.status).toBe(200)
    const code1 = await res1.text()
    expect(code1).toContain('阶段一文案')
    expect(code1).toContain('@zhaojian/ui-primitives')

    // Modify imported child TSX file and bump mtime -> must invalidate bundle cache automatically
    fs.writeFileSync(
      subViewFile,
      `import { Badge } from '@zhaojian/ui-primitives'
export function SubView() {
  return <Badge tone="success">阶段二热更新文案</Badge>
}
`,
    )
    const futureTime = new Date(Date.now() + 5000)
    fs.utimesSync(subViewFile, futureTime, futureTime)

    const res2 = await fetch(`${baseUrl}/static/plugins/test.multi-tsx/client/index.js`)
    expect(res2.status).toBe(200)
    const code2 = await res2.text()
    expect(code2).toContain('阶段二热更新文案')
  })
})
