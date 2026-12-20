import type { Context } from 'cordis'

export interface DemoEchoConfig {
  greeting?: string | undefined
}

export const name = 'demo.echo'
export const inject = ['connection']

/**
 * 后端 Cordis 插件标准 TS 参考样板：
 * 注册 demo.echo RPC，热禁用或卸载时由 Fiber ctx.effect 自动按 LIFO 注销。
 */
export function apply(ctx: Context, config: DemoEchoConfig): void {
  ctx.connection.registerRpc(ctx, 'demo.echo', 'demo.echo', (params) => ({
    greeting: config.greeting ?? '此刻念起，即得照见。',
    received: params,
    timestamp: Date.now(),
  }))
}
