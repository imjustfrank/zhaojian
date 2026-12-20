import type { ClientPluginHost } from '@zhaojian/client/plugin'
import type { PluginRuntimeInfo } from '@zhaojian/shared/types'
import { Badge, Card, Notice } from '@zhaojian/ui-primitives'
import { useState, useSyncExternalStore } from 'react'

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

export type ThemeTokenMap = Record<keyof typeof SERENE_LIGHT_TOKENS, string>
export type ThemeVariantId = 'serene-light' | 'warm-sand' | 'mist-blue' | 'serene-dark'

export interface ThemePreset {
  id: ThemeVariantId
  name: string
  description: string
  tokens: ThemeTokenMap
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'serene-light',
    name: '宣纸浅白',
    description: '纸墨暖灰与静谧草木绿（默认）',
    tokens: SERENE_LIGHT_TOKENS,
  },
  {
    id: 'warm-sand',
    name: '暖杏素笺',
    description: '温润日光杏色与陶土棕调',
    tokens: {
      '--zj-bg': '#f6efe6',
      '--zj-surface': '#fdfaf5',
      '--zj-surface-subtle': '#eee4d6',
      '--zj-text': '#2d251e',
      '--zj-muted': '#7c6e60',
      '--zj-border': '#e4d6c4',
      '--zj-accent': '#9b6b43',
      '--zj-accent-hover': '#825734',
      '--zj-accent-soft': '#f3e7da',
      '--zj-success': '#4a7c59',
      '--zj-warn': '#b57b2a',
      '--zj-danger': '#b54b45',
      '--zj-radius': '12px',
      '--zj-shadow': '0 2px 12px rgba(45, 37, 30, 0.06)',
    },
  },
  {
    id: 'mist-blue',
    name: '青岚素墨',
    description: '淡雅山岚灰蓝与澄明纸白',
    tokens: {
      '--zj-bg': '#f2f5f7',
      '--zj-surface': '#ffffff',
      '--zj-surface-subtle': '#e8eef2',
      '--zj-text': '#1f2933',
      '--zj-muted': '#647482',
      '--zj-border': '#d8e1e8',
      '--zj-accent': '#4f6f86',
      '--zj-accent-hover': '#3e5a6f',
      '--zj-accent-soft': '#e4edf3',
      '--zj-success': '#3e7b58',
      '--zj-warn': '#b07d32',
      '--zj-danger': '#b54b45',
      '--zj-radius': '12px',
      '--zj-shadow': '0 2px 12px rgba(31, 41, 51, 0.05)',
    },
  },
  {
    id: 'serene-dark',
    name: '静夜墨纸',
    description: '低对比深墨夜间护眼配色',
    tokens: {
      '--zj-bg': '#1c1b19',
      '--zj-surface': '#252320',
      '--zj-surface-subtle': '#2e2b27',
      '--zj-text': '#e9e5dc',
      '--zj-muted': '#a59e92',
      '--zj-border': '#3a3630',
      '--zj-accent': '#7fa38c',
      '--zj-accent-hover': '#92b49e',
      '--zj-accent-soft': '#2b3830',
      '--zj-success': '#6ea884',
      '--zj-warn': '#d4a259',
      '--zj-danger': '#d4746e',
      '--zj-radius': '12px',
      '--zj-shadow': '0 2px 14px rgba(0, 0, 0, 0.28)',
    },
  },
]

interface SavedInlineToken {
  prop: string
  value: string
  priority: string
}

function resolvePreset(variant: unknown): ThemePreset {
  if (typeof variant === 'string') {
    const found = THEME_PRESETS.find((preset) => preset.id === variant)
    if (found) return found
  }
  return THEME_PRESETS[0] as ThemePreset
}

function applyPresetToRoot(root: HTMLElement, preset: ThemePreset): void {
  for (const [prop, value] of Object.entries(preset.tokens)) {
    root.style.setProperty(prop, value)
  }
  root.setAttribute(THEME_ATTRIBUTE, preset.id)
}

/**
 * 前端 Cordis 插件：
 * 1. 通过 host.ctx.effect 将当前主题 CSS 令牌注入 document.documentElement，
 *    并在插件禁用/卸载时 100% 还原此前的行内样式与属性，做到零残留；
 * 2. 向 settings.sections 插槽挂载「外观主题」切换面板，支持即时预览与本机持久化。
 */
export function apply(host: ClientPluginHost): void {
  const savedVariant = host.store.listPlugins().find((p) => p.id === id)?.config?.variant
  let currentPreset = resolvePreset(savedVariant)
  const listeners = new Set<() => void>()

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getSnapshot = (): ThemePreset => currentPreset
  const setPreset = (next: ThemePreset): void => {
    currentPreset = next
    if (typeof document !== 'undefined' && document.documentElement) {
      applyPresetToRoot(document.documentElement, next)
    }
    for (const listener of listeners) {
      listener()
    }
  }

  host.ctx.effect(() => {
    if (typeof document === 'undefined' || !document.documentElement) {
      return () => {}
    }

    const root = document.documentElement
    const previousTokens: SavedInlineToken[] = []
    const previousThemeAttr = root.getAttribute(THEME_ATTRIBUTE)

    for (const prop of Object.keys(SERENE_LIGHT_TOKENS)) {
      previousTokens.push({
        prop,
        value: root.style.getPropertyValue(prop),
        priority: root.style.getPropertyPriority(prop),
      })
    }
    applyPresetToRoot(root, currentPreset)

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

  function ThemeSwitcherSection() {
    const active = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
    const [busyVariant, setBusyVariant] = useState<ThemeVariantId | null>(null)
    const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
      null,
    )

    const onSelect = async (preset: ThemePreset) => {
      const previous = active
      setPreset(preset)
      setBusyVariant(preset.id)
      setFeedback(null)
      try {
        const res = await host.connection.call<{
          variant: ThemeVariantId
          plugin?: PluginRuntimeInfo | undefined
        }>('theme.serene-light.setVariant', { variant: preset.id })
        if (res.plugin) {
          host.store.replacePlugin(res.plugin)
        }
        setFeedback({ tone: 'success', text: `已切换为「${preset.name}」并保存至本机配置。` })
      } catch (err) {
        setPreset(previous)
        setFeedback({
          tone: 'danger',
          text: `切换主题失败：${err instanceof Error ? err.message : String(err)}`,
        })
      } finally {
        setBusyVariant(null)
      }
    }

    return (
      <Card title="外观主题" subtitle="由「温润浅色主题」插件提供，切换即刻生效并保存在本机">
        <div style={{ display: 'grid', gap: '12px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '10px',
            }}
          >
            {THEME_PRESETS.map((preset) => {
              const selected = active.id === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busyVariant !== null}
                  onClick={() => void onSelect(preset)}
                  aria-pressed={selected}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: selected ? '2px solid var(--zj-accent)' : '1px solid var(--zj-border)',
                    background: selected ? 'var(--zj-accent-soft)' : 'var(--zj-surface)',
                    color: 'var(--zj-text)',
                    cursor: busyVariant !== null ? 'wait' : 'pointer',
                    display: 'grid',
                    gap: '8px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 600 }}>{preset.name}</span>
                    {selected && <Badge tone="success">当前</Badge>}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    {[
                      preset.tokens['--zj-bg'],
                      preset.tokens['--zj-surface'],
                      preset.tokens['--zj-accent'],
                      preset.tokens['--zj-text'],
                    ].map((color, idx) => (
                      <span
                        key={`${preset.id}-swatch-${idx}`}
                        style={{
                          width: '16px',
                          height: '16px',
                          borderRadius: '999px',
                          background: color,
                          border: '1px solid rgba(128, 128, 128, 0.35)',
                          display: 'inline-block',
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--zj-muted)', lineHeight: 1.4 }}>
                    {preset.description}
                  </div>
                </button>
              )
            })}
          </div>
          {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}
        </div>
      </Card>
    )
  }

  host.ctx.effect(() =>
    host.slots.registerList('settings.sections', id, {
      id: 'settings.theme-serene-light',
      title: '外观主题',
      order: 15,
      component: ThemeSwitcherSection,
    }),
  )
}
