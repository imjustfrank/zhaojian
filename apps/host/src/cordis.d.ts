import type { AiService } from './base/ai.ts'
import type { ConnectionService } from './base/connection.ts'
import type { StorageService } from './base/storage.ts'
import type { PluginManagerService } from './kernel/loader.ts'

declare module 'cordis' {
  interface Context {
    storage: StorageService
    ai: AiService
    connection: ConnectionService
    pluginManager: PluginManagerService
  }

  interface Events {
    'mood:logged'(payload: { id: string; level: number; recordedAt: number }): void
    'signal:created'(payload: { id: string; sourcePluginId: string }): void
    'privacy:before_external_ai'(payload: {
      pluginId: string
      privacyLevel: 'USER_CONFIGURED' | 'LOCAL_ONLY'
      baseUrl: string
    }): string | undefined
  }
}
