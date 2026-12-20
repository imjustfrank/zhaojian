import type { PluginRuntimeInfo } from '@zhaojian/shared/types'
import { Badge, Button, Card, Notice } from '@zhaojian/ui-primitives'
import { useRef, useState, useSyncExternalStore } from 'react'
import { useClientApp } from '../base/context.ts'
import type { ClientPluginHost, ClientPluginLoader } from '../loader/loader.ts'

function statusTone(status: PluginRuntimeInfo['status']) {
  if (status === 'ACTIVE') return 'success' as const
  if (status === 'ERROR_ISOLATED') return 'danger' as const
  if (status === 'PENDING' || status === 'LOADING') return 'warn' as const
  return 'neutral' as const
}

function PluginCenterPage() {
  const app = useClientApp()
  const state = useSyncExternalStore(
    app.store.subscribe,
    app.store.getSnapshot,
    app.store.getSnapshot,
  )
  const togglingRef = useRef(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [toggleError, setToggleError] = useState<{ pluginId: string; message: string } | null>(null)

  const onToggle = async (plugin: PluginRuntimeInfo) => {
    if (togglingRef.current) return
    togglingRef.current = true
    setBusyId(plugin.id)
    setToggleError((prev) => (prev?.pluginId === plugin.id ? null : prev))
    try {
      await app.togglePlugin(plugin.id, !plugin.enabled)
    } catch (err) {
      setToggleError({
        pluginId: plugin.id,
        message: err instanceof Error ? err.message : String(err),
      })
    } finally {
      togglingRef.current = false
      setBusyId(null)
    }
  }

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '20px' }}>插件中心</h2>
        <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--zj-muted)' }}>
          双端 Cordis v4 同构运行。热启停免重启、自动按 LIFO 回收前后端副作用；变更持久化至{' '}
          <code>config/cordis.patch.yml</code>。
        </p>
      </div>

      {state.plugins.length === 0 ? (
        <Card title="尚未发现插件">
          <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)' }}>
            当前统一插件目录 <code>plugins/</code> 下暂无已注册插件。
          </p>
        </Card>
      ) : (
        state.plugins.map((plugin) => (
          <Card
            key={plugin.id}
            title={`${plugin.title} (${plugin.id})`}
            subtitle={plugin.description ?? `来源: ${plugin.source} · v${plugin.version}`}
            action={
              <Button
                size="sm"
                variant={plugin.enabled ? 'secondary' : 'primary'}
                disabled={busyId !== null}
                style={{ minWidth: '76px' }}
                onClick={() => void onToggle(plugin)}
              >
                {busyId === plugin.id ? '切换中...' : plugin.enabled ? '热禁用' : '热启用'}
              </Button>
            }
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
              <Badge tone={statusTone(plugin.status)}>{plugin.status}</Badge>
              <Badge tone={plugin.privacyLevel === 'LOCAL_ONLY' ? 'warn' : 'neutral'}>
                {plugin.privacyLevel}
              </Badge>
              {plugin.permissions.map((perm) => (
                <Badge key={perm}>{perm}</Badge>
              ))}
            </div>
            {plugin.errorMessage && (
              <div style={{ marginTop: '10px' }}>
                <Notice tone="danger">故障隔离原因：{plugin.errorMessage}</Notice>
              </div>
            )}
            {toggleError?.pluginId === plugin.id && (
              <div style={{ marginTop: '10px' }}>
                <Notice tone="danger">切换失败：{toggleError.message}</Notice>
              </div>
            )}
          </Card>
        ))
      )}
    </div>
  )
}

export function registerPluginCenter(loader: ClientPluginLoader) {
  loader.mountSystemPlugin('core.plugin-center', (host: ClientPluginHost) => {
    host.ctx.effect(() =>
      host.slots.registerList('sidebar.nav', 'core.plugin-center', {
        id: 'nav.plugins',
        label: '插件中心',
        route: '/plugins',
        order: 90,
      }),
    )
    host.ctx.effect(() =>
      host.slots.registerKeyed('page.routes', 'core.plugin-center', '/plugins', {
        route: '/plugins',
        title: '插件中心',
        component: PluginCenterPage,
      }),
    )
  })
}
