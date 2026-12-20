import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILTIN_PLUGINS = path.join(ROOT, 'plugins')
const CLIENT_DIST = path.join(ROOT, 'apps', 'client', 'dist')

const apps: HostApp[] = []
const dirs: string[] = []

afterEach(async () => {
  while (apps.length > 0) {
    const app = apps.pop()
    if (app) await app.dispose()
  }
  while (dirs.length > 0) {
    const dir = dirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('M1.1 端到端集成验收：统一插件目录扫描、window.__ZJ_BOOT__ 与双端热启停', () => {
  it('从统一 plugins/ 目录自动加载 demo.echo，首屏注入 __ZJ_BOOT__，热禁用后 RPC 立即清零并持久化', async () => {
    const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zj-e2e-'))
    dirs.push(homeDir)

    const app = await createHostApp({
      homeDir,
      port: 0,
      builtinPluginsDir: BUILTIN_PLUGINS,
      clientDistDir: CLIENT_DIST,
      startHttp: true,
    })
    apps.push(app)

    const baseUrl = app.server?.url ?? ''
    const headers = {
      'Content-Type': 'application/json',
      'X-Zhaojian-Token': app.token,
    }

    // 1. 首屏 HTML 同步注入 window.__ZJ_BOOT__（零握手闪烁）
    const htmlRes = await fetch(`${baseUrl}/`)
    expect(htmlRes.status).toBe(200)
    const html = await htmlRes.text()
    expect(html).toContain('window.__ZJ_BOOT__')
    expect(html).toContain('demo.echo')

    // 2. 外部插件前端 ESM 资源通过 /static/plugins/ 正常暴露
    const clientAsset = await fetch(`${baseUrl}/static/plugins/demo.echo/client/index.js`)
    expect(clientAsset.status).toBe(200)
    expect(await clientAsset.text()).toContain('DemoEchoWidget')

    // 3. 外部插件后端 RPC 正常响应
    const echoRes = await fetch(`${baseUrl}/api/rpc/demo.echo`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ping: 'm1.1' }),
    })
    expect(echoRes.status).toBe(200)
    const echoJson = (await echoRes.json()) as {
      ok: boolean
      data: { greeting: string; received: { ping: string } }
    }
    expect(echoJson.ok).toBe(true)
    expect(echoJson.data.received.ping).toBe('m1.1')

    // 4. 通过 RPC 热禁用插件 -> RPC 立即卸载且状态写入 cordis.patch.yml
    const toggleRes = await fetch(`${baseUrl}/api/rpc/plugins.toggle`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id: 'demo.echo', enabled: false }),
    })
    expect(toggleRes.status).toBe(200)

    const afterDisable = await fetch(`${baseUrl}/api/rpc/demo.echo`, {
      method: 'POST',
      headers,
      body: '{}',
    })
    expect(afterDisable.status).toBe(400)

    const patchContent = fs.readFileSync(path.join(homeDir, 'config', 'cordis.patch.yml'), 'utf8')
    expect(patchContent).toContain('id: demo.echo')
    expect(patchContent).toContain('disabled: true')
  })
})
