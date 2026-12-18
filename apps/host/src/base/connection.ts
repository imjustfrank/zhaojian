import type { StreamChunk } from '@zhaojian/shared/types'
import { type Context, Service } from 'cordis'

export type UnaryHandler = (params: unknown) => Promise<unknown> | unknown
export type StreamHandler = (params: unknown) => AsyncGenerator<StreamChunk, void, void>

/**
 * Cordis-managed dynamic RPC & Stream registry (inspired by dsh ctx.connection).
 * Every registered RPC is bound to the caller fiber's ctx.effect for O(1) LIFO hot-unmount.
 */
export class ConnectionService extends Service {
  private readonly unaryHandlers = new Map<string, { pluginId: string; handler: UnaryHandler }>()
  private readonly streamHandlers = new Map<string, { pluginId: string; handler: StreamHandler }>()

  constructor(ctx: Context) {
    super(ctx, 'connection')
  }

  registerRpc(callerCtx: Context, pluginId: string, method: string, handler: UnaryHandler): void {
    if (this.unaryHandlers.has(method)) {
      const owner = this.unaryHandlers.get(method)?.pluginId ?? 'unknown'
      throw new Error(`RPC "${method}" 已被 "${owner}" 注册，拒绝 "${pluginId}" 覆盖。`)
    }
    callerCtx.effect(() => {
      this.unaryHandlers.set(method, { pluginId, handler })
      return () => {
        if (this.unaryHandlers.get(method)?.pluginId === pluginId) {
          this.unaryHandlers.delete(method)
        }
      }
    })
  }

  registerStream(
    callerCtx: Context,
    pluginId: string,
    method: string,
    handler: StreamHandler,
  ): void {
    if (this.streamHandlers.has(method)) {
      const owner = this.streamHandlers.get(method)?.pluginId ?? 'unknown'
      throw new Error(`Stream RPC "${method}" 已被 "${owner}" 注册，拒绝 "${pluginId}" 覆盖。`)
    }
    callerCtx.effect(() => {
      this.streamHandlers.set(method, { pluginId, handler })
      return () => {
        if (this.streamHandlers.get(method)?.pluginId === pluginId) {
          this.streamHandlers.delete(method)
        }
      }
    })
  }

  hasRpc(method: string): boolean {
    return this.unaryHandlers.has(method)
  }

  listRpcMethods(): string[] {
    return [...this.unaryHandlers.keys()].sort()
  }

  async invokeUnary(method: string, params: unknown): Promise<unknown> {
    const entry = this.unaryHandlers.get(method)
    if (!entry) {
      throw new Error(`未找到已注册的 RPC 方法: ${method}`)
    }
    return await entry.handler(params)
  }

  async *invokeStream(method: string, params: unknown): AsyncGenerator<StreamChunk, void, void> {
    const entry = this.streamHandlers.get(method)
    if (!entry) {
      yield { type: 'error', error: `未找到已注册的 Stream RPC 方法: ${method}` }
      return
    }
    try {
      for await (const chunk of entry.handler(params)) {
        yield chunk
      }
    } catch (err) {
      yield { type: 'error', error: err instanceof Error ? err.message : String(err) }
    }
  }
}
