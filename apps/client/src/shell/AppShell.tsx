import { Card } from '@zhaojian/ui-primitives'
import { useSlotKeyed, useSlotList, useSlotSingle } from '@zhaojian/ui-slots'
import type { ReactNode } from 'react'
import { useSyncExternalStore } from 'react'
import type { ClientAppHandle } from '../base/context.ts'

export function AppShell({ app }: { app: ClientAppHandle }) {
  const state = useSyncExternalStore(
    app.store.subscribe,
    app.store.getSnapshot,
    app.store.getSnapshot,
  )
  const Brand = useSlotSingle(app.slots, 'shell.brand')
  const navItems = useSlotList(app.slots, 'sidebar.nav')
  const homeWidgets = useSlotList(app.slots, 'home.widgets')
  const activeRoute = useSlotKeyed(app.slots, 'page.routes', state.currentRoute)
  const overlays = useSlotList(app.slots, 'shell.overlay')

  const mainContent: ReactNode =
    state.currentRoute === '/' ? (
      <div style={{ display: 'grid', gap: '16px' }}>
        <header style={{ marginBottom: '4px' }}>
          <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 600 }}>
            {state.preferences.nickname ? `${state.preferences.nickname}，此刻安好` : '照见 · 此刻'}
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--zj-muted)' }}>
            不需要每天都来，也不需要写什么。想点一下心情或轻聊几句时，随时都在。
          </p>
        </header>

        {homeWidgets.length === 0 ? (
          <Card title="极简画布就绪" subtitle="当前首页由 Cordis 双端插槽动态装配">
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)', lineHeight: 1.6 }}>
              当前暂无挂载到 <code>home.widgets</code>{' '}
              的业务卡片。你可以前往左侧「插件中心」启用插件， 或在 M1.2
              中挂载心情与随心记核心插件。
            </p>
          </Card>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '16px',
            }}
          >
            {homeWidgets.map((w) => {
              const Comp = w.component
              return <Comp key={w.id} />
            })}
          </div>
        )}
      </div>
    ) : activeRoute ? (
      <activeRoute.component />
    ) : (
      <Card title="页面未挂载">
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--zj-muted)' }}>
          未找到路由 <code>{state.currentRoute}</code> 对应的插件页面。
        </p>
      </Card>
    )

  let shellNode: ReactNode = (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--zj-bg)' }}>
      <aside
        style={{
          width: '224px',
          padding: '20px 14px',
          borderRight: '1px solid var(--zj-border)',
          background: 'var(--zj-surface)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ padding: '4px 8px' }}>
          {Brand ? (
            <Brand />
          ) : (
            <div>
              <div style={{ fontSize: '18px', fontWeight: 700, letterSpacing: '1px' }}>照见</div>
              <div style={{ fontSize: '12px', color: 'var(--zj-muted)', marginTop: '2px' }}>
                觉察与解脱 · V1
              </div>
            </div>
          )}
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <button
            type="button"
            onClick={() => app.store.navigate('/')}
            style={{
              textAlign: 'left',
              padding: '9px 12px',
              borderRadius: '10px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '14px',
              fontWeight: state.currentRoute === '/' ? 600 : 400,
              background: state.currentRoute === '/' ? 'var(--zj-accent-soft)' : 'transparent',
              color: state.currentRoute === '/' ? 'var(--zj-accent)' : 'var(--zj-text)',
            }}
          >
            此刻首页
          </button>

          {navItems.map((item) => {
            const active = state.currentRoute === item.route
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => app.store.navigate(item.route)}
                style={{
                  textAlign: 'left',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: active ? 600 : 400,
                  background: active ? 'var(--zj-accent-soft)' : 'transparent',
                  color: active ? 'var(--zj-accent)' : 'var(--zj-text)',
                }}
              >
                {item.label}
              </button>
            )
          })}
        </nav>
      </aside>

      <main style={{ flex: 1, padding: '28px 36px', maxWidth: '980px' }}>{mainContent}</main>
    </div>
  )

  for (let i = overlays.length - 1; i >= 0; i -= 1) {
    const overlay = overlays[i]
    if (!overlay) continue
    const Wrapper = overlay.wrapper
    shellNode = <Wrapper key={overlay.id}>{shellNode}</Wrapper>
  }

  return shellNode
}
