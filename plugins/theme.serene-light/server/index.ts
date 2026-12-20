import type { PluginRuntimeInfo } from '@zhaojian/shared/types'
import type { Context } from 'cordis'

export const THEME_VARIANT_IDS = ['serene-light', 'warm-sand', 'mist-blue', 'serene-dark'] as const

export type ThemeVariantId = (typeof THEME_VARIANT_IDS)[number]

export interface ThemeSereneLightConfig {
  variant?: string | undefined
}

export interface ThemeSereneLightInfo {
  id: 'theme.serene-light'
  title: string
  variant: ThemeVariantId
  privacyLevel: 'LOCAL_ONLY'
  tokenCount: number
}

export interface ThemeSetVariantResult {
  variant: ThemeVariantId
  plugin?: PluginRuntimeInfo | undefined
}

export const name = 'theme.serene-light'
export const inject = {
  required: ['connection'],
  optional: ['pluginManager'],
}

const SERENE_LIGHT_TOKEN_COUNT = 14

function normalizeVariant(input: unknown): ThemeVariantId {
  if (typeof input === 'string' && (THEME_VARIANT_IDS as readonly string[]).includes(input)) {
    return input as ThemeVariantId
  }
  return 'serene-light'
}

/**
 * 后端 Cordis 插件：
 * 注册 theme.serene-light.info 与 theme.serene-light.setVariant RPC，
 * 支持查询与持久化主题变体至本机 vault/cordis.patch.yml，
 * 热禁用或卸载时由 Fiber ctx.effect 自动注销。
 */
export function apply(ctx: Context, config?: ThemeSereneLightConfig): void {
  let activeVariant: ThemeVariantId = normalizeVariant(config?.variant)

  ctx.connection.registerRpc(
    ctx,
    'theme.serene-light',
    'theme.serene-light.info',
    (): ThemeSereneLightInfo => ({
      id: 'theme.serene-light',
      title: '温润浅色主题',
      variant: activeVariant,
      privacyLevel: 'LOCAL_ONLY',
      tokenCount: SERENE_LIGHT_TOKEN_COUNT,
    }),
  )

  ctx.connection.registerRpc(
    ctx,
    'theme.serene-light',
    'theme.serene-light.setVariant',
    (params): ThemeSetVariantResult => {
      const candidate =
        params && typeof params === 'object' ? (params as { variant?: unknown }).variant : undefined
      if (
        typeof candidate !== 'string' ||
        !(THEME_VARIANT_IDS as readonly string[]).includes(candidate)
      ) {
        throw new Error(`不支持的主题变体: ${String(candidate)}`)
      }
      activeVariant = candidate as ThemeVariantId
      const plugin = ctx.pluginManager?.updatePluginConfig('theme.serene-light', {
        variant: activeVariant,
      })
      return { variant: activeVariant, plugin }
    },
  )
}
