import type { BootPayload, PluginRuntimeInfo, UserPreferences } from '@zhaojian/shared/types'
import * as UIPrimitives from '@zhaojian/ui-primitives'
import * as UISlots from '@zhaojian/ui-slots'
import { SlotsRegistry } from '@zhaojian/ui-slots'
import * as Cordis from 'cordis'
import { Context, type Fiber } from 'cordis'
import * as React from 'react'
import { ClientConnection } from './connection.ts'

export interface ClientPluginHost {
  ctx: Context
  slots: SlotsRegistry
  connection: ClientConnection
  boot: BootPayload
}

export interface ClientPluginModule {
  id?: string | undefined
  apply: (host: ClientPluginHost) => void | Promise<void>
}

declare global {
  interface Window {
    __ZJ_BOOT__?: BootPayload | undefined
    __ZJ_PLATFORM__?: Record<string, unknown> | undefined
  }
}

export class ClientRuntime {
  readonly ctx: Context
  readonly slots: SlotsRegistry
  readonly connection: ClientConnection
  readonly boot: BootPayload

  private plugins: PluginRuntimeInfo[]
  private preferences: UserPreferences
  private currentRoute = '/'
  private readonly fibers = new Map<string, Fiber>()
  private readonly listeners = new Set<() => void>()
  private snapshot: {
    plugins: PluginRuntimeInfo[]
    preferences: UserPreferences
    currentRoute: string
  }

  constructor(boot: BootPayload) {
    this.boot = boot
    this.ctx = new Context()
    this.slots = new SlotsRegistry()
    this.connection = new ClientConnection(boot.apiBaseUrl, boot.token)
    this.plugins = [...boot.plugins]
    this.preferences = { ...boot.preferences }
    this.snapshot = {
      plugins: this.plugins,
      preferences: this.preferences,
      currentRoute: this.currentRoute,
    }

    // Expose single-instance PLATFORM_MODULES to external/DIY client plugins
    if (typeof window !== 'undefined') {
      window.__ZJ_PLATFORM__ = {
        react: React,
        cordis: Cordis,
        '@zhaojian/ui-slots': UISlots,
        '@zhaojian/ui-primitives': UIPrimitives,
      }
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = () => this.snapshot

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

  mountBuiltinClientPlugin(id: string, apply: (host: ClientPluginHost) => void): void {
    const fiber = this.ctx.registry.plugin({
      name: id,
      apply: (pluginCtx) => {
        apply({
          ctx: pluginCtx,
          slots: this.slots,
          connection: this.connection,
          boot: this.boot,
        })
      },
    })
    this.fibers.set(id, fiber)
  }

  async mountExternalClientPlugin(info: PluginRuntimeInfo): Promise<void> {
    if (!info.clientEntryUrl || info.status !== 'ACTIVE') return
    if (this.fibers.has(info.id)) return
    try {
      const url = `${this.boot.apiBaseUrl}${info.clientEntryUrl}?t=${Date.now()}`
      const mod = (await import(/* @vite-ignore */ url)) as Partial<ClientPluginModule> & {
        default?: ClientPluginModule
      }
      const pluginMod = mod.apply ? (mod as ClientPluginModule) : mod.default
      if (!pluginMod || typeof pluginMod.apply !== 'function') return

      const fiber = this.ctx.registry.plugin({
        name: info.id,
        apply: async (pluginCtx) => {
          await pluginMod.apply({
            ctx: pluginCtx,
            slots: this.slots,
            connection: this.connection,
            boot: this.boot,
          })
        },
      })
      this.fibers.set(info.id, fiber)
      await fiber
    } catch (err) {
      console.error(`[ClientRuntime] 加载外部前端插件 "${info.id}" 失败:`, err)
    }
  }

  async unmountClientPlugin(id: string): Promise<void> {
    const fiber = this.fibers.get(id)
    if (!fiber) return
    this.fibers.delete(id)
    await fiber.dispose()
  }

  async bootstrapExternalPlugins(): Promise<void> {
    for (const info of this.plugins) {
      if (info.enabled && info.status === 'ACTIVE' && info.clientEntryUrl) {
        await this.mountExternalClientPlugin(info)
      }
    }
  }

  async togglePlugin(id: string, enabled: boolean): Promise<PluginRuntimeInfo> {
    const updated = await this.connection.call<PluginRuntimeInfo>('plugins.toggle', { id, enabled })
    this.plugins = this.plugins.map((p) => (p.id === id ? updated : p))

    if (!enabled || updated.status !== 'ACTIVE') {
      await this.unmountClientPlugin(id)
    } else if (updated.clientEntryUrl) {
      await this.mountExternalClientPlugin(updated)
    }

    this.emitChange()
    return updated
  }
}

export async function resolveBootPayload(): Promise<BootPayload> {
  if (typeof window !== 'undefined' && window.__ZJ_BOOT__) {
    return window.__ZJ_BOOT__
  }
  const res = await fetch('/api/boot')
  if (!res.ok) {
    throw new Error(`无法获取本机引导信息 (${res.status})`)
  }
  return (await res.json()) as BootPayload
}
