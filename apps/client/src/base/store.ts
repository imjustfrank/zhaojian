import type { BootPayload, PluginRuntimeInfo, UserPreferences } from '@zhaojian/shared/types'

export interface ClientStoreSnapshot {
  plugins: PluginRuntimeInfo[]
  preferences: UserPreferences
  currentRoute: string
}

export class ClientStore {
  private plugins: PluginRuntimeInfo[]
  private preferences: UserPreferences
  private currentRoute = '/'
  private readonly listeners = new Set<() => void>()
  private snapshot: ClientStoreSnapshot

  constructor(boot: BootPayload) {
    this.plugins = [...boot.plugins]
    this.preferences = { ...boot.preferences }
    this.snapshot = {
      plugins: this.plugins,
      preferences: this.preferences,
      currentRoute: this.currentRoute,
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): ClientStoreSnapshot => this.snapshot

  private emitChange(): void {
    this.snapshot = {
      plugins: [...this.plugins],
      preferences: { ...this.preferences },
      currentRoute: this.currentRoute,
    }
    for (const listener of this.listeners) {
      listener()
    }
  }

  navigate(route: string): void {
    if (this.currentRoute === route) return
    this.currentRoute = route
    this.emitChange()
  }

  updatePreferencesLocal(next: UserPreferences): void {
    this.preferences = { ...next }
    this.emitChange()
  }

  replacePlugin(updated: PluginRuntimeInfo): void {
    this.plugins = this.plugins.map((p) => (p.id === updated.id ? updated : p))
    this.emitChange()
  }

  listPlugins(): PluginRuntimeInfo[] {
    return this.plugins
  }
}
