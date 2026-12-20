export const name = 'demo.echo'
export const inject = ['connection']

/**
 * 后端 Cordis 插件：注册 demo.echo RPC，卸载时由 ctx.effect 自动注销。
 * @param {import('cordis').Context} ctx
 * @param {{ greeting?: string }} config
 */
export function apply(ctx, config) {
  ctx.connection.registerRpc(ctx, 'demo.echo', 'demo.echo', (params) => ({
    greeting: config.greeting ?? '此刻念起，即得照见。',
    received: params,
    timestamp: Date.now(),
  }))
}
