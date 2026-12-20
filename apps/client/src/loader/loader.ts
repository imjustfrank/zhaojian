import type { BootPayload, PluginRuntimeInfo } from '@zhaojian/shared/types'
import { SlotsRegistry } from '@zhaojian/ui-slots'
import { Context, type Fiber } from 'cordis'
import { ClientConnection } from '../base/connection.ts'
import type { ClientAppHandle } from '../base/context.ts'
import { exposePlatformModules } from '../base/platform.ts'
import { ClientStore } from '../base/store.ts'

export interface ClientPluginHost {
  ctx: Context
  slots: SlotsRegistry
  connection: ClientConnection
  store: ClientStore
  boot: BootPayload
}

export interface ClientPluginModule {
  id?: string | undefined
  apply: (host: ClientPluginHost) => void | Promise<void>
}

export class ClientPluginLoader implements ClientAppHandle {
  readonly ctx: Context
  readonly slots: SlotsRegistry
  readonly connection: ClientConnection
  readonly store: ClientStore
  readonly boot: BootPayload

  private readonly fibers = new Map<string, Fiber>()
  private toggleChain: Promise<unknown> = Promise.resolve()

  constructor(boot: BootPayload) {
    this.boot = boot
    this.ctx = new Context()
    this.slots = new SlotsRegistry()
    this.connection = new ClientConnection(boot.apiBaseUrl, boot.token)
    this.store = new ClientStore(boot)
    exposePlatformModules()
  }

  mountSystemPlugin(id: string, apply: (host: ClientPluginHost) => void): Fiber {
    const fiber = this.ctx.registry.plugin({
      name: id,
      apply: (pluginCtx) => {
        apply({
          ctx: pluginCtx,
          slots: this.slots,
          connection: this.connection,
          store: this.store,
          boot: this.boot,
        })
      },
    })
    this.fibers.set(id, fiber)
    return fiber
  }

  async mountExternalPlugin(info: PluginRuntimeInfo): Promise<void> {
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
            store: this.store,
            boot: this.boot,
          })
        },
      })
      this.fibers.set(info.id, fiber)
      await fiber
    } catch (err) {
      console.error(`[ClientPluginLoader] 加载外部前端插件 "${info.id}" 失败:`, err)
    }
  }

  async unmountPlugin(id: string): Promise<void> {
    const fiber = this.fibers.get(id)
    if (!fiber) return
    this.fibers.delete(id)
    await fiber.dispose()
  }

  async bootstrapExternalPlugins(): Promise<void> {
    for (const info of this.store.listPlugins()) {
      if (info.enabled && info.status === 'ACTIVE' && info.clientEntryUrl) {
        await this.mountExternalPlugin(info)
      }
    }
  }

  togglePlugin(id: string, enabled: boolean): Promise<PluginRuntimeInfo> {
    const task = this.toggleChain.then(() => this.runToggle(id, enabled))
    this.toggleChain = task.catch(() => {})
    return task
  }

  private async runToggle(id: string, enabled: boolean): Promise<PluginRuntimeInfo> {
    const updated = await this.connection.call<PluginRuntimeInfo>('plugins.toggle', { id, enabled })

    if (!enabled || updated.status !== 'ACTIVE') {
      await this.unmountPlugin(id)
    } else if (updated.clientEntryUrl) {
      await this.mountExternalPlugin(updated)
    }

    this.store.replacePlugin(updated)
    return updated
  }
}
