import type { ComponentType, ReactNode } from 'react'
import { useSyncExternalStore } from 'react'

export type SlotKind = 'single' | 'list' | 'keyed' | 'chain' | 'hoc'

export interface NavItemSpec {
  id: string
  label: string
  route: string
  icon?: string | undefined
  order?: number | undefined
}

export interface WidgetSpec {
  id: string
  title: string
  order?: number | undefined
  component: ComponentType
}

export interface RouteSpec {
  route: string
  title: string
  component: ComponentType
}

export interface SettingsSectionSpec {
  id: string
  title: string
  order?: number | undefined
  component: ComponentType
}

export interface ChainRenderer<TInput = unknown> {
  id: string
  order?: number | undefined
  match: (input: TInput) => ReactNode | null | undefined
}

export type OverlayHoc = ComponentType<{ children: ReactNode }>

export interface SlotDefinition<K extends SlotKind = SlotKind, T = unknown> {
  kind: K
  entry: T
}

/**
 * Open declaration-merging map for typed UI slots (inspired by dsh-client-ui-slots).
 * Plugins can augment this interface via `declare module '@zhaojian/ui-slots'`.
 */
export interface SlotMap {
  'shell.brand': SlotDefinition<'single', ComponentType>
  'sidebar.nav': SlotDefinition<'list', NavItemSpec>
  'home.widgets': SlotDefinition<'list', WidgetSpec>
  'page.routes': SlotDefinition<'keyed', RouteSpec>
  'settings.sections': SlotDefinition<'list', SettingsSectionSpec>
  'chat.message-renderer': SlotDefinition<'chain', ChainRenderer>
  'shell.overlay': SlotDefinition<
    'hoc',
    { id: string; order?: number | undefined; wrapper: OverlayHoc }
  >
}

export type SlotName = keyof SlotMap
export type SlotEntry<N extends SlotName> = SlotMap[N]['entry']

interface StoredEntry {
  token: symbol
  pluginId: string
  key?: string | undefined
  order: number
  value: unknown
}

export class SlotsRegistry {
  private readonly store = new Map<string, StoredEntry[]>()
  private readonly listeners = new Set<() => void>()
  private version = 0
  private readonly snapshotCache = new Map<string, { version: number; value: unknown }>()

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getVersion = (): number => this.version

  private notify(): void {
    this.version += 1
    this.snapshotCache.clear()
    for (const listener of this.listeners) {
      listener()
    }
  }

  registerSingle<N extends SlotName>(
    slot: SlotMap[N]['kind'] extends 'single' ? N : never,
    pluginId: string,
    entry: SlotEntry<N>,
  ): () => void {
    const existing = this.store.get(slot) ?? []
    if (existing.length > 0) {
      const owner = existing[0]?.pluginId ?? 'unknown'
      throw new Error(
        `独占插槽 "${slot}" 已被插件 "${owner}" 占用，拒绝插件 "${pluginId}" 重复注册。`,
      )
    }
    return this.insert(slot, { token: Symbol(slot), pluginId, order: 0, value: entry })
  }

  registerList<N extends SlotName>(
    slot: SlotMap[N]['kind'] extends 'list' ? N : never,
    pluginId: string,
    entry: SlotEntry<N>,
    order?: number,
  ): () => void {
    const resolvedOrder =
      order ??
      (typeof (entry as { order?: number }).order === 'number'
        ? (entry as { order: number }).order
        : 100)
    return this.insert(slot, { token: Symbol(slot), pluginId, order: resolvedOrder, value: entry })
  }

  registerKeyed<N extends SlotName>(
    slot: SlotMap[N]['kind'] extends 'keyed' ? N : never,
    pluginId: string,
    key: string,
    entry: SlotEntry<N>,
  ): () => void {
    const existing = this.store.get(slot) ?? []
    const conflict = existing.find((item) => item.key === key)
    if (conflict) {
      throw new Error(
        `路由/按键插槽 "${slot}" 的 key "${key}" 已被插件 "${conflict.pluginId}" 占用，拒绝 "${pluginId}" 覆盖。`,
      )
    }
    return this.insert(slot, { token: Symbol(slot), pluginId, key, order: 0, value: entry })
  }

  registerChain<N extends SlotName>(
    slot: SlotMap[N]['kind'] extends 'chain' ? N : never,
    pluginId: string,
    entry: SlotEntry<N>,
    order?: number,
  ): () => void {
    const resolvedOrder =
      order ??
      (typeof (entry as { order?: number }).order === 'number'
        ? (entry as { order: number }).order
        : 100)
    return this.insert(slot, { token: Symbol(slot), pluginId, order: resolvedOrder, value: entry })
  }

  registerHoc<N extends SlotName>(
    slot: SlotMap[N]['kind'] extends 'hoc' ? N : never,
    pluginId: string,
    entry: SlotEntry<N>,
    order?: number,
  ): () => void {
    const resolvedOrder =
      order ??
      (typeof (entry as { order?: number }).order === 'number'
        ? (entry as { order: number }).order
        : 100)
    return this.insert(slot, { token: Symbol(slot), pluginId, order: resolvedOrder, value: entry })
  }

  private insert(slot: string, item: StoredEntry): () => void {
    const list = [...(this.store.get(slot) ?? []), item].sort((a, b) => a.order - b.order)
    this.store.set(slot, list)
    this.notify()

    let disposed = false
    return () => {
      if (disposed) return
      disposed = true
      const current = this.store.get(slot)
      if (!current) return
      const next = current.filter((x) => x.token !== item.token)
      if (next.length === 0) {
        this.store.delete(slot)
      } else {
        this.store.set(slot, next)
      }
      this.notify()
    }
  }

  getSingle<N extends SlotName>(slot: N): SlotEntry<N> | undefined {
    const list = this.store.get(slot)
    return list?.[0]?.value as SlotEntry<N> | undefined
  }

  getList<N extends SlotName>(slot: N): SlotEntry<N>[] {
    const cacheKey = `list:${slot}`
    const cached = this.snapshotCache.get(cacheKey)
    if (cached && cached.version === this.version) {
      return cached.value as SlotEntry<N>[]
    }
    const items = (this.store.get(slot) ?? []).map((item) => item.value as SlotEntry<N>)
    this.snapshotCache.set(cacheKey, { version: this.version, value: items })
    return items
  }

  getKeyed<N extends SlotName>(slot: N, key: string): SlotEntry<N> | undefined {
    const found = (this.store.get(slot) ?? []).find((item) => item.key === key)
    return found?.value as SlotEntry<N> | undefined
  }

  resolveChain<TInput>(slot: SlotName, input: TInput): ReactNode | null {
    const renderers = this.getList(slot) as unknown as ChainRenderer<TInput>[]
    for (const renderer of renderers) {
      const node = renderer.match(input)
      if (node !== null && node !== undefined) {
        return node
      }
    }
    return null
  }

  countByPlugin(pluginId: string): number {
    let total = 0
    for (const entries of this.store.values()) {
      for (const entry of entries) {
        if (entry.pluginId === pluginId) total += 1
      }
    }
    return total
  }
}

export function useSlotList<N extends SlotName>(registry: SlotsRegistry, slot: N): SlotEntry<N>[] {
  return useSyncExternalStore(
    registry.subscribe,
    () => registry.getList(slot),
    () => registry.getList(slot),
  )
}

export function useSlotSingle<N extends SlotName>(
  registry: SlotsRegistry,
  slot: N,
): SlotEntry<N> | undefined {
  return useSyncExternalStore(
    registry.subscribe,
    () => registry.getSingle(slot),
    () => registry.getSingle(slot),
  )
}

export function useSlotKeyed<N extends SlotName>(
  registry: SlotsRegistry,
  slot: N,
  key: string,
): SlotEntry<N> | undefined {
  return useSyncExternalStore(
    registry.subscribe,
    () => registry.getKeyed(slot, key),
    () => registry.getKeyed(slot, key),
  )
}
