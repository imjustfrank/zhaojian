import type { ClientPluginHost } from '@zhaojian/client/plugin'
import { Button, Card } from '@zhaojian/ui-primitives'
import { useState } from 'react'

interface EchoResponse {
  greeting: string
  received: unknown
  timestamp: number
}

export const id = 'demo.echo'

/**
 * 前端 Cordis 插件标准 TSX 参考样板：
 * 通过宿主 importmap 共享唯一的 React 与 @zhaojian/ui-primitives 单例（零双实例冲突），
 * 向 home.widgets 插槽挂载温润卡片，热禁用时由 ctx.effect 按 LIFO 零残留卸载。
 */
export function apply(host: ClientPluginHost): void {
  function DemoEchoWidget() {
    const [reply, setReply] = useState('点击下方按钮，实时测试双端 Cordis RPC 通信。')

    const onPing = async () => {
      try {
        const res = await host.connection.call<EchoResponse>('demo.echo', {
          from: 'client-widget',
        })
        setReply(`${res.greeting}（回传成功 @ ${new Date(res.timestamp).toLocaleTimeString()}）`)
      } catch (err) {
        setReply(`调用失败：${err instanceof Error ? err.message : String(err)}`)
      }
    }

    return (
      <Card
        title="回声卡片（DIY 样板插件）"
        subtitle="标准 TS/TSX 双端样板 · 共享宿主 React 单例与免重启热卸"
        action={
          <Button size="sm" onClick={() => void onPing()}>
            发送回声
          </Button>
        }
      >
        <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.6 }}>{reply}</p>
      </Card>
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
