import type {
  AiConfig,
  DocumentSyncResult,
  UserPreferences,
  WisdomDensity,
} from '@zhaojian/shared/types'
import { Button, Card, Input, Notice } from '@zhaojian/ui-primitives'
import { useSlotList } from '@zhaojian/ui-slots'
import type { ReactNode } from 'react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useClientApp } from '../base/context.ts'
import type { ClientPluginHost, ClientPluginLoader } from '../loader/loader.ts'

function SettingsPage() {
  const app = useClientApp()
  const settingsSections = useSlotList(app.slots, 'settings.sections')
  const [ai, setAi] = useState<AiConfig>({
    baseUrl: 'http://127.0.0.1:11434/v1',
    apiKey: '',
    model: '',
  })
  const [prefs, setPrefs] = useState<UserPreferences>(app.store.getSnapshot().preferences)
  const [activeDocsDir, setActiveDocsDir] = useState<string>(app.boot.docsDir)
  const [syncResult, setSyncResult] = useState<{ tone: 'success' | 'danger'; text: string } | null>(
    null,
  )
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  useEffect(() => {
    void app.connection
      .call<{ ai: AiConfig; preferences: UserPreferences; docsDir: string }>('settings.get')
      .then((res) => {
        setAi(res.ai)
        setPrefs(res.preferences)
        setActiveDocsDir(res.docsDir)
      })
  }, [app])

  const onTest = async () => {
    setTestResult(null)
    try {
      const res = await app.connection.call<{ ok: boolean; message: string }>(
        'ai.testConnection',
        ai,
      )
      setTestResult(res)
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : String(err) })
    }
  }

  const onSave = async () => {
    setSavedMsg(null)
    try {
      const res = await app.connection.call<{
        ai: AiConfig
        preferences: UserPreferences
        docsDir: string
      }>('settings.save', { ai, preferences: prefs })
      app.store.updatePreferencesLocal(res.preferences)
      setActiveDocsDir(res.docsDir)
      setSavedMsg('已保存到本机 config/cordis.patch.yml')
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const onSyncDocs = async () => {
    setSyncResult(null)
    try {
      const res = await app.connection.call<DocumentSyncResult>('docs.sync', {})
      setActiveDocsDir(res.userDocsDir)
      setSyncResult({
        tone: 'success',
        text: `文档索引已同步：共 ${res.total} 篇 Markdown（新增/更新 ${res.updated}，清理 ${res.removed}）。`,
      })
    } catch (err) {
      setSyncResult({
        tone: 'danger',
        text: `刷新文档索引失败：${err instanceof Error ? err.message : String(err)}`,
      })
    }
  }

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '20px' }}>设置与模型连接</h2>
        <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--zj-muted)' }}>
          支持任意 OpenAI 兼容端点（本机 Ollama / LM Studio 或云端模型 API），配置仅保存在本机。
        </p>
      </div>

      <Card title="AI 模型配置" subtitle="默认地址指向本机 Ollama (http://127.0.0.1:11434/v1)">
        <div style={{ display: 'grid', gap: '12px' }}>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="ai-base-url">Base URL</label>
            <Input
              id="ai-base-url"
              value={ai.baseUrl}
              onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })}
              placeholder="http://127.0.0.1:11434/v1"
            />
          </div>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="ai-api-key">API Key（本机 Ollama 可留空）</label>
            <Input
              id="ai-api-key"
              type="password"
              value={ai.apiKey}
              onChange={(e) => setAi({ ...ai, apiKey: e.target.value })}
              placeholder="sk-..."
            />
          </div>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="ai-model">模型名称</label>
            <Input
              id="ai-model"
              value={ai.model}
              onChange={(e) => setAi({ ...ai, model: e.target.value })}
              placeholder="例如 qwen2.5:14b / deepseek-chat / gpt-4o-mini"
            />
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <Button variant="secondary" onClick={() => void onTest()}>
              测试连接
            </Button>
            <Button onClick={() => void onSave()}>保存配置</Button>
          </div>
          {testResult && (
            <Notice tone={testResult.ok ? 'success' : 'danger'}>{testResult.message}</Notice>
          )}
        </div>
      </Card>

      <Card title="无压体验偏好" subtitle="所有选项均可随时调整，绝无打卡或催促提醒">
        <div style={{ display: 'grid', gap: '12px' }}>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="pref-nickname">称呼（选填）</label>
            <Input
              id="pref-nickname"
              value={prefs.nickname}
              onChange={(e) => setPrefs({ ...prefs, nickname: e.target.value })}
              placeholder="怎么称呼你？"
            />
          </div>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="pref-wisdom-density">佛学智慧映照浓度</label>
            <select
              id="pref-wisdom-density"
              value={prefs.wisdomDensity}
              onChange={(e) =>
                setPrefs({ ...prefs, wisdomDensity: e.target.value as WisdomDensity })
              }
              style={{
                padding: '9px 12px',
                borderRadius: '10px',
                border: '1px solid var(--zj-border)',
                background: 'var(--zj-surface)',
                color: 'var(--zj-text)',
              }}
            >
              <option value="gentle">柔和白话</option>
              <option value="insight">点睛映照（默认）</option>
              <option value="zen">深入禅观</option>
            </select>
          </div>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="pref-question-limit">
              随心问每日最多提问数（0 = 只倾听不提问，最多 5 问）
            </label>
            <Input
              id="pref-question-limit"
              type="number"
              min={0}
              max={5}
              value={prefs.dailyQuestionLimit}
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  dailyQuestionLimit: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                })
              }
            />
          </div>
          <div>
            <Button onClick={() => void onSave()}>保存偏好</Button>
          </div>
          {savedMsg && <Notice tone="success">{savedMsg}</Notice>}
        </div>
      </Card>

      <Card
        title="用户文档目录（Markdown 真相源）"
        subtitle="可直接指向本机已有的日记/笔记文件夹（原地映射为 user/ 空间，不拷贝、零侵入）；插件产出统一隔离在 docs/plugins/<plugin-id>/"
      >
        <div style={{ display: 'grid', gap: '12px' }}>
          <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
            <label htmlFor="pref-docs-dir">用户文档目录路径（支持绝对路径或 ~/ 开头）</label>
            <Input
              id="pref-docs-dir"
              value={prefs.docsDir}
              onChange={(e) => setPrefs({ ...prefs, docsDir: e.target.value })}
              placeholder={`${app.boot.homeDir}/docs/user`}
            />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--zj-muted)' }}>
            当前生效目录：<code>{activeDocsDir}</code>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Button onClick={() => void onSave()}>保存文档目录</Button>
            <Button variant="secondary" onClick={() => void onSyncDocs()}>
              刷新文档索引
            </Button>
          </div>
          {syncResult && <Notice tone={syncResult.tone}>{syncResult.text}</Notice>}
        </div>
      </Card>

      {settingsSections.map((section) => {
        const SectionComp = section.component
        return <SectionComp key={section.id} />
      })}
    </div>
  )
}

function OnboardingOverlay({ children }: { children: ReactNode }) {
  const app = useClientApp()
  const state = useSyncExternalStore(
    app.store.subscribe,
    app.store.getSnapshot,
    app.store.getSnapshot,
  )
  const [dismissed, setDismissed] = useState(state.preferences.onboardingCompleted)

  const finishOnboarding = async (goSettings: boolean) => {
    setDismissed(true)
    const next = { ...state.preferences, onboardingCompleted: true }
    app.store.updatePreferencesLocal(next)
    await app.connection.call('settings.save', { preferences: next })
    if (goSettings) app.store.navigate('/settings')
  }

  return (
    <>
      {children}
      {!dismissed && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(39, 37, 34, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 50,
          }}
        >
          <Card
            title="欢迎来到「照见」"
            subtitle="30 秒轻松了解，随时可跳过"
            style={{ maxWidth: '460px', width: '100%' }}
          >
            <p style={{ margin: '0 0 12px', fontSize: '14px', lineHeight: 1.7 }}>
              这里没有打卡连胜、没有未完成待办。想起来时点一下心情，想聊时打开随心记说两句——
              <strong>不需要每天都来，也不需要写什么。</strong>
            </p>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: 'var(--zj-muted)' }}>
              所有配置与数据 100% 留在本机（SQLite 存结构化记录，Markdown
              存长文日记）。建议先配置本机 Ollama 或常用模型 API。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <Button variant="ghost" onClick={() => void finishOnboarding(false)}>
                先随便看看
              </Button>
              <Button onClick={() => void finishOnboarding(true)}>去配置模型</Button>
            </div>
          </Card>
        </div>
      )}
    </>
  )
}

export function registerSettingsAndOnboarding(loader: ClientPluginLoader) {
  loader.mountSystemPlugin('core.settings', (host: ClientPluginHost) => {
    host.ctx.effect(() =>
      host.slots.registerList('sidebar.nav', 'core.settings', {
        id: 'nav.settings',
        label: '设置',
        route: '/settings',
        order: 95,
      }),
    )
    host.ctx.effect(() =>
      host.slots.registerKeyed('page.routes', 'core.settings', '/settings', {
        route: '/settings',
        title: '设置',
        component: SettingsPage,
      }),
    )
    host.ctx.effect(() =>
      host.slots.registerHoc('shell.overlay', 'core.settings', {
        id: 'overlay.onboarding',
        order: 10,
        wrapper: OnboardingOverlay,
      }),
    )
  })
}
