import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { PluginManifestSchema } from '@zhaojian/shared/schemas'
import type { PluginFiberStatus, PluginManifest, PluginRuntimeInfo } from '@zhaojian/shared/types'
import { type Context, type Fiber, Service } from 'cordis'
import { normalizePluginClientUrlPath, resolvePluginServerEntry } from '../base/platform-bridge.ts'
import { readPatchFile, resolvePluginPatches, upsertPatchById } from './patch.ts'

export interface BackendPluginModule {
  name?: string | undefined
  inject?:
    | { required?: string[] | undefined; optional?: string[] | undefined }
    | string[]
    | undefined
  apply: (ctx: Context, config: Record<string, unknown>) => void | Promise<void>
}

export interface DiscoveredPlugin {
  manifest: PluginManifest
  rootDir: string
  source: 'builtin' | 'vault'
  serverModule?: BackendPluginModule | undefined
}

interface ManagedPluginRecord {
  discovered: DiscoveredPlugin
  enabled: boolean
  status: PluginFiberStatus
  config: Record<string, unknown>
  fiber?: Fiber | undefined
  errorMessage?: string | undefined
}

export interface PluginManagerOptions {
  vaultDir: string
  builtinPluginsDir?: string | undefined
  inMemoryPlugins?: DiscoveredPlugin[] | undefined
}

/**
 * Cordis v4 PluginManagerService with Rollback Safety (ERROR_ISOLATED).
 * Handles builtin plugins, local `vault/plugins/`, `cordis.patch.yml` overlays,
 * and runtime hot-enable / hot-disable without restarting the host.
 */
export class PluginManagerService extends Service {
  private readonly records = new Map<string, ManagedPluginRecord>()
  private readonly vaultDir: string
  private readonly builtinPluginsDir?: string | undefined
  private readonly inMemoryPlugins: DiscoveredPlugin[]

  constructor(ctx: Context, options: PluginManagerOptions) {
    super(ctx, 'pluginManager')
    this.vaultDir = options.vaultDir
    this.builtinPluginsDir = options.builtinPluginsDir
    this.inMemoryPlugins = options.inMemoryPlugins ?? []

    ctx.effect(() => () => {
      for (const rec of this.records.values()) {
        if (rec.fiber) {
          void rec.fiber.dispose()
          rec.fiber = undefined
        }
      }
      this.records.clear()
    })
  }

  async bootstrap(): Promise<void> {
    const discoveredList: DiscoveredPlugin[] = [...this.inMemoryPlugins]
    if (this.builtinPluginsDir) {
      discoveredList.push(...this.scanDirectory(this.builtinPluginsDir, 'builtin'))
    }
    discoveredList.push(...this.scanDirectory(path.join(this.vaultDir, 'plugins'), 'vault'))

    const patchFile = readPatchFile(this.vaultDir)
    for (const entry of patchFile.patches) {
      if (!entry.insert) continue
      const resolvedDir = path.isAbsolute(entry.insert.path)
        ? entry.insert.path
        : path.resolve(this.vaultDir, entry.insert.path)
      const plugin = this.readPluginDir(resolvedDir, 'vault')
      if (plugin && !discoveredList.some((p) => p.manifest.id === plugin.manifest.id)) {
        discoveredList.push(plugin)
      }
    }

    const defaults = new Map<string, Record<string, unknown>>()
    for (const item of discoveredList) {
      defaults.set(item.manifest.id, item.manifest.defaultConfig ?? {})
    }
    const resolvedPatches = resolvePluginPatches(defaults, patchFile)

    for (const item of discoveredList) {
      const patch = resolvedPatches.get(item.manifest.id)
      const enabled = !(patch?.disabled ?? false)
      const config = patch?.config ?? item.manifest.defaultConfig ?? {}
      const record: ManagedPluginRecord = {
        discovered: item,
        enabled,
        status: enabled ? 'PENDING' : 'DISPOSED',
        config,
      }
      this.records.set(item.manifest.id, record)
      if (enabled) {
        await this.activateRecord(record)
      }
    }
  }

  private scanDirectory(dir: string, source: 'builtin' | 'vault'): DiscoveredPlugin[] {
    if (!fs.existsSync(dir)) return []
    const items: DiscoveredPlugin[] = []
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const plugin = this.readPluginDir(path.join(dir, entry.name), source)
      if (plugin) items.push(plugin)
    }
    return items
  }

  private readPluginDir(pluginDir: string, source: 'builtin' | 'vault'): DiscoveredPlugin | null {
    const pkgPath = path.join(pluginDir, 'package.json')
    if (!fs.existsSync(pkgPath)) return null
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        version?: string
        zhaojian?: unknown
      }
      if (!pkg.zhaojian) return null
      const parsed = PluginManifestSchema.safeParse({
        version: pkg.version ?? '0.1.0',
        ...(pkg.zhaojian as Record<string, unknown>),
      })
      if (!parsed.success) return null
      return { manifest: parsed.data, rootDir: pluginDir, source }
    } catch {
      return null
    }
  }

  private async loadServerModule(
    discovered: DiscoveredPlugin,
  ): Promise<BackendPluginModule | null> {
    if (discovered.serverModule) return discovered.serverModule
    const rel = discovered.manifest.server
    if (!rel) return null
    const absPath = resolvePluginServerEntry(discovered.rootDir, rel)
    if (!absPath) {
      throw new Error(`插件后端入口不存在: ${rel}`)
    }
    const url = `${pathToFileURL(absPath).href}?t=${Date.now()}`
    const mod = (await import(url)) as Partial<BackendPluginModule> & {
      default?: BackendPluginModule
    }
    const resolved = mod.apply ? (mod as BackendPluginModule) : mod.default
    if (!resolved || typeof resolved.apply !== 'function') {
      throw new Error(`插件后端入口未导出 apply(ctx, config) 函数: ${rel}`)
    }
    return resolved
  }

  private async activateRecord(record: ManagedPluginRecord): Promise<void> {
    record.status = 'LOADING'
    record.errorMessage = undefined
    const { manifest } = record.discovered

    try {
      const serverMod = await this.loadServerModule(record.discovered)
      if (!serverMod) {
        // Pure client / declarative asset plugin
        record.status = 'ACTIVE'
        return
      }

      const injectSpec = serverMod.inject ?? manifest.inject
      const required = Array.isArray(injectSpec) ? injectSpec : (injectSpec?.required ?? [])

      const component = {
        name: manifest.id,
        ...(required.length > 0 ? { inject: required } : {}),
        apply: async (pluginCtx: Context, cfg: Record<string, unknown>) => {
          await serverMod.apply(pluginCtx, cfg)
        },
      }

      const fiber = this.ctx.registry.plugin(component, record.config)
      record.fiber = fiber
      await fiber
      record.status = fiber.state === 0 ? 'PENDING' : 'ACTIVE'
    } catch (err) {
      if (record.fiber) {
        await record.fiber.dispose()
        record.fiber = undefined
      }
      record.status = 'ERROR_ISOLATED'
      record.errorMessage = err instanceof Error ? err.message : String(err)
    }
  }

  async togglePlugin(id: string, enabled: boolean, persist = true): Promise<PluginRuntimeInfo> {
    const record = this.records.get(id)
    if (!record) {
      throw new Error(`未找到插件: ${id}`)
    }

    if (persist) {
      upsertPatchById(this.vaultDir, id, { disabled: !enabled })
    }

    record.enabled = enabled
    if (!enabled) {
      if (record.fiber) {
        await record.fiber.dispose()
        record.fiber = undefined
      }
      record.status = 'DISPOSED'
      record.errorMessage = undefined
    } else if (record.status !== 'ACTIVE') {
      await this.activateRecord(record)
    }

    return this.toRuntimeInfo(record)
  }

  getPluginDir(id: string): string | undefined {
    return this.records.get(id)?.discovered.rootDir
  }

  listPlugins(): PluginRuntimeInfo[] {
    return [...this.records.values()].map((rec) => this.toRuntimeInfo(rec))
  }

  private toRuntimeInfo(rec: ManagedPluginRecord): PluginRuntimeInfo {
    const { manifest, source } = rec.discovered
    const clientRel = manifest.client ? normalizePluginClientUrlPath(manifest.client) : undefined
    return {
      id: manifest.id,
      title: manifest.title,
      description: manifest.description,
      version: manifest.version,
      category: manifest.category,
      source,
      enabled: rec.enabled,
      status: rec.status,
      privacyLevel: manifest.privacyLevel,
      permissions: manifest.permissions,
      inject: {
        required: manifest.inject?.required ?? [],
        optional: manifest.inject?.optional ?? [],
      },
      clientEntryUrl: clientRel
        ? `/static/plugins/${encodeURIComponent(manifest.id)}/${clientRel}`
        : undefined,
      errorMessage: rec.errorMessage,
      config: rec.config,
    }
  }
}
