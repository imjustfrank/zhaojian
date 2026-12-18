import crypto from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import {
  AiConfigSchema,
  PluginToggleInputSchema,
  UserPreferencesSchema,
} from '@zhaojian/shared/schemas'
import type { AiConfig, BootPayload, UserPreferences } from '@zhaojian/shared/types'
import { Context } from 'cordis'
import { AiService } from './base/ai.ts'
import { ConnectionService } from './base/connection.ts'
import { StorageService } from './base/storage.ts'
import { type RunningWebServer, startWebServer } from './base/web-server.ts'
import { type DiscoveredPlugin, PluginManagerService } from './kernel/loader.ts'
import { readPatchFile, resolvePluginPatches, upsertPatchById } from './kernel/patch.ts'

export interface HostAppOptions {
  vaultDir?: string | undefined
  dbPath?: string | undefined
  port?: number | undefined
  builtinPluginsDir?: string | undefined
  clientDistDir?: string | undefined
  inMemoryPlugins?: DiscoveredPlugin[] | undefined
  startHttp?: boolean | undefined
}

export interface HostApp {
  ctx: Context
  vaultDir: string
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
}

export async function createHostApp(options: HostAppOptions = {}): Promise<HostApp> {
  const vaultDir = options.vaultDir ?? path.join(os.homedir(), '.zhaojian', 'vault')
  const token = crypto.randomBytes(24).toString('hex')
  const ctx = new Context()

  // Load saved AI & preferences from cordis.patch.yml
  const patchFile = readPatchFile(vaultDir)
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

  // Mount L1 zhaojian-base services on Server Cordis
  new StorageService(ctx, { vaultDir, dbPath: options.dbPath })
  new AiService(ctx, initialAi)
  new ConnectionService(ctx)
  new PluginManagerService(ctx, {
    vaultDir,
    builtinPluginsDir: options.builtinPluginsDir,
    inMemoryPlugins: options.inMemoryPlugins,
  })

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
  }))

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'settings.save', (params) => {
    const input = params as { ai?: unknown; preferences?: unknown }
    if (input.ai !== undefined) {
      const validAi = AiConfigSchema.parse(input.ai)
      ctx.ai.updateConfig(validAi)
      upsertPatchById(vaultDir, 'ai', { config: { ...validAi } })
    }
    if (input.preferences !== undefined) {
      const validPrefs = UserPreferencesSchema.parse(input.preferences)
      preferences = validPrefs
      upsertPatchById(vaultDir, 'preferences', { config: { ...validPrefs } })
    }
    return { ai: ctx.ai.getConfig(), preferences }
  })

  ctx.connection.registerRpc(ctx, 'zhaojian-base', 'ai.testConnection', async (params) => {
    const validAi = AiConfigSchema.parse(params)
    return await ctx.ai.testConnection(validAi)
  })

  await ctx.pluginManager.bootstrap()

  const getBootPayload = (apiBaseUrl: string): BootPayload => ({
    version: '0.1.0',
    apiBaseUrl,
    token,
    vaultDir,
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
    vaultDir,
    token,
    server,
    getBootPayload,
    dispose: async () => {
      await ctx.fiber.dispose()
    },
  }
}
