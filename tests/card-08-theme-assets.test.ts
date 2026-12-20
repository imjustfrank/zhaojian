import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PluginManifestSchema } from '@zhaojian/shared'
import { afterEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { PLATFORM_MODULES } from '../apps/client/src/base/platform.ts'
import { ClientPluginLoader, type ClientPluginModule } from '../apps/client/src/loader/loader.ts'
import { PLATFORM_IMPORT_MAP } from '../apps/host/src/base/platform-bridge.ts'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'
import {
  SERENE_LIGHT_TOKENS,
  THEME_ATTRIBUTE,
  THEME_VARIANT,
} from '../plugins/theme.serene-light/client/index.tsx'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILTIN_PLUGINS = path.join(ROOT, 'plugins')
const CLIENT_DIST = path.join(ROOT, 'apps', 'client', 'dist')
const QUESTIONS_YAML_PATH = path.join(ROOT, 'plugins', 'skill.mind-ask', 'assets', 'questions.yaml')
const WISDOM_ASSETS_DIR = path.join(ROOT, 'plugins', 'wisdom.buddhism', 'assets')
const TOKENS_CSS_PATH = path.join(ROOT, 'packages', 'ui-primitives', 'src', 'tokens.css')

interface QuestionItem {
  id: string
  category: string
  moodHint: string
  text: string
  quickReplies: string[]
}

interface QuestionsDoc {
  version: number
  questions: QuestionItem[]
}

interface MockStyleDeclaration {
  getPropertyValue(prop: string): string
  getPropertyPriority(prop: string): string
  setProperty(prop: string, value: string, priority?: string): void
  removeProperty(prop: string): string
  snapshot(): Record<string, { value: string; priority: string }>
}

interface MockDocumentElement {
  style: MockStyleDeclaration
  getAttribute(name: string): string | null
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
  attributesSnapshot(): Record<string, string>
}

function createMockDocumentElement(
  initialStyles: Record<string, { value: string; priority?: string }> = {},
  initialAttrs: Record<string, string> = {},
): MockDocumentElement {
  const styles = new Map<string, { value: string; priority: string }>()
  for (const [k, v] of Object.entries(initialStyles)) {
    styles.set(k, { value: v.value, priority: v.priority ?? '' })
  }
  const attrs = new Map<string, string>(Object.entries(initialAttrs))

  return {
    style: {
      getPropertyValue(prop: string): string {
        return styles.get(prop)?.value ?? ''
      },
      getPropertyPriority(prop: string): string {
        return styles.get(prop)?.priority ?? ''
      },
      setProperty(prop: string, value: string, priority = ''): void {
        styles.set(prop, { value, priority })
      },
      removeProperty(prop: string): string {
        const prev = styles.get(prop)?.value ?? ''
        styles.delete(prop)
        return prev
      },
      snapshot(): Record<string, { value: string; priority: string }> {
        return Object.fromEntries(styles.entries())
      },
    },
    getAttribute(name: string): string | null {
      return attrs.has(name) ? (attrs.get(name) ?? null) : null
    },
    setAttribute(name: string, value: string): void {
      attrs.set(name, value)
    },
    removeAttribute(name: string): void {
      attrs.delete(name)
    },
    attributesSnapshot(): Record<string, string> {
      return Object.fromEntries(attrs.entries())
    },
  }
}

const apps: HostApp[] = []
const tempDirs: string[] = []
let originalDocumentDescriptor: PropertyDescriptor | undefined
let documentPatched = false

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function installMockDocument(root: MockDocumentElement): void {
  if (!documentPatched) {
    originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document')
    documentPatched = true
  }
  Object.defineProperty(globalThis, 'document', {
    value: { documentElement: root },
    configurable: true,
    writable: true,
  })
}

function restoreDocument(): void {
  if (!documentPatched) return
  if (originalDocumentDescriptor) {
    Object.defineProperty(globalThis, 'document', originalDocumentDescriptor)
  } else {
    Reflect.deleteProperty(globalThis, 'document')
  }
  originalDocumentDescriptor = undefined
  documentPatched = false
}

afterEach(async () => {
  restoreDocument()
  while (apps.length > 0) {
    const app = apps.pop()
    if (app) await app.dispose()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('CARD-08: 初次见面题库、三档佛学映照模板与温润浅色主题插件', () => {
  it('questions.yaml 包含 20~30 道结构完整、覆盖四大维度的温和轻问题', () => {
    expect(fs.existsSync(QUESTIONS_YAML_PATH)).toBe(true)
    const raw = fs.readFileSync(QUESTIONS_YAML_PATH, 'utf8')
    const parsed = YAML.parse(raw) as QuestionsDoc

    expect(parsed.version).toBe(1)
    expect(Array.isArray(parsed.questions)).toBe(true)
    expect(parsed.questions.length).toBeGreaterThanOrEqual(20)
    expect(parsed.questions.length).toBeLessThanOrEqual(30)

    const ids = new Set<string>()
    const categories = new Set<string>()
    for (const q of parsed.questions) {
      expect(typeof q.id).toBe('string')
      expect(q.id.trim().length).toBeGreaterThan(0)
      expect(ids.has(q.id)).toBe(false)
      ids.add(q.id)

      expect(['emotion', 'daily', 'body', 'connection']).toContain(q.category)
      categories.add(q.category)

      expect(typeof q.moodHint).toBe('string')
      expect(q.moodHint.trim().length).toBeGreaterThan(0)

      expect(typeof q.text).toBe('string')
      expect(q.text.trim().length).toBeGreaterThanOrEqual(8)

      expect(Array.isArray(q.quickReplies)).toBe(true)
      expect(q.quickReplies.length).toBeGreaterThanOrEqual(2)
      expect(q.quickReplies.length).toBeLessThanOrEqual(4)
      for (const reply of q.quickReplies) {
        expect(typeof reply).toBe('string')
        expect(reply.trim().length).toBeGreaterThan(0)
      }
    }

    expect(categories).toEqual(new Set(['emotion', 'daily', 'body', 'connection']))
  })

  it('wisdom.buddhism 三档提示词模板（gentle / insight / zen）与索引完整且符合各档定位', () => {
    const readmePath = path.join(WISDOM_ASSETS_DIR, 'README.md')
    const gentlePath = path.join(WISDOM_ASSETS_DIR, 'gentle.md')
    const insightPath = path.join(WISDOM_ASSETS_DIR, 'insight.md')
    const zenPath = path.join(WISDOM_ASSETS_DIR, 'zen.md')

    for (const file of [readmePath, gentlePath, insightPath, zenPath]) {
      expect(fs.existsSync(file)).toBe(true)
      expect(fs.readFileSync(file, 'utf8').trim().length).toBeGreaterThan(100)
    }

    const readme = fs.readFileSync(readmePath, 'utf8')
    expect(readme).toContain('gentle.md')
    expect(readme).toContain('insight.md')
    expect(readme).toContain('zen.md')

    const gentle = fs.readFileSync(gentlePath, 'utf8')
    const insight = fs.readFileSync(insightPath, 'utf8')
    const zen = fs.readFileSync(zenPath, 'utf8')

    expect(gentle).toContain('柔和白话')
    expect(gentle).toContain('不出现任何佛学术语')
    expect(insight).toContain('点睛映照')
    expect(insight).toContain('佛学')
    expect(zen).toContain('深入禅观')
    expect(zen).toContain('观照')

    for (const tpl of [gentle, insight, zen]) {
      expect(tpl).toContain('智慧照见')
      expect(tpl).toContain('不说教')
      expect(tpl).toContain('就事观心')
      expect(tpl).toContain('帮用户松绑')
      expect(tpl).toContain('{{date}}')
      expect(tpl).toContain('{{moodSummary}}')
    }
  })

  it('theme.serene-light 清单合法、CSS 令牌与 ui-primitives 完全对齐、双端挂载且卸载零残留', async () => {
    const pkgPath = path.join(BUILTIN_PLUGINS, 'theme.serene-light', 'package.json')
    const pkgRaw = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { zhaojian: unknown }
    const manifest = PluginManifestSchema.parse(pkgRaw.zhaojian)
    expect(manifest.id).toBe('theme.serene-light')
    expect(manifest.category).toBe('theme')
    expect(manifest.privacyLevel).toBe('LOCAL_ONLY')
    expect(manifest.server).toBe('./server/index.ts')
    expect(manifest.client).toBe('./client/index.tsx')

    // Align every token with packages/ui-primitives/src/tokens.css
    const tokensCss = fs.readFileSync(TOKENS_CSS_PATH, 'utf8')
    const cssVarNames = Array.from(tokensCss.matchAll(/(--zj-[a-z-]+)\s*:/g), (m) => m[1])
    expect(cssVarNames.length).toBeGreaterThan(0)
    expect(Object.keys(SERENE_LIGHT_TOKENS).sort()).toEqual([...new Set(cssVarNames)].sort())

    // Mount backend + fetch transpiled client bundle via HostApp
    const vaultDir = makeTempDir('zj-card08-theme-')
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
    const themeInfo = boot.plugins.find((p) => p.id === 'theme.serene-light')
    expect(themeInfo?.status).toBe('ACTIVE')
    expect(themeInfo?.privacyLevel).toBe('LOCAL_ONLY')
    expect(themeInfo?.clientEntryUrl).toBe('/static/plugins/theme.serene-light/client/index.js')

    // Fetch & load transpiled client bundle
    const clientRes = await fetch(`${baseUrl}${themeInfo?.clientEntryUrl}`)
    expect(clientRes.status).toBe(200)
    let clientCode = await clientRes.text()

    const g = globalThis as { __ZJ_PLATFORM__?: Record<string, unknown> }
    g.__ZJ_PLATFORM__ = { ...PLATFORM_MODULES }

    const runtimeDir = makeTempDir('zj-card08-runtime-')
    for (const [specifier, urlPath] of Object.entries(PLATFORM_IMPORT_MAP)) {
      if (!clientCode.includes(JSON.stringify(specifier))) continue
      const shimRes = await fetch(`${baseUrl}${urlPath}`)
      const shimFile = path.join(runtimeDir, `${path.basename(urlPath, '.js')}.mjs`)
      fs.writeFileSync(shimFile, await shimRes.text())
      clientCode = clientCode.replaceAll(
        JSON.stringify(specifier),
        JSON.stringify(pathToFileURL(shimFile).href),
      )
    }

    const bundleFile = path.join(runtimeDir, 'theme-serene-light-client.mjs')
    fs.writeFileSync(bundleFile, clientCode)
    const themeClientMod = (await import(pathToFileURL(bundleFile).href)) as ClientPluginModule

    // Prepare mock documentElement with one pre-existing inline token to test exact restoration
    const mockRoot = createMockDocumentElement(
      { '--zj-bg': { value: '#111111', priority: 'important' } },
      { [THEME_ATTRIBUTE]: 'custom-prev' },
    )
    installMockDocument(mockRoot)

    const loader = new ClientPluginLoader(boot)
    await loader.mountSystemPlugin('theme.serene-light', (host) => {
      void themeClientMod.apply(host)
    })

    // Verify all CSS tokens and theme attribute are applied
    for (const [prop, expectedValue] of Object.entries(SERENE_LIGHT_TOKENS)) {
      expect(mockRoot.style.getPropertyValue(prop)).toBe(expectedValue)
    }
    expect(mockRoot.getAttribute(THEME_ATTRIBUTE)).toBe(THEME_VARIANT)

    // Verify backend RPC responds with metadata
    const rpcInfo = await loader.connection.call<{
      id: string
      title: string
      variant: string
      privacyLevel: string
      tokenCount: number
    }>('theme.serene-light.info', {})
    expect(rpcInfo).toEqual({
      id: 'theme.serene-light',
      title: '温润浅色主题',
      variant: 'serene-light',
      privacyLevel: 'LOCAL_ONLY',
      tokenCount: Object.keys(SERENE_LIGHT_TOKENS).length,
    })

    // Hot disable -> backend RPC disposed & documentElement restored with zero residue
    const disabled = await loader.togglePlugin('theme.serene-light', false)
    expect(disabled.status).toBe('DISPOSED')
    expect(app.ctx.connection.hasRpc('theme.serene-light.info')).toBe(false)

    expect(mockRoot.style.snapshot()).toEqual({
      '--zj-bg': { value: '#111111', priority: 'important' },
    })
    expect(mockRoot.attributesSnapshot()).toEqual({
      [THEME_ATTRIBUTE]: 'custom-prev',
    })
  })
})
