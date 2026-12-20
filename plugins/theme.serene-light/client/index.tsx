import type { ClientPluginHost } from '@zhaojian/client/plugin'

export const id = 'theme.serene-light'

export const THEME_ATTRIBUTE = 'data-zj-theme'
export const THEME_VARIANT = 'serene-light'

/**
 * 与 packages/ui-primitives/src/tokens.css 严格对齐的温润浅色主题 CSS 变量令牌。
 */
export const SERENE_LIGHT_TOKENS = {
  '--zj-bg': '#f7f5f0',
  '--zj-surface': '#ffffff',
  '--zj-surface-subtle': '#f1ede4',
  '--zj-text': '#272522',
  '--zj-muted': '#767067',
  '--zj-border': '#e6dfd3',
  '--zj-accent': '#5e7c6a',
  '--zj-accent-hover': '#4c6857',
  '--zj-accent-soft': '#e8f0eb',
  '--zj-success': '#3e7b58',
  '--zj-warn': '#b07d32',
  '--zj-danger': '#b54b45',
  '--zj-radius': '12px',
  '--zj-shadow': '0 2px 12px rgba(39, 37, 34, 0.05)',
} as const satisfies Record<string, string>

interface SavedInlineToken {
  prop: string
  value: string
  priority: string
}

/**
 * 前端 Cordis 插件：
 * 通过 host.ctx.effect 将温润浅色 CSS 令牌注入 document.documentElement，
 * 并在插件禁用/卸载时 100% 还原此前的行内样式与属性，做到零残留。
 */
export function apply(host: ClientPluginHost): void {
  host.ctx.effect(() => {
    if (typeof document === 'undefined' || !document.documentElement) {
      return () => {}
    }

    const root = document.documentElement
    const previousTokens: SavedInlineToken[] = []
    const previousThemeAttr = root.getAttribute(THEME_ATTRIBUTE)

    for (const [prop, value] of Object.entries(SERENE_LIGHT_TOKENS)) {
      previousTokens.push({
        prop,
        value: root.style.getPropertyValue(prop),
        priority: root.style.getPropertyPriority(prop),
      })
      root.style.setProperty(prop, value)
    }
    root.setAttribute(THEME_ATTRIBUTE, THEME_VARIANT)

    return () => {
      for (const prev of previousTokens) {
        if (prev.value !== '') {
          root.style.setProperty(prev.prop, prev.value, prev.priority)
        } else {
          root.style.removeProperty(prev.prop)
        }
      }
      if (previousThemeAttr !== null) {
        root.setAttribute(THEME_ATTRIBUTE, previousThemeAttr)
      } else {
        root.removeAttribute(THEME_ATTRIBUTE)
      }
    }
  })
}
