import type { BootPayload, PluginRuntimeInfo } from '@zhaojian/shared/types'
import type { SlotsRegistry } from '@zhaojian/ui-slots'
import type { Context } from 'cordis'
import { createContext, useContext } from 'react'
import type { ClientConnection } from './connection.ts'
import type { ClientStore } from './store.ts'

export interface ClientAppHandle {
  readonly ctx: Context
  readonly slots: SlotsRegistry
  readonly connection: ClientConnection
  readonly store: ClientStore
  readonly boot: BootPayload
  togglePlugin(id: string, enabled: boolean): Promise<PluginRuntimeInfo>
}

export const ClientContext = createContext<ClientAppHandle | null>(null)

export function useClientApp(): ClientAppHandle {
  const app = useContext(ClientContext)
  if (!app) {
    throw new Error('useClientApp 必须在 ClientContext.Provider 内使用')
  }
  return app
}
