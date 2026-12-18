import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { SlotsRegistry } from '../src/index.ts'

const BrandA = () => null
const BrandB = () => null
const DemoPage = () => null
const OverlayWrapper = ({ children }: { children: ReactNode }) => children

describe('@zhaojian/ui-slots 5 类强类型插槽内核', () => {
  it('single 独占槽阻止冲突注册并在 dispose 后释放槽位', () => {
    const registry = new SlotsRegistry()

    const disposeA = registry.registerSingle('shell.brand', 'plugin.a', BrandA)
    expect(registry.getSingle('shell.brand')).toBe(BrandA)
    expect(() => registry.registerSingle('shell.brand', 'plugin.b', BrandB)).toThrow('已被插件')

    disposeA()
    expect(registry.getSingle('shell.brand')).toBeUndefined()
    const disposeB = registry.registerSingle('shell.brand', 'plugin.b', BrandB)
    expect(registry.getSingle('shell.brand')).toBe(BrandB)
    disposeB()
  })

  it('list 有序槽按 order 排序并在注销后零残留', () => {
    const registry = new SlotsRegistry()
    const d1 = registry.registerList('sidebar.nav', 'plugin.b', {
      id: 'b',
      label: '插件B',
      route: '/b',
      order: 20,
    })
    const d2 = registry.registerList('sidebar.nav', 'plugin.a', {
      id: 'a',
      label: '插件A',
      route: '/a',
      order: 10,
    })

    expect(registry.getList('sidebar.nav').map((x) => x.id)).toEqual(['a', 'b'])
    d2()
    expect(registry.getList('sidebar.nav').map((x) => x.id)).toEqual(['b'])
    expect(registry.countByPlugin('plugin.a')).toBe(0)
    d1()
    expect(registry.getList('sidebar.nav')).toEqual([])
  })

  it('keyed 路由槽按键分发且阻止重复 key 覆盖', () => {
    const registry = new SlotsRegistry()
    const dispose = registry.registerKeyed('page.routes', 'plugin.a', '/demo', {
      route: '/demo',
      title: '示例页',
      component: DemoPage,
    })

    expect(registry.getKeyed('page.routes', '/demo')?.title).toBe('示例页')
    expect(() =>
      registry.registerKeyed('page.routes', 'plugin.b', '/demo', {
        route: '/demo',
        title: '冲突页',
        component: DemoPage,
      }),
    ).toThrow('占用')

    dispose()
    expect(registry.getKeyed('page.routes', '/demo')).toBeUndefined()
  })

  it('chain 职责链按序匹配并在首个命中处短路返回', () => {
    const registry = new SlotsRegistry()
    const d1 = registry.registerChain('chat.message-renderer', 'plugin.excerpt', {
      id: 'excerpt',
      order: 10,
      match: (msg) => (msg === 'excerpt' ? 'EXCERPT_NODE' : null),
    })
    const d2 = registry.registerChain('chat.message-renderer', 'plugin.fallback', {
      id: 'default',
      order: 100,
      match: () => 'DEFAULT_NODE',
    })

    expect(registry.resolveChain('chat.message-renderer', 'excerpt')).toBe('EXCERPT_NODE')
    expect(registry.resolveChain('chat.message-renderer', 'normal')).toBe('DEFAULT_NODE')
    d1()
    expect(registry.resolveChain('chat.message-renderer', 'excerpt')).toBe('DEFAULT_NODE')
    d2()
  })

  it('hoc 浮层槽支持按顺序注册与精准卸载', () => {
    const registry = new SlotsRegistry()
    const dispose = registry.registerHoc('shell.overlay', 'plugin.guide', {
      id: 'guide',
      order: 5,
      wrapper: OverlayWrapper,
    })

    expect(registry.getList('shell.overlay')).toHaveLength(1)
    dispose()
    expect(registry.getList('shell.overlay')).toHaveLength(0)
  })
})
