import type { Context } from 'cordis'

export interface ThemeSereneLightConfig {
  variant?: string | undefined
}

export interface ThemeSereneLightInfo {
  id: 'theme.serene-light'
  title: string
  variant: string
  privacyLevel: 'LOCAL_ONLY'
  tokenCount: number
}

export const name = 'theme.serene-light'
export const inject = ['connection']

const SERENE_LIGHT_TOKEN_COUNT = 14

/**
 * 后端 Cordis 插件：
 * 注册 theme.serene-light.info RPC 返回默认温润浅色主题元信息，
 * 热禁用或卸载时由 Fiber ctx.effect 自动注销。
 */
export function apply(ctx: Context, config?: ThemeSereneLightConfig): void {
  const variant = config?.variant ?? 'serene-light'
  ctx.connection.registerRpc(
    ctx,
    'theme.serene-light',
    'theme.serene-light.info',
    (): ThemeSereneLightInfo => ({
      id: 'theme.serene-light',
      title: '温润浅色主题',
      variant,
      privacyLevel: 'LOCAL_ONLY',
      tokenCount: SERENE_LIGHT_TOKEN_COUNT,
    }),
  )
}
