import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import {
  AiConfigSchema,
  DocumentPathInputSchema,
  DocumentWriteInputSchema,
  PluginToggleInputSchema,
  UserPreferencesSchema,
} from '@zhaojian/shared/schemas'
import type { AiConfig, BootPayload, UserPreferences } from '@zhaojian/shared/types'
import { Context } from 'cordis'
import { AiService } from './base/ai.ts'
import { ConnectionService } from './base/connection.ts'
import { StorageService } from './base/storage.ts'
import { type RunningWebServer, startWebServer } from './base/web-server.ts'
import { type DiscoveredPlugin, PluginManagerService } from './loader/loader.ts'
import { readPatchFile, resolvePluginPatches, upsertPatchById } from './loader/patch.ts'

export interface HostAppOptions {
  homeDir?: string | undefined
  docsDir?: string | undefined
  dbPath?: string | undefined
  port?: number | undefined
  builtinPluginsDir?: string | undefined
  clientDistDir?: string | undefined
  inMemoryPlugins?: DiscoveredPlugin[] | undefined
  startHttp?: boolean | undefined
}

export interface HostApp {
  ctx: Context
  homeDir: string
  configDir: string
  dataDir: string
  getDocsDir: () => string
  token: string
  server?: RunningWebServer | undefined
  getBootPayload: (apiBaseUrl: string) => BootPayload
  dispose: () => Promise<void>
}

const DEFAULT_AI_CONFIG: AiConfig = {
  baseUrl: 'http://127.0.0.1:11434/v1',
  apiKey: '',
  model: '',
}

const DEFAULT_PREFERENCES: UserPreferences = {
  nickname: '',
  wisdomDensity: 'insight',
  dailyQuestionLimit: 5,
  onboardingCompleted: false,
  docsDir: '',
}

function resolveDocsDir(homeDir: string, configuredDocsDir: string): string {
  const trimmed = configuredDocsDir.trim()
  if (!trimmed) {
    return path.join(homeDir, 'docs')
  }
  if (trimmed.startsWith('~/')) {
    return path.join(os.homedir(), trimmed.slice(2))
  }
  return path.resolve(trimmed)
}

export async function createHostApp(options: HostAppOptions = {}): Promise<HostApp> {
  const homeDir = path.resolve(options.homeDir ?? path.join(os.homedir(), '.zhaojian'))
  const configDir = path.join(homeDir, 'config')
  const dataDir = path.join(homeDir, 'data')
  const token = crypto.randomBytes(24).toString('hex')
  const ctx = new Context()

  // Load saved AI & preferences from config/cordis.patch.yml
  const patchFile = readPatchFile(configDir)
  const baseDefaults = new Map<string, Record<string, unknown>>([
    ['ai', { ...DEFAULT_AI_CONFIG }],
    ['preferences', { ...DEFAULT_PREFERENCES }],
  ])
  const resolvedBase = resolvePluginPatches(baseDefaults, patchFile)

  const parsedAi = AiConfigSchema.safeParse(resolvedBase.get('ai')?.config)
  const initialAi: AiConfig = parsedAi.success ? parsedAi.data : { ...DEFAULT_AI_CONFIG }

  const parsedPrefs = UserPreferencesSchema.safeParse(resolvedBase.get('preferences')?.config)
  let preferences: UserPreferences = parsedPrefs.success
    ? parsedPrefs.data
    : { ...DEFAULT_PREFERENCES }

  const initialDocsDir = options.docsDir
    ? path.resolve(options.docsDir)
    : resolveDocsDir(homeDir, preferences.docsDir)

  // Mount L1 zhaojian-base services on Server Cordis
  new StorageService(ctx, { dataDir, docsDir: initialDocsDir, dbPath: options.dbPath })
  new AiService(ctx, initialAi)
  new ConnectionService(ctx)
  new PluginManagerService(ctx, {
    configDir,
    builtinPluginsDir: options.builtinPluginsDir,
    inMemoryPlugins: options.inMemoryPlugins,
  })

  // Startup lightweight incremental Markdown index sync
  ctx.storage.syncDocumentIndex()

  // Register core system RPCs (bound to root fiber)
  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'plugins.list', () =>
    ctx.pluginManager.listPlugins(),
  )

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'plugins.toggle', async (params) => {
    const parsed = PluginToggleInputSchema.parse(params)
    return await ctx.pluginManager.togglePlugin(parsed.id, parsed.enabled)
  })

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'settings.get', () => ({
    ai: ctx.ai.getConfig(),
    preferences,
    docsDir: ctx.storage.getDocsDir(),
  }))

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'settings.save', (params) => {
    const input = params as { ai?: unknown; preferences?: unknown }
    if (input.ai !== undefined) {
      const validAi = AiConfigSchema.parse(input.ai)
      ctx.ai.updateConfig(validAi)
      upsertPatchById(configDir, 'ai', { config: { ...validAi } })
    }
    if (input.preferences !== undefined) {
      const validPrefs = UserPreferencesSchema.parse(input.preferences)
      const nextDocsDir = resolveDocsDir(homeDir, validPrefs.docsDir)
      if (nextDocsDir !== ctx.storage.getDocsDir()) {
        ctx.storage.setDocsDir(nextDocsDir)
      }
      preferences = validPrefs
      upsertPatchById(configDir, 'preferences', { config: { ...validPrefs } })
    }
    return {
      ai: ctx.ai.getConfig(),
      preferences,
      docsDir: ctx.storage.getDocsDir(),
    }
  })

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'ai.testConnection', async (params) => {
    const validAi = AiConfigSchema.parse(params)
    return await ctx.ai.testConnection(validAi)
  })

  // Unified Markdown document source-of-truth RPCs
  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'docs.list', () => ctx.storage.listDocuments())

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'docs.read', (params) => {
    const { relPath } = DocumentPathInputSchema.parse(params)
    return ctx.storage.readDocument(relPath)
  })

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'docs.write', (params) => {
    const { relPath, content } = DocumentWriteInputSchema.parse(params)
    return ctx.storage.writeDocument(relPath, content)
  })

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'docs.delete', (params) => {
    const { relPath } = DocumentPathInputSchema.parse(params)
    return { relPath, deleted: ctx.storage.deleteDocument(relPath) }
  })

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'docs.sync', () =>
    ctx.storage.syncDocumentIndex(),
  )

  await ctx.pluginManager.bootstrap()

  const getBootPayload = (apiBaseUrl: string): BootPayload => ({
    version: '0.1.0',
    apiBaseUrl,
    token,
    homeDir,
    configDir,
    dataDir,
    docsDir: ctx.storage.getDocsDir(),
    plugins: ctx.pluginManager.listPlugins(),
    preferences,
    aiConfigured: ctx.ai.isConfigured(),
  })

  let server: RunningWebServer | undefined
  if (options.startHttp !== false) {
    server = await startWebServer(ctx, {
      port: options.port ?? 3721,
      token,
      clientDistDir: options.clientDistDir,
      getBootPayload,
    })
  }

  return {
    ctx,
    homeDir,
    configDir,
    dataDir,
    getDocsDir: () => ctx.storage.getDocsDir(),
    token,
    server,
    getBootPayload,
    dispose: async () => {
      await ctx.fiber.dispose()
    },
  }
}
