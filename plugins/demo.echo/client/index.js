/**
 * 前端 Cordis 插件：直接复用宿主 window.__ZJ_PLATFORM__ 暴露的唯一 React 与 ui-primitives 单例，
 * 无需外部构建即可往首页 home.widgets 注册温润卡片，禁用时自动 LIFO 销毁。
 */
export function apply(host) {
  const platform = window.__ZJ_PLATFORM__
  if (!platform) return
  const React = platform.react
  const { Button, Card } = platform['@zhaojian/ui-primitives']

  function DemoEchoWidget() {
    const [reply, setReply] = React.useState('点击下方按钮，实时测试双端 Cordis RPC 通信。')
    const onPing = async () => {
      try {
        const res = await host.connection.call('demo.echo', { from: 'client-widget' })
        setReply(`${res.greeting}（回传成功 @ ${new Date(res.timestamp).toLocaleTimeString()}）`)
      } catch (err) {
        setReply(`调用失败：${err instanceof Error ? err.message : String(err)}`)
      }
    }

    return React.createElement(
      Card,
      {
        title: '回声卡片（DIY 样板插件）',
        subtitle: '来自 vault/plugins/demo-echo · 支持插件中心免重启热卸',
        action: React.createElement(Button, { size: 'sm', onClick: onPing }, '发送回声'),
      },
      React.createElement('p', { style: { margin: 0, fontSize: '14px', lineHeight: 1.6 } }, reply),
    )
  }

  host.ctx.effect(() =>
    host.slots.registerList('home.widgets', 'demo.echo', {
      id: 'widget.demo-echo',
      title: '回声卡片',
      order: 10,
      component: DemoEchoWidget,
    }),
  )
}
